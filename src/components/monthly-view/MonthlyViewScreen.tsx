import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Lock,
  Plus,
  ReceiptText,
  Shuffle,
  type LucideIcon,
} from 'lucide-react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'use-intl'
import { useDefaultCategoryLabels, categoryLabel } from '@/components/categories/categoryLabels'
import { ListRow } from '@/components/data-display/ListRow'
import { DeleteEntryDialog } from '@/components/entries/DeleteEntryDialog'
import { EntryFormDialog } from '@/components/entries/EntryFormDialog'
import { useHeaderSlot } from '@/components/shell/header-slot'
import { EmptyState } from '@/components/states/EmptyState'
import { Button } from '@/components/ui/button'
import type { CategoryId, Expense } from '@/domain/entities'
import type { EditTarget } from '@/domain/entry-form'
import type { LedgerEntry, MonthRow } from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import { effectiveHorizon, type Month } from '@/domain/month'
import {
  groupByCategory,
  groupExpenses,
  rowCardId,
  rowFields,
  selectableMonths,
  type ExpenseGroupKind,
} from '@/domain/monthly-view'
import { useMonthRows } from '@/hooks/use-month-rows'
import { useFormatters } from '@/i18n/formatters'
import { resolveIcon } from '@/lib/resolve-icon'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore, type EntryKind } from '@/stores/ledger-store'
import { CategoryGroupCard } from './CategoryGroupCard'
import { EntryInfoDialog } from './EntryInfoDialog'
import { MonthSelect } from './MonthSelect'

type MonthlyViewScreenProps = {
  /** The month on screen — the route's param, never store state. */
  month: Month
  /** Moves to another month — the route navigates, so the month stays in the URL. */
  onMonthChange: (month: Month) => void
}

type RowTarget = Extract<EditTarget, { kind: EntryKind }>

/** How a category reads on screen: its label and, when it has one, its icon. */
type CategoryDisplay = (id: CategoryId) => { label: string; Icon: LucideIcon | undefined }

function useCategoryDisplay(): CategoryDisplay {
  const categories = useCatalogStore((state) => state.categories)
  const defaults = useDefaultCategoryLabels()
  const byId = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  )
  return (id) => {
    const category = byId.get(id)
    return {
      label: category ? categoryLabel(category, defaults) : id,
      Icon: category?.icon ? resolveIcon(category.icon) : undefined,
    }
  }
}

/** The route's component. `beforeLoad` already refused anything that is not a `Month`. */
export function MonthlyViewRoute() {
  const { month } = useParams({ from: '/months/$month' })
  const navigate = useNavigate()
  return (
    <MonthlyViewScreen
      month={month as Month}
      onMonthChange={(next) => void navigate({ to: '/months/$month', params: { month: next } })}
    />
  )
}

/**
 * `/months/$month` — the monthly view, as far as the ledger reaches: the
 * Entradas and Despesas columns of the approved anchor
 * (`ui-kit/visao-mensal.card.html`) in collapsible cards with the group's
 * total, every row carrying info → edit → delete. Entradas groups by category;
 * Despesas as Fixas, Variáveis and Cartão / Parcelas (`docs/decisions.md`).
 *
 * The header carries the month selector (`MonthSelect`), offering the
 * month's year up to the horizon. What the anchor draws beyond that has a
 * named owner and is not built here: the Guardou column and "Resumo do mês"
 * (EPIC-007) and "Para onde foi o dinheiro" (charts). With the summary rail
 * gone, the two columns take the width it held.
 *
 * Every row is derived — stored entries, the rules' occurrences and the
 * installment plans' months, `3/12` beside them (`useMonthRows`) — and grouped by `groupByCategory` and `groupExpenses`, so nothing is sorted or
 * summed here.
 */
export function MonthlyViewScreen({ month, onMonthChange }: MonthlyViewScreenProps) {
  const t = useTranslations('monthlyView')
  const format = useFormatters()
  const categories = useCatalogStore((state) => state.categories)
  const display = useCategoryDisplay()
  const storedHorizon = useLedgerStore((state) => state.horizon)
  const headerSlot = useHeaderSlot()
  const months = useMemo(
    () => selectableMonths(month, effectiveHorizon(storedHorizon)),
    [month, storedHorizon],
  )

  const incomeRows = useMonthRows('income', month)
  const expenseRows = useMonthRows('expense', month)
  const cards = useCatalogStore((state) => state.creditCards)
  const incomeByCategory = useMemo(
    () => groupByCategory(incomeRows, categories),
    [incomeRows, categories],
  )
  const expenseByKind = useMemo(() => groupExpenses(expenseRows), [expenseRows])

  // Entradas groups by category; Despesas by Fixas · Variáveis · Cartão /
  // Parcelas, its rows naming their category — or their card, in Cartão.
  const incomeGroups: ColumnGroup[] = incomeByCategory.map((group) => {
    const { label, Icon } = display(group.categoryId)
    return {
      key: group.categoryId,
      label,
      Icon,
      total: group.total,
      rows: group.rows.map((row) => ({
        row,
        Icon,
        meta: t('rowMeta', { date: format.dayShort(row.date), category: label }),
      })),
    }
  })
  const cardName = (row: MonthRow<Expense>) => {
    const id = rowCardId(row)
    return cards.find((card) => card.id === id)?.name ?? id ?? ''
  }
  const expenseGroupLabel: Record<ExpenseGroupKind, string> = {
    fixed: t('expenseGroups.fixed'),
    variable: t('expenseGroups.variable'),
    card: t('expenseGroups.card'),
  }
  const expenseGroups: ColumnGroup[] = expenseByKind.map((group) => ({
    key: group.kind,
    label: expenseGroupLabel[group.kind],
    Icon: EXPENSE_GROUP_ICON[group.kind],
    total: group.total,
    // The anchor draws Cartão / Parcelas folded: a statement is read by its total.
    defaultOpen: group.kind !== 'card',
    rows: group.rows.map((row) => {
      if (group.kind === 'card') return { row, Icon: CreditCard, meta: cardName(row) }
      const { label, Icon } = display(rowFields(row).categoryId)
      return { row, Icon, meta: label }
    }),
  }))
  const isEmpty = incomeRows.length === 0 && expenseRows.length === 0

  const [formTarget, setFormTarget] = useState<RowTarget | 'new' | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RowTarget | null>(null)
  const [infoTarget, setInfoTarget] = useState<RowTarget | null>(null)

  // A closing dialog stays mounted for its exit animation, so each one reads
  // its last target rather than the null that closing it set — otherwise the
  // panel empties, or flips from edit to create, while it fades out.
  const lastForm = useRef<RowTarget | 'new' | null>(null)
  if (formTarget) lastForm.current = formTarget
  const formShown = formTarget ?? lastForm.current
  const lastDelete = useRef<RowTarget | null>(null)
  if (deleteTarget) lastDelete.current = deleteTarget
  const deleteShown = deleteTarget ?? lastDelete.current
  const lastInfo = useRef<RowTarget | null>(null)
  if (infoTarget) lastInfo.current = infoTarget
  const infoShown = infoTarget ?? lastInfo.current

  const newEntryButton = (testId: string) => (
    <Button type="button" data-testid={testId} onClick={() => setFormTarget('new')}>
      <Plus aria-hidden className="size-icon-sm" />
      {t('new')}
    </Button>
  )

  const infoCategory = infoShown ? display(rowFields(infoShown.row).categoryId) : undefined
  const InfoIcon = infoCategory?.Icon
  const infoCard =
    infoShown?.kind === 'expense' && rowCardId(infoShown.row) !== undefined
      ? cardName(infoShown.row)
      : null

  return (
    <div className="flex flex-col gap-5" data-testid="monthly-view" data-month={month}>
      <div className="flex flex-col gap-4 wide:flex-row wide:items-start wide:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-title font-extrabold tracking-tight text-foreground">
            {t('title')}
          </h2>
          <p className="text-body text-foreground-muted">{t('subtitle')}</p>
        </div>
        {/* From 960px up the selector and "New entry" sit here, as the
            anchor draws them; below it they move to the shell's header and a
            FAB (`responsivo.card.html`). Both copies stay in the DOM and the
            stylesheet shows one, as the rail and the tab bar do. */}
        <div className="hidden items-center gap-2.5 wide:flex">
          <MonthSelect month={month} months={months} onChange={onMonthChange} />
          {newEntryButton('entry-new')}
        </div>
      </div>

      {headerSlot
        ? createPortal(
            <MonthSelect
              month={month}
              months={months}
              onChange={onMonthChange}
              testId="month-select-compact"
            />,
            headerSlot,
          )
        : null}

      {/* Over a populated list only — the empty state carries its own "New
          entry" and the FAB would be a second one. Portalled out of <main>,
          whose enter animation's transform would otherwise be the containing
          block a `fixed` element is placed against. */}
      {isEmpty
        ? null
        : createPortal(
            <Button
              type="button"
              aria-label={t('new')}
              data-testid="entry-new-fab"
              onClick={() => setFormTarget('new')}
              className="fixed right-4 bottom-above-tab-bar z-20 h-fab rounded-full px-5 text-body font-semibold shadow-lg wide:hidden"
            >
              <Plus aria-hidden className="size-icon-md" />
              {t('newShort')}
            </Button>,
            document.body,
          )}

      {isEmpty ? (
        <EmptyState
          accent="coral"
          icon={<ReceiptText aria-hidden className="size-icon-xl" />}
          title={t('empty.title', { month: format.monthName(month, { sentenceStart: true }) })}
          message={t('empty.message')}
          testId="monthly-view-empty"
          action={newEntryButton('entry-new-empty')}
        />
      ) : (
        // Keyed by month: a group's open and "see all" state belongs to the month it was set in.
        <div
          key={month}
          className="grid grid-cols-1 items-start gap-4 wide:grid-cols-(--month-columns)"
        >
          <Column
            kind="income"
            groups={incomeGroups}
            onInfo={setInfoTarget}
            onEdit={setFormTarget}
            onDelete={setDeleteTarget}
          />
          <Column
            kind="expense"
            groups={expenseGroups}
            onInfo={setInfoTarget}
            onEdit={setFormTarget}
            onDelete={setDeleteTarget}
          />
        </div>
      )}

      <EntryFormDialog
        open={formTarget !== null}
        onOpenChange={(open) => {
          if (!open) setFormTarget(null)
        }}
        month={month}
        target={formShown === 'new' || formShown === null ? undefined : formShown}
      />

      {/* Room under the last row for the FAB, so it never sits on an amount. */}
      {isEmpty ? null : <div aria-hidden className="h-clear-fab wide:hidden" />}

      {deleteShown ? (
        <DeleteEntryDialog
          open={deleteTarget !== null}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null)
          }}
          month={month}
          target={deleteShown}
        />
      ) : null}

      <EntryInfoDialog
        open={infoTarget !== null}
        onOpenChange={(open) => {
          if (!open) setInfoTarget(null)
        }}
        row={infoShown?.row ?? null}
        icon={InfoIcon ? <InfoIcon aria-hidden className="size-icon-md" /> : null}
        category={infoCategory?.label ?? ''}
        card={infoCard}
      />
    </div>
  )
}

/** Each column's head, as the anchor colours it: income in its teal tint, expense neutral. */
const COLUMN_HEAD: Record<
  EntryKind,
  { Icon: LucideIcon; head: string; icon: string; label: string }
> = {
  income: {
    Icon: ArrowDownLeft,
    head: 'bg-success-tint',
    icon: 'text-success-text',
    label: 'text-success-text',
  },
  expense: {
    Icon: ArrowUpRight,
    head: 'bg-surface-muted',
    icon: 'text-foreground-muted',
    label: 'text-foreground',
  },
}

/** The icon of each Despesas group, as the anchor draws them. */
const EXPENSE_GROUP_ICON: Record<ExpenseGroupKind, LucideIcon> = {
  fixed: Lock,
  variable: Shuffle,
  card: CreditCard,
}

/** One collapsible group as a column draws it: already labelled, its rows already worded. */
type ColumnGroup = {
  key: string
  label: string
  Icon: LucideIcon | undefined
  total: Cents
  defaultOpen?: boolean
  rows: { row: MonthRow<LedgerEntry>; Icon: LucideIcon | undefined; meta: string }[]
}

type ColumnProps = {
  kind: EntryKind
  groups: ColumnGroup[]
  onInfo: (target: RowTarget) => void
  onEdit: (target: RowTarget) => void
  onDelete: (target: RowTarget) => void
}

/**
 * One of the two columns. With nothing recorded on its side, it says so in a
 * neutral empty state: the month as a whole is not empty (that case takes the
 * whole screen, in coral), so only the column's own head is repeated in it.
 */
function Column({ kind, groups, onInfo, onEdit, onDelete }: ColumnProps) {
  const t = useTranslations('monthlyView')
  const head = COLUMN_HEAD[kind]
  // Spelled out per kind, never assembled: `check-messages` reads literal keys.
  const empty =
    kind === 'income'
      ? { title: t('emptyColumn.income.title'), message: t('emptyColumn.income.message') }
      : { title: t('emptyColumn.expense.title'), message: t('emptyColumn.expense.message') }

  return (
    <section className="flex min-w-0 flex-col gap-3" data-testid={`monthly-view-${kind}`}>
      <div className={cn('flex items-center gap-2 rounded-md px-3 py-3', head.head)}>
        <head.Icon aria-hidden className={cn('size-icon-md shrink-0', head.icon)} />
        <h3 className={cn('font-heading text-subhead font-extrabold', head.label)}>
          {kind === 'income' ? t('columns.income') : t('columns.expense')}
        </h3>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          icon={<head.Icon aria-hidden className="size-icon-xl" />}
          title={empty.title}
          message={empty.message}
          headingLevel="h4"
          testId={`monthly-view-${kind}-empty`}
        />
      ) : null}

      {groups.map((group) => (
        <CategoryGroupCard
          key={group.key}
          icon={group.Icon ? <group.Icon className="size-icon-sm" /> : null}
          label={group.label}
          count={group.rows.length}
          total={group.total}
          defaultOpen={group.defaultOpen}
          data-testid={`month-group-${group.key}`}
        >
          {group.rows.map(({ row, Icon, meta }) => {
            const fields = rowFields(row)
            // The union is per kind; the column knows which one it holds.
            const target = { kind, row } as RowTarget
            return (
              <ListRow
                key={rowKey(row)}
                dense
                icon={Icon ? <Icon className="size-icon-md" /> : null}
                title={fields.name}
                meta={meta}
                amount={fields.amount}
                amountTone={kind === 'income' ? 'income' : 'expense'}
                recurring={row.source === 'rule'}
                installment={
                  row.source === 'installment'
                    ? {
                        number: row.occurrence.number,
                        total: row.occurrence.installment.totalInstallments,
                      }
                    : undefined
                }
                onInfo={() => onInfo(target)}
                onEdit={() => onEdit(target)}
                onDelete={() => onDelete(target)}
              />
            )
          })}
        </CategoryGroupCard>
      ))}
    </section>
  )
}

function rowKey(row: MonthRow<LedgerEntry>): string {
  if (row.source === 'entry') return row.entry.id
  if (row.source === 'installment') return `${row.occurrence.installment.id}:${row.date}`
  return `${row.occurrence.recurrence.id}:${row.date}`
}
