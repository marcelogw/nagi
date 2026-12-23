import { useEffect, useState, type FormEvent } from 'react'
import { useTranslations } from 'use-intl'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/overlays/Dialog'
import { ColorPicker } from '@/components/pickers/ColorPicker'
import type { HexColor } from '@/domain/entities'
import { parseAmount, type Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { CARD_COLOR_SWATCHES } from './cardColors'

export type CardFormValues = { name: string; color: HexColor; limit: Cents | null }

const FORM_ID = 'card-form'

/**
 * Create/edit card — name, colour, and an optional spending limit. Trimmed
 * from `cartoes.card.html`'s modal: `CreditCard` (`domain/entities.ts`) only
 * has `id`/`name`/`color`/`limit`/`order`. The mockup's brand chip, last-4
 * digits, owner and billing-cycle disclosure ("Adicionar detalhes") have no
 * domain field to hold them — trimmed, not invented. See the PR description.
 */
export function CardFormDialog({
  open,
  onOpenChange,
  mode,
  initialValues,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  initialValues: CardFormValues
  onSubmit: (values: CardFormValues) => void
}) {
  const t = useTranslations('cards.form')
  const format = useFormatters()
  const [name, setName] = useState(initialValues.name)
  const [color, setColor] = useState(initialValues.color)
  const [limit, setLimit] = useState(initialValues.limit)
  // Null means "not being edited" — the field then shows `limit` formatted.
  // While it holds a string, that string is exactly what was typed, same
  // rule as the canonical AmountField (nagi-design/reference).
  const [typedLimit, setTypedLimit] = useState<string | null>(null)
  // Typed text that is not an amount. It blocks saving rather than becoming
  // "no limit": dropping what somebody typed without a word is a silent edit.
  const [limitInvalid, setLimitInvalid] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initialValues.name)
    setColor(initialValues.color)
    setLimit(initialValues.limit)
    setTypedLimit(null)
    setLimitInvalid(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const trimmedName = name.trim()
  const limitDisplay = typedLimit ?? (limit !== null ? format.amountInput(limit) : '')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (trimmedName === '' || limitInvalid) return
    onSubmit({ name: trimmedName, color, limit })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="card-form-dialog">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-8 w-11 shrink-0 items-center justify-center rounded-sm border border-border"
            style={{
              background: `color-mix(in oklab, ${color} 12%, var(--surface))`,
              borderColor: `color-mix(in oklab, ${color} 30%, var(--surface))`,
            }}
          />
          <DialogTitle className="text-subhead">
            {mode === 'create' ? t('createTitle') : t('editTitle')}
          </DialogTitle>
        </div>

        <DialogDescription className="sr-only">{t('description')}</DialogDescription>

        <form
          id={FORM_ID}
          className="-m-1 flex min-h-0 flex-col gap-4 overflow-y-auto p-1"
          onSubmit={handleSubmit}
        >
          <div className="flex flex-col gap-2">
            <label className="text-caption font-semibold text-foreground-muted" htmlFor="card-name">
              {t('nameLabel')}
            </label>
            <input
              id="card-name"
              data-testid="card-name"
              className="rounded-md border border-border-strong bg-surface px-3 py-2 text-body text-foreground transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
              value={name}
              placeholder={t('namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-caption font-semibold text-foreground-muted">
              {t('colorLabel')}
            </span>
            <ColorPicker
              colors={CARD_COLOR_SWATCHES}
              value={color}
              onChange={setColor}
              label={t('colorLabel')}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label
              className="text-caption font-semibold text-foreground-muted"
              htmlFor="card-limit"
            >
              {t('limitLabel')}{' '}
              <span className="font-regular text-foreground-muted">
                {`(${t('limitOptionalHint')})`}
              </span>
            </label>
            {/* The symbol sits outside the editable text, as the design draws it. */}
            <span
              className={cn(
                'flex items-center gap-2 rounded-md border bg-surface px-3 transition-colors duration-fast ease-settle focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring motion-reduce:transition-none',
                limitInvalid ? 'border-danger' : 'border-border-strong',
              )}
            >
              <span className="numeric text-body text-foreground-subtle">
                {format.currencySymbol}
              </span>
              <input
                id="card-limit"
                data-testid="card-limit"
                inputMode="decimal"
                className="min-w-0 flex-1 border-none bg-transparent py-2 text-right text-body numeric text-foreground outline-none pointer-coarse:-my-1 pointer-coarse:py-3"
                value={limitDisplay}
                placeholder={format.amountInput(0)}
                onChange={(event) => {
                  const raw = event.target.value
                  setTypedLimit(raw)
                  const parsed = parseAmount(raw, format.decimalSeparator)
                  // A negative limit is not a limit: refused like any non-amount.
                  const valid = parsed.status === 'valid' && parsed.cents >= 0
                  setLimitInvalid(
                    parsed.status === 'invalid' || (parsed.status === 'valid' && !valid),
                  )
                  setLimit(valid ? parsed.cents : null)
                }}
                onBlur={() => {
                  // An invalid limit stays on screen as typed, so it can be fixed.
                  if (!limitInvalid) setTypedLimit(null)
                }}
                aria-invalid={limitInvalid || undefined}
                aria-describedby={limitInvalid ? 'card-limit-error' : undefined}
              />
            </span>
            {limitInvalid ? (
              <span id="card-limit-error" role="alert" className="text-body text-danger">
                {t('limitInvalid')}
              </span>
            ) : null}
          </div>
        </form>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="lg"
            data-testid="card-form-cancel"
            onClick={() => onOpenChange(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            form={FORM_ID}
            size="lg"
            disabled={trimmedName === '' || limitInvalid}
            data-testid="card-form-submit"
          >
            {mode === 'create' ? t('create') : t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
