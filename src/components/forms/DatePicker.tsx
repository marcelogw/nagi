import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import {
  addDays,
  calendarGrid,
  dateInMonth,
  dayOfMonth,
  DAYS_PER_WEEK,
  isoDateToDate,
  monthOfDate,
  today,
  type IsoDate,
} from '@/domain/date'
import { offset, type Month } from '@/domain/month'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'

type DatePickerProps = {
  /** Already translated — rendered as a real label naming the trigger. */
  label: string
  /** `null` is "no date yet": the trigger shows the placeholder. */
  value: IsoDate | null
  onChange: (date: IsoDate) => void
  /** Shown while there is no date. Defaults to the catalogue's "Pick a date". */
  placeholder?: string
  id?: string
  /** Error message. Present means invalid: the border goes `--danger` and the message is announced. */
  error?: string
}

/** The same day in `month`, clamped to its length — how paging a month keeps the day. */
function sameDayIn(month: Month, date: IsoDate): IsoDate {
  return dateInMonth(month, dayOfMonth(date))
}

/** Where each calendar key moves the focused day. Enter and Space are the button's own. */
const KEY_STEPS: Record<string, (date: IsoDate) => IsoDate> = {
  ArrowLeft: (date) => addDays(date, -1),
  ArrowRight: (date) => addDays(date, 1),
  ArrowUp: (date) => addDays(date, -DAYS_PER_WEEK),
  ArrowDown: (date) => addDays(date, DAYS_PER_WEEK),
  Home: (date) => addDays(date, -weekdayIndex(date)),
  End: (date) => addDays(date, DAYS_PER_WEEK - 1 - weekdayIndex(date)),
  PageUp: (date) => sameDayIn(offset(monthOfDate(date), -1), date),
  PageDown: (date) => sameDayIn(offset(monthOfDate(date), 1), date),
}

/** 0 for Sunday — the calendar's first column. */
function weekdayIndex(date: IsoDate): number {
  return isoDateToDate(date).getDay()
}

/**
 * A field trigger and a calm calendar popover — `components/forms/DatePicker`
 * in the design repo, drawn in `entrada.card.html`.
 *
 * Every label comes from `Intl` through `useFormatters()` — the month, the
 * weekday columns, the trigger's date and each day's accessible name — never
 * hand-typed and never the browser's locale. The value crossing the boundary
 * is an `IsoDate`, a calendar day; there is no time of day to drift across a
 * timezone.
 *
 * Selected day is a filled `--primary` circle, today a `--primary` ring, the
 * neighbouring months' days `--foreground-subtle`.
 *
 * The keyboard follows the WAI-ARIA date-picker grid: arrows move a day or a
 * week, Home/End go to the week's edges, PageUp/PageDown move a month keeping
 * the day, Enter or Space picks, Escape closes and focus returns to the
 * trigger. One day is in the tab order at a time (roving tabindex), so Tab
 * leaves the grid instead of walking forty-two buttons.
 */
export function DatePicker({ label, value, onChange, placeholder, id, error }: DatePickerProps) {
  const t = useTranslations('datePicker')
  const format = useFormatters()
  const generatedId = useId()
  const triggerId = id ?? generatedId
  const monthLabelId = `${triggerId}-month`
  const errorId = `${triggerId}-error`

  const [open, setOpen] = useState(false)
  // The day that holds the roving focus. The visible month always follows it.
  const [focused, setFocused] = useState<IsoDate>(() => value ?? today())
  const grid = useRef<HTMLTableElement>(null)

  const now = today()
  const month = monthOfDate(focused)
  const weeks = useMemo(() => {
    const days = calendarGrid(month)
    return Array.from({ length: days.length / DAYS_PER_WEEK }, (_, week) =>
      days.slice(week * DAYS_PER_WEEK, (week + 1) * DAYS_PER_WEEK),
    )
  }, [month])

  function focusDay(date: IsoDate) {
    setFocused(date)
    // After React has rendered the month the day lives in.
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)?.focus()
    })
  }

  function handleOpenChange(next: boolean) {
    // Every opening starts from the chosen day, or today — not from wherever
    // the last browse was left.
    if (next) setFocused(value ?? today())
    setOpen(next)
  }

  function handleGridKey(event: KeyboardEvent<HTMLTableElement>) {
    const step = KEY_STEPS[event.key]
    if (!step) return
    event.preventDefault()
    focusDay(step(focused))
  }

  function pick(date: IsoDate) {
    onChange(date)
    setOpen(false)
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={triggerId}>
        {label}
      </label>

      <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
        <PopoverPrimitive.Trigger
          id={triggerId}
          aria-invalid={error !== undefined || undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          className={cn(
            'flex items-center gap-2 rounded-md border bg-surface px-3 py-2 text-left transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
            error !== undefined ? 'border-danger' : 'border-input hover:border-border-strong',
          )}
        >
          <Calendar aria-hidden className="size-icon-sm shrink-0 text-foreground-muted" />
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-body',
              value ? 'text-foreground' : 'text-foreground-subtle',
            )}
          >
            {value ? format.date(value) : (placeholder ?? t('placeholder'))}
          </span>
        </PopoverPrimitive.Trigger>

        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={8}
            aria-label={label}
            className="z-50 w-(--calendar-width) rounded-lg border border-border bg-surface p-4 shadow-lg outline-none state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
            onOpenAutoFocus={(event) => {
              // Land on the chosen day, not on "previous month".
              event.preventDefault()
              focusDay(focused)
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <span
                id={monthLabelId}
                aria-live="polite"
                className="font-heading text-subhead font-bold text-foreground first-letter:uppercase"
              >
                {format.month(month)}
              </span>
              {/* 28px drawn, as entrada.card.html draws them; the `after:` box
                  grows the tap area to the 44px touch floor without moving a pixel. */}
              <span className="flex gap-1">
                <button
                  type="button"
                  aria-label={t('previousMonth')}
                  className="relative flex size-7 items-center justify-center rounded-md text-foreground-muted after:absolute after:-inset-2 transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
                  onClick={() => setFocused(sameDayIn(offset(month, -1), focused))}
                >
                  <ChevronLeft aria-hidden className="size-icon-sm" />
                </button>
                <button
                  type="button"
                  aria-label={t('nextMonth')}
                  className="relative flex size-7 items-center justify-center rounded-md text-foreground-muted after:absolute after:-inset-2 transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
                  onClick={() => setFocused(sameDayIn(offset(month, 1), focused))}
                >
                  <ChevronRight aria-hidden className="size-icon-sm" />
                </button>
              </span>
            </div>

            <table
              ref={grid}
              role="grid"
              aria-labelledby={monthLabelId}
              className="w-full table-fixed border-separate border-spacing-0.5"
              onKeyDown={handleGridKey}
            >
              <thead>
                <tr>
                  {weeks[0]?.map((date) => (
                    <th
                      key={date}
                      scope="col"
                      abbr={format.weekdayLong(date)}
                      className="py-1 text-caption font-medium text-foreground-subtle uppercase"
                    >
                      {format.weekdayShort(date)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={week[0]}>
                    {week.map((date) => {
                      const selected = date === value
                      const outside = monthOfDate(date) !== month
                      return (
                        <td key={date} role="gridcell" aria-selected={selected} className="p-0">
                          <button
                            type="button"
                            data-date={date}
                            tabIndex={date === focused ? 0 : -1}
                            aria-label={format.dateFull(date)}
                            aria-current={date === now ? 'date' : undefined}
                            className={cn(
                              'numeric flex aspect-square w-full items-center justify-center rounded-full border text-body transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
                              selected
                                ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary-hover'
                                : 'hover:bg-surface-muted',
                              !selected && (date === now ? 'border-primary' : 'border-transparent'),
                              !selected && (outside ? 'text-foreground-subtle' : 'text-foreground'),
                            )}
                            onClick={() => pick(date)}
                          >
                            {dayOfMonth(date)}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      {error !== undefined ? (
        <span id={errorId} role="alert" className="text-body text-danger">
          {error}
        </span>
      ) : null}
    </div>
  )
}
