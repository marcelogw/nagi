import { CircleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { NotFoundError } from '@/domain/errors'
import { MonthOutsideRecurrenceError } from '@/domain/recurrence'
import { useToastStore } from '@/stores/toast-store'

/**
 * What a form or a dialog does with an error its save or deletion threw. When
 * another tab removed what it was about, or left its month to another rule,
 * the store refused the write and a toast says so; any other error is a
 * mistake in the code and is thrown again.
 *
 * ```tsx
 * try { deleteGoal(goal.id) } catch (error) { reportStaleWrite(error) }
 * ```
 *
 * The caller closes itself afterwards: what it was open on is no longer there.
 */
export function useReportStaleWrite(): (error: unknown) => void {
  const t = useTranslations('staleWrite')
  const showToast = useToastStore((state) => state.show)

  return (error) => {
    const stale = error instanceof NotFoundError || error instanceof MonthOutsideRecurrenceError
    if (!stale) throw error
    showToast({ icon: CircleAlert, message: t('message'), description: t('description') })
  }
}
