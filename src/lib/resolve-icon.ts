import {
  Baby,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  Camera,
  Car,
  Cat,
  Coffee,
  CreditCard,
  Dumbbell,
  Film,
  Fuel,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  PiggyBank,
  Pill,
  Plane,
  PlugZap,
  Shield,
  Shirt,
  ShoppingCart,
  Smartphone,
  Sofa,
  Sparkle,
  Sparkles,
  Tag,
  Target,
  TreePalm,
  TrendingUp,
  Undo2,
  Utensils,
  Wifi,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

/**
 * One named, statically-imported entry per curated icon a screen actually
 * offers — never lucide-react's own `icons` barrel export (every icon the
 * package ships, 1500+, in one object) and never `lucide-react/dynamic`'s
 * per-icon `import()` either.
 *
 * Both alternatives were tried and measured against `check:bundle`'s 200 KB
 * gzip budget before landing on this one. The barrel: nothing tree-shakes an
 * object member lookup, so the first screen to actually mount `IconPicker`
 * pulled the whole set into the single production chunk — 257 KB, well over
 * budget on its own. Per-icon dynamic `import()`: correctly keeps each icon
 * out of the *initial* chunk, but `scripts/check-bundle.mjs` sums every file
 * under `dist/assets/*.js` without regard for what's lazy-loaded, and 1500+
 * separate tiny chunks each carrying their own gzip framing overhead summed
 * to 577 KB — worse than the barrel. A static map of named imports is the
 * one shape that keeps the *file count* small: only the icons actually
 * imported anywhere in the app exist in `dist/` at all, each folded into the
 * normal main chunk like any other component.
 *
 * Add an icon here in the same change that adds it to a screen's curated
 * list (`CATEGORY_ICON_CHOICES`, `GOAL_ICON_CHOICES`) or to a seeded default's `icon` — never
 * reach for the barrel or a dynamic import to avoid the one extra line.
 * `shield`, `sparkle`, `trending-up` and `undo-2` are here for the second
 * reason: the design dataset assigns them to the income and savings defaults,
 * and a seeded icon that does not resolve renders an empty tile. They are
 * deliberately not in `CATEGORY_ICON_CHOICES`, which is the picker's own
 * curated list and belongs to `categorias.card.html`.
 */
const ICONS: Record<string, LucideIcon> = {
  baby: Baby,
  bike: Bike,
  'book-open': BookOpen,
  briefcase: Briefcase,
  bus: Bus,
  camera: Camera,
  car: Car,
  cat: Cat,
  coffee: Coffee,
  'credit-card': CreditCard,
  dumbbell: Dumbbell,
  film: Film,
  fuel: Fuel,
  gift: Gift,
  'graduation-cap': GraduationCap,
  heart: Heart,
  'heart-pulse': HeartPulse,
  house: House,
  landmark: Landmark,
  laptop: Laptop,
  'piggy-bank': PiggyBank,
  pill: Pill,
  plane: Plane,
  'plug-zap': PlugZap,
  shield: Shield,
  shirt: Shirt,
  'shopping-cart': ShoppingCart,
  smartphone: Smartphone,
  sofa: Sofa,
  sparkle: Sparkle,
  sparkles: Sparkles,
  tag: Tag,
  target: Target,
  'tree-palm': TreePalm,
  'trending-up': TrendingUp,
  'undo-2': Undo2,
  utensils: Utensils,
  wifi: Wifi,
  wrench: Wrench,
}

/**
 * Resolves a curated kebab-case lucide icon name (`'shopping-cart'`) to its
 * component, or `undefined` if it is not in the static map above — a stale
 * rename in a curated list (`IconPicker`'s own contract) should never throw
 * at render time.
 */
export function resolveIcon(name: string): LucideIcon | undefined {
  return ICONS[name]
}
