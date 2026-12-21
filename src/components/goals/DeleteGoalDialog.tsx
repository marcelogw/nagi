import { useRef } from 'react'
import { useTranslations } from 'use-intl'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/overlays/AlertDialog'

type DeleteGoalDialogProps = {
  goalName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

/**
 * Confirmation for deleting a goal — the canonical delete dialog, with the
 * mockup's copy (`metas.card.html`, `openConfirm`). The copy says what
 * `deleteGoal` does: the savings entries stay, only their link to the goal
 * comes off.
 */
export function DeleteGoalDialog({
  goalName,
  open,
  onOpenChange,
  onConfirm,
}: DeleteGoalDialogProps) {
  const t = useTranslations('goals.delete')

  // Cancel leaves the row that opened this dialog in place, so Radix's
  // default close behaviour — restore focus to that trigger — is correct
  // and left alone. Confirm removes that same row, so the same restore
  // always lands on a detached node and silently drops focus to <body>;
  // `onConfirm` is expected to send focus somewhere real itself, and this
  // flag is only what stops Radix from undoing that right afterwards.
  const confirmedRef = useRef(false)

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (confirmedRef.current) event.preventDefault()
          confirmedRef.current = false
        }}
      >
        <AlertDialogTitle className="text-body">{t('title', { name: goalName })}</AlertDialogTitle>

        <AlertDialogDescription className="text-pretty">{t('body')}</AlertDialogDescription>

        <AlertDialogFooter>
          <AlertDialogCancel size="lg" data-testid="delete-goal-cancel">
            {t('cancel')}
          </AlertDialogCancel>

          <AlertDialogAction
            variant="destructive"
            size="lg"
            data-testid="delete-goal-confirm"
            onClick={() => {
              confirmedRef.current = true
              onConfirm()
            }}
          >
            {t('confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
