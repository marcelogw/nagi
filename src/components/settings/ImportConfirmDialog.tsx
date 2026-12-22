import { TriangleAlert, Upload } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { ConfirmAction, ConfirmDialog } from '@/components/overlays/ConfirmDialog'

type ImportConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** When the file was exported, already formatted. */
  when: string
  /** Whether there is anything on the device for the file to replace. */
  replaces: boolean
  onImport: (options: { exportFirst: boolean }) => void
}

/**
 * The question an import asks. With data on the device it says that data goes,
 * and offers to save it first — the design's two-answer dialog, the ✕ being the
 * way out. On an empty device there is nothing to lose, so there is one answer.
 */
export function ImportConfirmDialog({
  open,
  onOpenChange,
  when,
  replaces,
  onImport,
}: ImportConfirmDialogProps) {
  const t = useTranslations('settings.backup.confirm')

  if (!replaces) {
    return (
      <ConfirmDialog
        open={open}
        onOpenChange={onOpenChange}
        icon={Upload}
        tone="primary"
        title={t('restoreTitle')}
        message={t('restoreMessage', { when })}
        cancel={{ placement: 'footer', label: t('cancel') }}
        data-testid="import-confirm"
      >
        <ConfirmAction onClick={() => onImport({ exportFirst: false })} data-testid="import-only">
          {t('import')}
        </ConfirmAction>
      </ConfirmDialog>
    )
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={TriangleAlert}
      tone="danger"
      title={t('replaceTitle')}
      message={t('replaceMessage', { when })}
      cancel={{ placement: 'corner', label: t('cancel') }}
      data-testid="import-confirm"
    >
      <ConfirmAction
        variant="outline"
        onClick={() => onImport({ exportFirst: false })}
        data-testid="import-only"
      >
        {t('importOnly')}
      </ConfirmAction>
      <ConfirmAction
        onClick={() => onImport({ exportFirst: true })}
        data-testid="import-export-first"
      >
        {t('exportFirst')}
      </ConfirmAction>
    </ConfirmDialog>
  )
}
