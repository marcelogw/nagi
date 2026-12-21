import { ArrowUp, Landmark, RotateCcw } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { Button } from '@/components/ui/button'
import type { Goal } from '@/domain/entities'
import type { GoalHistory } from '@/domain/goal-history'
import { useFormatters } from '@/i18n/formatters'
import { GoalTile } from './GoalTile'

type GoalHistoryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  goal?: Goal
  history?: GoalHistory
  /** Puts a completed goal back in progress. Drawn only for a completed goal. */
  onReactivate: () => void
  fallbackFocus?: () => HTMLElement | null
}

const sectionLabel = 'm-0 text-caption font-medium tracking-caps text-foreground-subtle uppercase'

/**
 * "Movimentações · {name}" (`metas.card.html`, `openHistorico`): where the
 * goal's money is stored, added up by place, then every movement, newest
 * first. A panel that only shows — the ✕ closes it — except for a completed
 * goal, which gets "Reactivate" in the footer (`docs/decisions.md`, "A
 * goal's history").
 */
export function GoalHistoryDialog({
  open,
  onOpenChange,
  goal,
  history,
  onReactivate,
  fallbackFocus,
}: GoalHistoryDialogProps) {
  const t = useTranslations('goals.history')
  const format = useFormatters()
  const completed = goal?.status === 'completed'

  const reactivate = (fullWidth: boolean) => (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={fullWidth ? 'w-full' : undefined}
      data-testid={fullWidth ? 'goal-history-reactivate-compact' : 'goal-history-reactivate'}
      onClick={onReactivate}
    >
      <RotateCcw aria-hidden className="size-icon-sm" />
      {t('reactivate')}
    </Button>
  )

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('title', { name: goal?.name ?? '' })}
      description={t('description')}
      subtitle={
        history ? (
          <span className="numeric text-caption text-foreground-muted">
            {t('summary', {
              count: history.movements.length,
              amount: format.currency(history.total),
            })}
          </span>
        ) : undefined
      }
      leading={goal ? <GoalTile icon={goal.icon} done={false} /> : undefined}
      fallbackFocus={fallbackFocus}
      footer={completed ? reactivate(false) : undefined}
      compactFooter={completed ? reactivate(true) : undefined}
      data-testid="goal-history"
    >
      {history ? (
        <div className="flex flex-col gap-4.5">
          {history.places.length > 0 ? (
            <section className="flex flex-col gap-2" aria-labelledby="goal-history-places">
              <h3 id="goal-history-places" className={sectionLabel}>
                {t('placesTitle')}
              </h3>
              <ul role="list" className="m-0 flex list-none flex-col gap-2 p-0">
                {history.places.map((place) => (
                  <li
                    key={place.location}
                    data-testid="goal-history-place"
                    className="flex items-center gap-2 rounded-md border border-border bg-surface-subtle px-3 py-2"
                  >
                    <Landmark aria-hidden className="size-icon-sm shrink-0 text-primary" />
                    <div className="flex min-w-0 flex-1 flex-col gap-px">
                      <span className="truncate text-body font-semibold text-foreground">
                        {place.location || t('noPlace')}
                      </span>
                      {place.yieldRate ? (
                        <span className="text-caption text-foreground-subtle">
                          {t('yields', { rate: place.yieldRate })}
                        </span>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-medium text-body whitespace-nowrap text-foreground">
                      <MoneyText value={place.total} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="flex flex-col gap-0.5" aria-labelledby="goal-history-movements">
            <h3 id="goal-history-movements" className={`${sectionLabel} pb-1.5`}>
              {t('movementsTitle')}
            </h3>
            {history.movements.length === 0 ? (
              <p className="m-0 px-1.5 py-2 text-body text-foreground-subtle">{t('empty')}</p>
            ) : (
              <ul role="list" className="m-0 flex list-none flex-col p-0">
                {history.movements.map((entry) => {
                  const location = (entry.location ?? '').trim()
                  const yieldRate = (entry.yieldRate ?? '').trim()
                  return (
                    <li
                      key={entry.id}
                      data-testid="goal-history-movement"
                      className="flex items-center gap-3 border-b border-border px-1.5 py-2.5"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-tint text-primary-text">
                        <ArrowUp aria-hidden className="size-icon-sm" />
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-body font-medium text-foreground">
                          {location || t('noPlace')}
                          {yieldRate ? (
                            <span className="font-normal text-foreground-subtle">
                              {' · '}
                              {yieldRate}
                            </span>
                          ) : null}
                        </span>
                        <span className="text-caption whitespace-nowrap text-foreground-subtle">
                          {format.date(entry.date)}
                        </span>
                      </div>
                      <span className="shrink-0 font-semibold text-body whitespace-nowrap">
                        <MoneyText value={entry.amount} signed tone="savings" />
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </ModalSheet>
  )
}
