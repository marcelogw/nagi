import { CalendarClock } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { Badge } from '@/components/data-display/Badge'
import { Button } from '@/components/ui/button'
import type { Month } from '@/domain/month'
import { useFormatters } from '@/i18n/formatters'

type GoalOverdueNoticeProps = {
  deadline: Month
  /** Marks the goal done. Left out, the badge stands alone — the list row's form. */
  onComplete?: () => void
  /** Opens the goal form on its deadline. Left out until the form exists (#176). */
  onChangeDeadline?: () => void
}

/**
 * How a goal past its deadline short of its target reads (`overdue`).
 *
 * **Provisional — to confirm with the maintainer.** `metas.card.html` never
 * draws this state; it was asked, and until the answer comes this is the
 * recommended option, built only from parts the design system already has:
 * the `warning` Badge — calm attention, never alarm, and never coral — naming
 * the deadline, in place of the on-track/behind line, and a way out: finish
 * the goal or move its deadline. It is one component, used by the card and
 * the row alike, so another answer replaces this file and nothing else
 * (`docs/decisions.md`, "An overdue goal reads as a warning badge").
 */
export function GoalOverdueNotice({
  deadline,
  onComplete,
  onChangeDeadline,
}: GoalOverdueNoticeProps) {
  const t = useTranslations('goals.overdue')
  const format = useFormatters()
  return (
    <div
      className="flex flex-wrap items-center gap-2 pointer-coarse:gap-3"
      data-testid="goal-overdue"
    >
      <Badge variant="warning" leftIcon={<CalendarClock className="size-icon-xs" />}>
        {t('badge', { month: format.monthShort(deadline) })}
      </Badge>
      {onComplete ? (
        <Button type="button" variant="outline" size="sm" onClick={onComplete}>
          {t('complete')}
        </Button>
      ) : null}
      {onChangeDeadline ? (
        <Button type="button" variant="outline" size="sm" onClick={onChangeDeadline}>
          {t('changeDeadline')}
        </Button>
      ) : null}
    </div>
  )
}
