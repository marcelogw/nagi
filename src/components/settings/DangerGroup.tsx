import { useRef, useState } from 'react'
import { CalendarX, Check, Trash2, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { deletableYears, hasEntries, plansCrossing } from '@/domain/clearing'
import { effectiveHorizon } from '@/domain/month'
import { useExportBackup } from '@/hooks/use-export-backup'
import { deleteEntries, type DeletionScope } from '@/stores/delete-entries'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useToastStore } from '@/stores/toast-store'
import { DeleteEntriesDialog } from './DeleteEntriesDialog'
import { SettingsActionRow, SettingsGroup, SettingsSelectRow } from './SettingsGroup'

/**
 * "Zona de perigo" of `perfil.card.html`, without the account: one year's
 * entries, or all of them (`docs/decisions.md`, "Deleting a year and deleting
 * all entries").
 */
export function DangerGroup() {
  const t = useTranslations('settings.danger')
  const { incomes, expenses, savingsEntries, recurrences, horizon } = useLedgerStore()
  const installments = usePlanningStore((state) => state.installments)
  const showToast = useToastStore((state) => state.show)
  const exportBackup = useExportBackup()

  const records = { incomes, expenses, savingsEntries, recurrences, installments }
  const years = deletableYears(records, effectiveHorizon(horizon))
  const anything = hasEntries(records)

  const group = useRef<HTMLElement>(null)
  const yearRow = useRef<HTMLButtonElement>(null)
  const allRow = useRef<HTMLButtonElement>(null)
  // The scope outlives `open`, so the closing dialog does not change its question.
  const [scope, setScope] = useState<DeletionScope>('all')
  const [open, setOpen] = useState(false)

  function ask(next: DeletionScope) {
    setScope(next)
    setOpen(true)
  }

  // The dialog has no trigger of its own, so Radix has nowhere to return focus
  // to. A row that has nothing left to delete is disabled and cannot take it.
  function returnFocus() {
    const row = scope === 'all' ? allRow.current : yearRow.current
    const target = row && !row.disabled ? row : group.current
    target?.focus()
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setTimeout(returnFocus, 0)
  }

  async function handleDelete({ exportFirst }: { exportFirst: boolean }) {
    // A copy that cannot come back is no copy: the data stays until they choose again.
    if (exportFirst && !exportBackup()) return
    if (!(await deleteEntries(scope))) {
      showToast({ message: t('failed'), description: t('failedHint'), icon: TriangleAlert })
      return
    }
    showToast({
      message: scope === 'all' ? t('deleted') : t('yearDeleted', { year: String(scope) }),
      icon: Check,
    })
    setTimeout(returnFocus, 0)
  }

  return (
    <SettingsGroup title={t('group')} danger ref={group}>
      <SettingsSelectRow
        icon={CalendarX}
        title={t('yearTitle')}
        description={years.length > 0 ? t('yearDescription') : t('empty')}
        value=""
        options={years.map((year) => ({ value: String(year), label: String(year) }))}
        onChange={(year) => ask(Number(year))}
        danger
        disabled={years.length === 0}
        ref={yearRow}
        testId="danger-year"
      />
      <SettingsActionRow
        icon={Trash2}
        title={t('allTitle')}
        description={anything ? t('allDescription') : t('empty')}
        onClick={() => ask('all')}
        danger
        disabled={!anything}
        ref={allRow}
        testId="danger-all"
      />
      <DeleteEntriesDialog
        open={open}
        onOpenChange={handleOpenChange}
        scope={scope}
        plansStaying={scope === 'all' ? 0 : plansCrossing(installments, scope).length}
        onDelete={(options) => void handleDelete(options)}
      />
    </SettingsGroup>
  )
}
