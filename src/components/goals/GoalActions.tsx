import { Info, Plus, SquarePen, Trash2 } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type GoalHandlers = {
  /** Opens the contribution form (#176). Left out, there is no button. */
  onContribute?: () => void
  /** Opens the goal's history (#177). Left out, there is no button. */
  onInfo?: () => void
  /** Opens the goal form. Left out, there is no button. */
  onEdit?: () => void
  /** Opens the goal form on its deadline — the overdue notice's "Change deadline". */
  onChangeDeadline?: () => void
  onDelete: () => void
  onComplete: () => void
}

type GoalActionsProps = {
  name: string
  goalId: string
  handlers: GoalHandlers
  /** The list row puts "Save" with the others; the card has it as its own button. */
  withContribute?: boolean
}

/**
 * The trailing actions, Info → Edit → Delete (design system §7), revealed on
 * hover or focus with a fine pointer and always there with a coarse one,
 * where nothing hovers. Delete is red, never coral. A handler the screen
 * does not pass yet — the forms and the history land with #176 and #177 —
 * draws no button, rather than one that does nothing.
 */
export function GoalActions({ name, goalId, handlers, withContribute = false }: GoalActionsProps) {
  const t = useTranslations('goals.actions')
  const button = 'pointer-coarse:size-touch'

  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-1 transition duration-fast ease-settle motion-reduce:transition-none',
        'pointer-fine:pointer-events-none pointer-fine:-translate-y-0.5 pointer-fine:opacity-0',
        'pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:translate-y-0 pointer-fine:group-focus-within:opacity-100',
        'pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:translate-y-0 pointer-fine:group-hover:opacity-100',
      )}
    >
      {withContribute && handlers.onContribute ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(button, 'hover:text-primary')}
          aria-label={t('contribute', { name })}
          onClick={handlers.onContribute}
        >
          <Plus aria-hidden className="size-icon-sm" />
        </Button>
      ) : null}
      {handlers.onInfo ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(button, 'hover:text-primary')}
          aria-label={t('info', { name })}
          onClick={handlers.onInfo}
        >
          <Info aria-hidden className="size-icon-sm" />
        </Button>
      ) : null}
      {handlers.onEdit ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className={cn(button, 'hover:text-primary')}
          aria-label={t('edit', { name })}
          onClick={handlers.onEdit}
        >
          <SquarePen aria-hidden className="size-icon-sm" />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className={cn(button, 'hover:bg-danger-tint hover:text-danger-text')}
        aria-label={t('delete', { name })}
        data-testid={`goal-delete-${goalId}`}
        onClick={handlers.onDelete}
      >
        <Trash2 aria-hidden className="size-icon-sm" />
      </Button>
    </div>
  )
}
