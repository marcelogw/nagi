import { Check, Download, HardDrive, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslations } from 'use-intl'
import { Button } from '@/components/ui/button'
import { hasUserData } from '@/domain/backup'
import { isoDateOf, timestampToDate, today } from '@/domain/date'
import { useFormatters } from '@/i18n/formatters'
import type { Snapshot } from '@/persistence/export'
import { readSnapshot, type ImportFailure, type ImportFailureReason } from '@/persistence/import'
import { currentSnapshot, exportBackup, importBackup } from '@/stores/backup'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { ImportConfirmDialog } from './ImportConfirmDialog'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

/** A damaged file can break an invariant per row; the first few say what is wrong. */
const MAX_ERRORS_SHOWN = 10

/** The mockup's ghost button: on the card's own surface, with the stronger border. */
const ROW_BUTTON = 'border-border-strong bg-surface'

type PendingImport = {
  snapshot: Snapshot
  /** Read when the file was, so the closing dialog does not change its question. */
  replaces: boolean
}

/**
 * The data on this device: saved to a file, and brought back from one. "Backup
 * local" is drawn; the import row and its dialog are not (`docs/decisions.md`,
 * "Exporting and importing a backup").
 *
 * A file is read and checked in full before anything is asked, so the
 * confirmation only ever stands in front of an import that will work.
 */
export function BackupGroup() {
  const t = useTranslations('settings.backup')
  const format = useFormatters()
  const lastExportedAt = useSettingsStore((state) => state.lastExportedAt)
  const showToast = useToastStore((state) => state.show)

  const fileInput = useRef<HTMLInputElement>(null)
  const importButton = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState<ImportFailure | null>(null)

  const reasons: Record<ImportFailureReason, string> = {
    unreadable: t('error.unreadable'),
    'unsupported-version': t('error.unsupported-version'),
    invalid: t('error.invalid'),
    'not-saved': t('error.not-saved'),
  }

  function lastExport(): string {
    if (lastExportedAt === null) return t('neverExported')
    const isToday = isoDateOf(timestampToDate(lastExportedAt)) === today()
    return t('lastExport', {
      when: isToday
        ? t('today', { time: format.time(lastExportedAt) })
        : format.dateTime(lastExportedAt),
    })
  }

  /** False when the file would not import again, which the toast then says. */
  function handleExport(): boolean {
    const { fileName, restorable } = exportBackup()
    showToast(
      restorable
        ? { message: t('exported'), description: fileName, icon: Check }
        : { message: t('exportFlawed'), description: t('exportFlawedHint'), icon: TriangleAlert },
    )
    return restorable
  }

  async function handleUndo(undo: () => Promise<boolean>) {
    if (await undo()) return
    showToast({ message: t('undoFailed'), description: t('undoFailedHint'), icon: TriangleAlert })
  }

  // The dialog has no trigger of its own, so Radix has nowhere to return focus
  // to: however it closes, the button that began the import gets it back.
  function handleConfirmingChange(open: boolean) {
    setConfirming(open)
    if (!open) setTimeout(() => importButton.current?.focus(), 0)
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setFailure(null)
    const text = await file.text().catch(() => null)
    // Emptied so that choosing the same file again, once fixed, is a change.
    input.value = ''

    const read: ReturnType<typeof readSnapshot> =
      text === null
        ? { ok: false, reason: 'unreadable', errors: ['The file could not be read'] }
        : readSnapshot(text)
    if (!read.ok) {
      setFailure(read)
      return
    }
    setPending({ snapshot: read.snapshot, replaces: hasUserData(currentSnapshot()) })
    setConfirming(true)
  }

  async function handleImport({ exportFirst }: { exportFirst: boolean }) {
    if (!pending) return
    // A copy that cannot come back is no copy: the data stays until they choose again.
    if (exportFirst && !handleExport()) return
    const result = await importBackup(pending.snapshot)
    if (!result.ok) {
      setFailure(result)
      return
    }
    showToast({
      message: t('imported'),
      icon: Check,
      action: { label: t('undo'), run: () => void handleUndo(result.undo) },
    })
  }

  return (
    <SettingsGroup title={t('group')}>
      <SettingsRow
        icon={HardDrive}
        title={t('exportTitle')}
        description={lastExport()}
        action={
          <Button
            type="button"
            variant="outline"
            size="lg"
            className={ROW_BUTTON}
            onClick={handleExport}
            data-testid="backup-export"
          >
            <Download aria-hidden className="size-icon-sm" />
            {t('export')}
          </Button>
        }
      />
      <SettingsRow
        icon={Upload}
        title={t('importTitle')}
        description={t('importDescription')}
        action={
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => void handleFile(event)}
              data-testid="backup-file"
            />
            <Button
              type="button"
              ref={importButton}
              variant="outline"
              size="lg"
              className={ROW_BUTTON}
              onClick={() => fileInput.current?.click()}
              data-testid="backup-import"
            >
              <Upload aria-hidden className="size-icon-sm" />
              {t('import')}
            </Button>
          </>
        }
      >
        {failure ? (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-md bg-danger-tint p-3 text-body text-danger-text"
            data-testid="backup-error"
          >
            <p>
              {reasons[failure.reason]} {t('error.unchanged')}
            </p>
            <details className="text-caption">
              <summary className="cursor-pointer">{t('error.details')}</summary>
              <pre className="mt-2 overflow-x-auto font-sans whitespace-pre-wrap">
                {failure.errors.slice(0, MAX_ERRORS_SHOWN).join('\n')}
              </pre>
            </details>
          </div>
        ) : null}
      </SettingsRow>

      {pending ? (
        <ImportConfirmDialog
          open={confirming}
          onOpenChange={handleConfirmingChange}
          when={format.dateTime(pending.snapshot.exportedAt)}
          replaces={pending.replaces}
          onImport={(options) => void handleImport(options)}
        />
      ) : null}
    </SettingsGroup>
  )
}
