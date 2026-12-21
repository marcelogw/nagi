import { Target } from 'lucide-react'
import { resolveIcon } from '@/lib/resolve-icon'
import { cn } from '@/lib/utils'

type GoalTileProps = {
  icon: string
  /** Reached or completed: the coral goal-reached tint instead of the brand blue. */
  done: boolean
}

/**
 * The icon tile at the head of a goal. The mockup tints it brand blue — not
 * the goal's own colour — and coral once the goal is done; inside a tint the
 * icon takes the family's `-text` token (design system §4). An icon name the
 * static map does not hold draws a target, the goals destination's own glyph,
 * rather than an empty tile.
 */
export function GoalTile({ icon, done }: GoalTileProps) {
  const Icon = resolveIcon(icon) ?? Target
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-icon-tile shrink-0 items-center justify-center rounded-sm',
        done ? 'bg-accent-coral-tint text-accent-coral-text' : 'bg-primary-tint text-primary-text',
      )}
    >
      <Icon className="size-icon-md" />
    </span>
  )
}
