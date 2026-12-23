import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { Input } from '@/components/forms/Input'
import { ConfirmAction, ConfirmDialog } from '@/components/overlays/ConfirmDialog'
import type { DeletionScope } from '@/stores/delete-entries'

type DeleteEntriesDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: DeletionScope
  /** Installment plans that keep their months in the year being deleted. */
  plansStaying: number
  onDelete: (options: { exportFirst: boolean }) => void
}

/** Case and stray spaces are the keyboard's doing, not a different answer. */
const normalized = (text: string) => text.trim().toLocaleLowerCase()

/**
 * Asks before the danger zone deletes. Neither answer works until the phrase
 * is typed, and the phrase asked for and the one compared are the same message:
 * two copies are how a translation locks people out.
 */
export function DeleteEntriesDialog({
  open,
  onOpenChange,
  scope,
  plansStaying,
  onDelete,
}: DeleteEntriesDialogProps) {
  const t = useTranslations('settings.danger.confirm')
  const [typed, setTyped] = useState('')

  const all = scope === 'all'
  const year = String(scope)
  const phrase = all ? t('allPhrase') : t('yearPhrase', { year })
  const message = all ? t('allMessage') : t('yearMessage', { year })
  const confirmed = normalized(typed) === normalized(phrase)

  function handleOpenChange(next: boolean) {
    if (!next) setTyped('')
    onOpenChange(next)
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={handleOpenChange}
      icon={TriangleAlert}
      tone="danger"
      title={all ? t('allTitle') : t('yearTitle', { year })}
      message={
        plansStaying > 0 ? `${message} ${t('plansStay', { count: plansStaying, year })}` : message
      }
      cancel={{ placement: 'corner', label: t('cancel') }}
      body={
        <Input
          label={t('phraseLabel', { phrase })}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          data-testid="danger-phrase"
        />
      }
      data-testid="danger-confirm"
    >
      <ConfirmAction
        variant="outline"
        disabled={!confirmed}
        onClick={() => onDelete({ exportFirst: false })}
        data-testid="danger-delete-only"
      >
        {t('deleteOnly')}
      </ConfirmAction>
      <ConfirmAction
        variant="destructive"
        disabled={!confirmed}
        onClick={() => onDelete({ exportFirst: true })}
        data-testid="danger-export-first"
      >
        {t('exportFirst')}
      </ConfirmAction>
    </ConfirmDialog>
  )
}
