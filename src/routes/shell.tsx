import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { UserRound } from 'lucide-react'
import { useState } from 'react'
import {
  activeDestinationId,
  PROFILE_DESTINATION,
  useDestinationLabels,
} from '@/components/shell/destinations'
import { HeaderSlotContext } from '@/components/shell/header-slot'
import { NagiWordmark } from '@/components/shell/NagiMark'
import { NavRail } from '@/components/shell/NavRail'
import { TabBar } from '@/components/shell/TabBar'
import { ThemeToggle } from '@/components/shell/ThemeToggle'
import { Toaster } from '@/components/overlays/Toaster'
import { useAppUpdate } from '@/hooks/use-app-update'
import { useAppliedTheme } from '@/lib/use-theme'

/**
 * The house the app lives in.
 *
 * The shell is stable: it never animates, and navigating does not move it. Only
 * the content region cross-fades and rises, which is what the `key` on `<main>`
 * is for — "a casa fica, o mês muda".
 */
export function ShellRoute() {
  const resolvedTheme = useAppliedTheme()
  useAppUpdate()
  const labels = useDestinationLabels()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // The screen's own path: an overlay route — a goal's history — opens over
  // the screen, so it must not count as a new one to cross-fade into.
  const screenPath = useRouterState({
    select: (state) =>
      state.matches.findLast((match) => !match.staticData.overlay)?.pathname ?? pathname,
  })
  const activeId = activeDestinationId(pathname)
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)

  return (
    <HeaderSlotContext value={headerSlot}>
      <div
        className="flex min-h-svh bg-background font-sans text-foreground"
        data-testid="app-shell"
      >
        <NavRail activeId={activeId} resolvedTheme={resolvedTheme} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Below the breakpoint only. Above it the screen's own head — title,
            subtitle, primary action, as every approved screen draws it — is the
            app bar, and a shell bar over it said the screen's name twice. */}
          <header
            className="flex items-center gap-2.5 border-b border-border bg-surface px-4 py-4 wide:hidden"
            data-testid="app-header"
          >
            {/* The brand sits here because the rail it normally sits in is gone. */}
            <span className="inline-flex flex-none">
              <NagiWordmark className="text-subhead" />
            </span>

            {/* A screen's own control, between the brand and the profile — the
              monthly view's month selector (`useHeaderSlot`). It takes the
              free width either way, which is what pushes the profile to the
              trailing edge when a screen puts nothing in it. */}
            <div ref={setHeaderSlot} className="flex min-w-0 flex-1 justify-center" />

            {/* Round, an icon and no text, as responsivo.card.html draws it:
              the month selector needs the width a text label held. size-touch is
              the phone's touch floor — the design's 38px is a pointer size. */}
            <Link
              to={PROFILE_DESTINATION.to}
              aria-label={labels.profile}
              className="flex size-touch flex-none items-center justify-center rounded-full border border-border bg-surface text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
              data-testid="header-profile"
            >
              <UserRound aria-hidden className="size-icon-md" />
            </Link>

            <ThemeToggle
              resolved={resolvedTheme}
              className="inline-flex size-touch"
              testId="theme-toggle-compact"
            />
          </header>

          {/* pb-16 clears the fixed tab bar so it never covers the end of a list;
            above the breakpoint the bar is gone and the padding is even. */}
          <main
            key={screenPath}
            className="flex min-w-0 flex-1 animate-content-enter flex-col gap-5 p-4 pb-16 motion-reduce:animate-none wide:p-6 wide:pb-6"
          >
            {/* The page's h1, for screen readers only at every width: on a phone
              the tab bar already says which screen you are on, and above the
              breakpoint the screen's visible title does. Outside the header,
              which is display:none above the breakpoint and would take the h1
              out of the accessibility tree with it. A page with no h1 is a page
              a screen reader cannot summarise. */}
            <h1 className="sr-only" data-testid="app-header-title">
              {activeId ? labels[activeId] : null}
            </h1>
            <Outlet />
          </main>
        </div>

        <TabBar activeId={activeId} />

        {/* Once, here: every screen's toasts land in the same place. */}
        <Toaster />
      </div>
    </HeaderSlotContext>
  )
}
