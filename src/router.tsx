import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Navigate,
  redirect,
} from '@tanstack/react-router'
import { MonthlyViewRoute } from './components/monthly-view/MonthlyViewScreen'
import { isAnalyticsWindow, type AnalyticsWindow } from './domain/analytics'
import { currentMonth, diffMonths, effectiveHorizon, isMonth } from './domain/month'
import { RootErrorRoute } from './routes/root-error'
import { ShellRoute } from './routes/shell'
import { waitForHydration } from './stores/hydration'
import { HYDRATED_STORES } from './stores/hydrated-stores'
import { useLedgerStore } from './stores/ledger-store'

// The route tree of ADR-002. Every screen is a real URL, and the selected month
// and year are navigation state carried by the URL — never store state. That is
// not a style preference: holding `currentMonth` in a persisted store is what
// made the predecessor materialise twelve empty months just from browsing a
// year (P-06).

const rootRoute = createRootRoute({
  // These stores read IndexedDB asynchronously, and a screen that renders first
  // judges a mutation against empty data: a retype passes for a category in
  // use, a delete reassigns nothing, and the write replaces what was stored.
  //
  // A store that cannot load rejects instead of hanging, and the error screen
  // takes the shell's place — so no screen ever mutates the defaults a failed
  // load left behind and writes them over what is stored.
  beforeLoad: async () => {
    await Promise.all(
      Object.entries(HYDRATED_STORES).map(([store, persist]) => waitForHydration(store, persist)),
    )
  },
  component: ShellRoute,
  errorComponent: RootErrorRoute,
})

/**
 * The dashboard's only search param: how many months it compares. Its window
 * control is the only control the screen has, so there is no year or month to
 * carry — the window always ends at the current month.
 *
 * Exported because it is the part with a decision in it, and a plain function
 * is testable without standing up a router — asserting it through the router
 * would mean reaching into the router's private state to find the validated
 * value, which is a test of TanStack rather than of this rule.
 *
 * Junk is dropped rather than thrown: the dashboard has a meaningful default
 * without the param, so erroring a screen that works would be the wrong trade.
 */
export function validateDashboardSearch(search: Record<string, unknown>): {
  window?: AnalyticsWindow | undefined
} {
  const { window } = search
  // `undefined` rather than no key: the router lays this over the raw params,
  // so a key left out here would let the junk value through to the screen.
  return { window: isAnalyticsWindow(window) ? window : undefined }
}

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  // A redirect rather than a second component. `/` and `/dashboard` rendering
  // the same screen is how the predecessor ended up with Settings reachable two
  // ways, with two different behaviours.
  beforeLoad: () => {
    throw redirect({ to: '/dashboard' })
  },
})

const monthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/months/$month',
  // The point of a typed param: `/months/2026-13` and `/months/banana` are
  // decided here, at the boundary, and never reach a selector.
  beforeLoad: ({ params }) => {
    if (!isMonth(params.month)) {
      throw redirect({ to: '/months/$month', params: { month: currentMonth() } })
    }
    // Nothing past the horizon is derived, so a month there would show every
    // open rule as ended.
    const horizon = effectiveHorizon(useLedgerStore.getState().horizon)
    if (diffMonths(horizon, params.month) > 0) {
      throw redirect({ to: '/months/$month', params: { month: horizon } })
    }
  },
  component: MonthlyViewRoute,
})

// The screens past the month are loaded on the way to them, not with the app.
// What someone opens Nagi for is the month, so that is what the first download
// carries; every other screen arrives as its own chunk when it is navigated to,
// and the router waits for it before rendering, so nothing flashes. A new
// screen joins this list rather than the first download — `check:bundle`
// budgets the two separately. The dashboard is one of them although `/` lands
// on it: opening the app there waits for one more, small chunk.
const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/dashboard',
  validateSearch: validateDashboardSearch,
  component: lazyRouteComponent(
    () => import('./components/dashboard/DashboardScreen'),
    'DashboardRoute',
  ),
})

const categoriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/categories',
  component: lazyRouteComponent(
    () => import('./components/categories/CategoriesScreen'),
    'CategoriesScreen',
  ),
})

const cardsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cards',
  component: lazyRouteComponent(() => import('./components/cards/CardsScreen'), 'CardsScreen'),
})

const goalsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/goals',
  component: lazyRouteComponent(() => import('./components/goals/GoalsRoute'), 'GoalsRoute'),
})

// A route, not a sheet held in state, so a goal is addressable — someone can be
// linked straight to it. A child of /goals that draws nothing itself: the
// goals screen opens the goal's history over itself from the id, and stays
// mounted, so its filter, sort and view survive opening and closing it.
const goalHistoryRoute = createRoute({
  getParentRoute: () => goalsRoute,
  path: '$goalId',
  staticData: { overlay: true },
  component: () => null,
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: lazyRouteComponent(
    () => import('./components/settings/SettingsScreen'),
    'SettingsScreen',
  ),
})

export const routeTree = rootRoute.addChildren([
  indexRoute,
  dashboardRoute,
  monthRoute,
  categoriesRoute,
  cardsRoute,
  goalsRoute.addChildren([goalHistoryRoute]),
  settingsRoute,
])

/**
 * Everything the router is configured with except its history.
 *
 * Exported so the test helper builds the same router the app runs, differing
 * only in where the URL comes from. A test-only configuration would pass while
 * the real one behaved differently.
 */
export const routerOptions = {
  routeTree,
  // Without this an unknown path renders TanStack's built-in "Not Found" — a
  // string from the library, in English regardless of locale, inside the full
  // shell, under an empty `<h1>` because no destination matches. The design
  // defines no 404 screen, so rather than invent one, an unknown path goes
  // where `/` goes. Worth revisiting if the app ever links somewhere it can be
  // wrong about; today nothing links outside this tree.
  defaultNotFoundComponent: () => <Navigate to="/dashboard" replace />,
}

export const router = createRouter(routerOptions)

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
  interface StaticDataRouteOption {
    /**
     * Drawn over its parent's screen rather than replacing it — the goal
     * history over /goals. The shell keeps the screen still under it instead
     * of cross-fading it as it does between screens.
     */
    overlay?: boolean
  }
}
