import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { Input } from '@/components/forms/Input'
import { ConfirmAction, ConfirmDialog } from '@/components/overlays/ConfirmDialog'
import { Button } from '@/components/ui/button'
import type { DeletionScope } from '@/stores/delete-entries'

type DeleteEntriesDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: DeletionScope
  /** Installment plans that keep their months in the year being deleted. */
  plansStaying: number
  /** Saves the backup; false when the file would not import again. */
  onExport: () => boolean
  onDelete: () => void
}

/** Case and stray spaces are the keyboard's doing, not a different answer. */
const normalized = (text: string) => text.trim().toLocaleLowerCase()

/**
 * Asks before the danger zone deletes. It only deletes once the phrase
 * is typed, and the phrase asked for and the one compared are the same message:
 * two copies are how a translation locks people out.
 */
export function DeleteEntriesDialog({
  open,
  onOpenChange,
  scope,
  plansStaying,
  onExport,
  onDelete,
}: DeleteEntriesDialogProps) {
  const t = useTranslations('settings.danger.confirm')
  const [typed, setTyped] = useState('')
  const [exported, setExported] = useState<'good' | 'flawed' | null>(null)

  const all = scope === 'all'
  const year = String(scope)
  const phrase = all ? t('allPhrase') : t('yearPhrase', { year })
  const message = all ? t('allMessage') : t('yearMessage', { year })
  const confirmed = normalized(typed) === normalized(phrase)

  function handleOpenChange(next: boolean) {
    if (!next) {
      setTyped('')
      setExported(null)
    }
    onOpenChange(next)
  }

  // A file that would not import again is no copy at all: what was typed before
  // knowing that no longer counts, and the reason stays where the answer is
  // given: a toast would be behind the scrim and gone in seconds.
  function handleExport() {
    const good = onExport()
    setExported(good ? 'good' : 'flawed')
    if (!good) setTyped('')
  }

  const hint =
    exported === 'flawed' ? t('exportFlawed') : exported === 'good' ? t('exportGood') : undefined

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
          hint={hint}
          invalid={exported === 'flawed'}
          data-testid="danger-phrase"
        />
      }
      data-testid="danger-confirm"
    >
      {/* Not an answer: the browser never says whether a file was really saved, so
          exporting leaves the dialog open and deleting stays a step of its own. */}
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={handleExport}
        data-testid="danger-export"
      >
        {t('export')}
      </Button>
      <ConfirmAction
        variant="destructive"
        disabled={!confirmed}
        onClick={onDelete}
        data-testid="danger-delete"
      >
        {t('delete')}
      </ConfirmAction>
    </ConfirmDialog>
  )
}
