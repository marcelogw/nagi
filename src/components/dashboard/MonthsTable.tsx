import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import type { MonthlySummary } from '@/domain/analytics'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'

type MonthsTableProps = {
  /** The id of the chart's title, which names the table. */
  titleId: string
  months: readonly MonthlySummary[]
  series: readonly { id: string; label: string; of: (month: MonthlySummary) => Cents }[]
}

/** A monthly chart for a screen reader: the same figures, to the cent, as a table. */
export function MonthsTable({ titleId, months, series }: MonthsTableProps) {
  const t = useTranslations('dashboard')
  const format = useFormatters()

  return (
    <div className="sr-only">
      <table aria-labelledby={titleId}>
        <thead>
          <tr>
            <th scope="col">{t('month')}</th>
            {series.map(({ id, label }) => (
              <th key={id} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.month}>
              <th scope="row">{format.month(month.month)}</th>
              {series.map(({ id, of }) => (
                <td key={id}>
                  <MoneyText value={of(month)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
