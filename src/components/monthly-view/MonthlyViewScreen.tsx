import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Lock,
  PiggyBank,
  Plus,
  ReceiptText,
  Shuffle,
  type LucideIcon,
} from 'lucide-react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'use-intl'
import { useCategoryDisplay } from '@/components/categories/categoryDisplay'
import { ListRow } from '@/components/data-display/ListRow'
import type { MoneyTone } from '@/components/data-display/MoneyText'
import { DeleteEntryDialog } from '@/components/entries/DeleteEntryDialog'
import { EntryFormDialog } from '@/components/entries/EntryFormDialog'
import { useHeaderSlot } from '@/components/shell/header-slot'
import { EmptyState } from '@/components/states/EmptyState'
import { Button } from '@/components/ui/button'
import { findBill, isTotalTooLow } from '@/domain/card-bills'
import type { CardId } from '@/domain/entities'
import type { EditTarget } from '@/domain/entry-form'
import {
  rowFields,
  type BillRow,
  type ExpenseRow,
  type MonthRow,
  type StoredEntry,
} from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import { effectiveHorizon, type Month } from '@/domain/month'
import {
  groupByCategory,
  groupExpenses,
  rowCardId,
  savingsLocation,
  savingsYieldRate,
  selectableMonths,
  spendingBreakdown,
  type ExpenseGroupKind,
} from '@/domain/monthly-view'
import { useMonthExpenseRows, useMonthRows, useMonthSavingsRows } from '@/hooks/use-month-rows'
import { monthSummary } from '@/domain/totals'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { useToastStore } from '@/stores/toast-store'
import { CardBillDialog } from './CardBillDialog'
import { CardBillInfoDialog } from './CardBillInfoDialog'
import { CategoryGroupCard } from './CategoryGroupCard'
import { EntryInfoDialog } from './EntryInfoDialog'
import { MonthSelect } from './MonthSelect'
import { MonthSummaryCard } from './MonthSummaryCard'
import { SpendingBreakdownCard, type SpendingBar } from './SpendingBreakdownCard'

type MonthlyViewScreenProps = {
  /** The month on screen — the route's param, never store state. */
  month: Month
  /** Moves to another month — the route navigates, so the month stays in the URL. */
  onMonthChange: (month: Month) => void
}

/** The three columns, by the entry kind each holds — the entry form's three segments. */
type ColumnKind = EditTarget['kind']

/** What a row's info panel opens on: the row it draws, and the entry its actions act on. */
type InfoTarget = { row: MonthRow<StoredEntry>; target: EditTarget }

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
 * Entradas, Guardou and Despesas columns of the approved anchor
 * (`ui-kit/visao-mensal.card.html`, its two-column layout) in collapsible
 * cards with the group's total, every row carrying info → edit → delete.
 * Entradas and Guardou group by category; Despesas as Fixas, Variáveis and
 * Cartão / Parcelas (`docs/decisions.md`).
 *
 * The header carries the month selector (`MonthSelect`), offering the
 * month's year up to the horizon. The right rail holds "Resumo do mês"
 * (`MonthSummaryCard`, its totals from `domain/totals.ts`) and, under it,
 * "Para onde foi o dinheiro" (`SpendingBreakdownCard`).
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
  const expenseRows = useMonthExpenseRows(month)
  const savingsRows = useMonthSavingsRows(month)
  const cards = useCatalogStore((state) => state.creditCards)
  const incomeByCategory = useMemo(
    () => groupByCategory(incomeRows, categories),
    [incomeRows, categories],
  )
  const expenseByKind = useMemo(() => groupExpenses(expenseRows), [expenseRows])
  const summary = useMemo(
    () => monthSummary({ income: incomeRows, expense: expenseRows, savings: savingsRows }),
    [incomeRows, expenseRows, savingsRows],
  )
  const breakdown = useMemo(
    () => spendingBreakdown(expenseRows, categories),
    [expenseRows, categories],
  )
  const savingsByCategory = useMemo(
    () => groupByCategory(savingsRows, categories),
    [savingsRows, categories],
  )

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
        target: { kind: 'income', row },
        Icon,
        meta: t('rowMeta', { date: format.dayShort(row.date), category: label }),
      })),
    }
  })
  // Guardou groups by category too; a row names where the money was left
  // when it says, as the anchor's "Conta poupança" does, else its category.
  const savingsGroups: ColumnGroup[] = savingsByCategory.map((group) => {
    const { label, Icon } = display(group.categoryId)
    return {
      key: group.categoryId,
      label,
      Icon,
      total: group.total,
      rows: group.rows.map((row) => {
        // `groupByCategory` hands back plain month rows; a savings row is always stored.
        if (row.source !== 'entry') throw new Error('A savings row is always a stored entry')
        const location = savingsLocation(row.entry)
        const date = format.dayShort(row.date)
        return {
          row,
          target: { kind: 'savings', entry: row.entry },
          Icon,
          meta: location
            ? t('rowMetaLocation', { date, location })
            : t('rowMeta', { date, category: label }),
        }
      }),
    }
  })
  const cardName = (row: ExpenseRow) => {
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
      if (row.source === 'bill') {
        const card = cardName(row)
        const meta = isTotalTooLow(row) ? t('bill.rowTooLow', { card }) : card
        return { bill: row, title: t('bill.other'), actionName: t('bill.rowName', { card }), meta }
      }
      const target: EditTarget = { kind: 'expense', row }
      if (group.kind === 'card') return { row, target, Icon: CreditCard, meta: cardName(row) }
      const { label, Icon } = display(rowFields(row).categoryId)
      return { row, target, Icon, meta: label }
    }),
  }))
  const spendingBars = breakdown.map((line): SpendingBar => {
    const { total, share } = line
    if (line.kind === 'installment') {
      const label = t('breakdown.installments')
      return { key: line.kind, label, Icon: CreditCard, color: undefined, total, share }
    }
    if (line.kind === 'bill') {
      const label = t('breakdown.bill')
      return { key: line.kind, label, Icon: CreditCard, color: undefined, total, share }
    }
    return { key: `category:${line.categoryId}`, ...display(line.categoryId), total, share }
  })
  // A month holding only savings is not empty: Guardou is a third of what it shows.
  const isEmpty = incomeRows.length === 0 && expenseRows.length === 0 && savingsRows.length === 0

  const headingRef = useRef<HTMLHeadingElement>(null)
  const [formTarget, setFormTarget] = useState<EditTarget | 'new' | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<EditTarget | null>(null)
  const [infoTarget, setInfoTarget] = useState<InfoTarget | null>(null)

  // A closing dialog stays mounted for its exit animation, so each one reads
  // its last target rather than the null that closing it set — otherwise the
  // panel empties, or flips from edit to create, while it fades out.
  const lastForm = useRef<EditTarget | 'new' | null>(null)
  if (formTarget) lastForm.current = formTarget
  const formShown = formTarget ?? lastForm.current
  const lastDelete = useRef<EditTarget | null>(null)
  if (deleteTarget) lastDelete.current = deleteTarget
  const deleteShown = deleteTarget ?? lastDelete.current
  const lastInfo = useRef<InfoTarget | null>(null)
  if (infoTarget) lastInfo.current = infoTarget
  const infoShown = infoTarget ?? lastInfo.current

  // Which cards the bill form offers: the one whose total changes, or every
  // card with no total this month.
  const [billCard, setBillCard] = useState<CardId | 'new' | null>(null)
  const [billInfo, setBillInfo] = useState<BillRow | null>(null)
  const lastBillCard = useRef<CardId | 'new' | null>(null)
  if (billCard) lastBillCard.current = billCard
  const billCardShown = billCard ?? lastBillCard.current
  const lastBillInfo = useRef<BillRow | null>(null)
  if (billInfo) lastBillInfo.current = billInfo
  const billInfoShown = billInfo ?? lastBillInfo.current
  const cardsWithoutBill = useMemo(() => {
    const typed = new Set(
      expenseRows.flatMap((row) => (row.source === 'bill' ? [row.bill.cardId] : [])),
    )
    return cards.filter(({ id }) => !typed.has(id)).toSorted((a, b) => a.order - b.order)
  }, [cards, expenseRows])
  const setCardBill = useLedgerStore((state) => state.setCardBill)
  const deleteCardBill = useLedgerStore((state) => state.deleteCardBill)
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()

  function handleDeleteBill(row: BillRow) {
    const previous = deleteCardBill(month, row.bill.cardId)
    // The row leaves with the button that was pressed.
    headingRef.current?.focus({ preventScroll: true })
    if (!previous) return
    showToast({
      icon: CreditCard,
      message: t('bill.removed', { card: cardName(row) }),
      action: {
        label: t('bill.undo'),
        run: () => {
          // A total typed since then is the newer one: there is nothing to put back.
          const { cardBills } = useLedgerStore.getState()
          if (findBill(cardBills, previous.month, previous.cardId)) return
          try {
            setCardBill(previous)
          } catch (error) {
            reportStaleWrite(error)
          }
        },
      },
    })
  }

  const billActions: BillActions = {
    onInfo: setBillInfo,
    onEdit: (row) => setBillCard(row.bill.cardId),
    onDelete: handleDeleteBill,
  }
  const newBillButton =
    cardsWithoutBill.length > 0 ? (
      <Button
        type="button"
        variant="outline"
        className="border-border"
        data-testid="card-bill-new"
        onClick={() => setBillCard('new')}
      >
        <CreditCard aria-hidden className="size-icon-sm" />
        {t('bill.add')}
      </Button>
    ) : null

  const newEntryButton = (testId: string) => (
    <Button type="button" data-testid={testId} onClick={() => setFormTarget('new')}>
      <Plus aria-hidden className="size-icon-sm" />
      {t('new')}
    </Button>
  )

  const infoCategory = infoShown ? display(rowFields(infoShown.row).categoryId) : undefined
  const InfoIcon = infoCategory?.Icon
  const infoTargetShown = infoShown?.target
  const infoCard =
    infoTargetShown?.kind === 'expense' && rowCardId(infoTargetShown.row) !== undefined
      ? cardName(infoTargetShown.row)
      : null
  const infoSaving = infoTargetShown?.kind === 'savings' ? infoTargetShown.entry : null

  return (
    <div className="flex flex-1 flex-col gap-5" data-testid="monthly-view" data-month={month}>
      <div className="flex flex-col gap-4 wide:flex-row wide:items-start wide:justify-between">
        <div className="flex flex-col gap-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-title font-extrabold tracking-tight text-foreground outline-none"
          >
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
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              {newEntryButton('entry-new-empty')}
              {newBillButton}
            </div>
          }
        />
      ) : (
        // Keyed by month: a group's open and "see all" state belongs to the month it was set in.
        <div
          key={month}
          className="grid flex-1 grid-cols-1 content-start gap-4 rail:grid-cols-(--month-layout) rail:grid-rows-(--month-rows) rail:content-stretch rail:gap-0"
        >
          {/* "Resumo do mês": the summary card at the top of the scroll below
              1200px (`responsivo.card.html`), the anchor's right rail from there
              up — on its own tinted ground behind a divider, bled to the edges
              of <main> as the anchor runs it to the window's. The rail is two
              cells, this and the breakdown's, so that below 1200px the
              breakdown can follow the columns in the DOM too. Its pb-1 keeps
              the card's shadow from being cut by the next cell's ground. */}
          <aside className="flex flex-col rail:col-start-2 rail:row-start-1 rail:-mt-5 rail:-mr-6 rail:border-l rail:border-border rail:bg-surface-subtle rail:px-5 rail:pt-5 rail:pb-1">
            <MonthSummaryCard summary={summary} />
          </aside>
          <div className="grid grid-cols-1 items-start gap-4 rail:col-start-1 rail:row-span-2 rail:row-start-1 wide:grid-cols-(--month-columns) wide:grid-rows-(--month-rows) rail:pr-5">
            {/* The DOM — and so the reading and focus order — is Entradas,
                Despesas, Guardou, which is how the columns stack below 960px
                (`responsivo.card.html`). From 960px up, grid placement puts
                Guardou under Entradas behind a divider, as the anchor's
                two-column layout draws it, and Despesas beside both. */}
            <Column
              kind="income"
              className="wide:col-start-1 wide:row-start-1"
              groups={incomeGroups}
              onInfo={setInfoTarget}
              onEdit={setFormTarget}
              onDelete={setDeleteTarget}
            />
            <Column
              kind="expense"
              className="wide:col-start-2 wide:row-span-2 wide:row-start-1"
              groups={expenseGroups}
              billActions={billActions}
              footer={newBillButton}
              onInfo={setInfoTarget}
              onEdit={setFormTarget}
              onDelete={setDeleteTarget}
            />
            {/* pt-1 tops the row gap up to the gap-5 either side of the divider. */}
            <div className="flex min-w-0 flex-col gap-5 wide:col-start-1 wide:row-start-2 wide:pt-1">
              <div aria-hidden className="mx-1 hidden h-px bg-border wide:block" />
              <Column
                kind="savings"
                groups={savingsGroups}
                onInfo={setInfoTarget}
                onEdit={setFormTarget}
                onDelete={setDeleteTarget}
              />
            </div>
          </div>
          {/* The rail's second cell. With nothing spent it holds no card, but
              still carries the rail's ground down to the foot of the screen. */}
          <div
            className={cn(
              'flex-col rail:col-start-2 rail:row-start-2 rail:-mr-6 rail:-mb-6 rail:flex rail:border-l rail:border-border rail:bg-surface-subtle rail:px-5 rail:pt-3 rail:pb-6',
              spendingBars.length > 0 ? 'flex' : 'hidden',
            )}
          >
            {spendingBars.length > 0 ? (
              <SpendingBreakdownCard month={month} bars={spendingBars} />
            ) : null}
          </div>
        </div>
      )}

      <EntryFormDialog
        open={formTarget !== null}
        onOpenChange={(open) => {
          if (!open) setFormTarget(null)
        }}
        month={month}
        target={formShown === 'new' || formShown === null ? undefined : formShown}
        fallbackFocus={() => headingRef.current}
      />

      <CardBillDialog
        open={billCard !== null}
        onOpenChange={(open) => {
          if (!open) setBillCard(null)
        }}
        month={month}
        cards={
          billCardShown === 'new'
            ? cardsWithoutBill
            : cards.filter((card) => card.id === billCardShown)
        }
        rows={expenseRows}
        fallbackFocus={() => headingRef.current}
      />

      <CardBillInfoDialog
        open={billInfo !== null}
        onOpenChange={(open) => {
          if (!open) setBillInfo(null)
        }}
        row={billInfoShown}
        card={billInfoShown ? cardName(billInfoShown) : ''}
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
          fallbackFocus={() => headingRef.current}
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
        location={infoSaving ? (savingsLocation(infoSaving) ?? null) : null}
        yieldRate={infoSaving ? (savingsYieldRate(infoSaving) ?? null) : null}
      />
    </div>
  )
}

/** Each column's head, as the anchor colours it: income in its teal tint, Guardou in the primary's, expense neutral. */
const COLUMN_HEAD: Record<
  ColumnKind,
  { Icon: LucideIcon; head: string; icon: string; label: string }
> = {
  income: {
    Icon: ArrowDownLeft,
    head: 'bg-success-tint',
    icon: 'text-success-text',
    label: 'text-success-text',
  },
  savings: {
    Icon: PiggyBank,
    head: 'bg-primary-tint',
    icon: 'text-primary-text',
    label: 'text-primary-text',
  },
  expense: {
    Icon: ArrowUpRight,
    head: 'bg-surface-muted',
    icon: 'text-foreground-muted',
    label: 'text-foreground',
  },
}

/** Each column's amount colour — the anchor draws Guardou's in the primary's text tone. */
const AMOUNT_TONE: Record<ColumnKind, MoneyTone> = {
  income: 'income',
  savings: 'savings',
  expense: 'expense',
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
  rows: (ColumnRow | ColumnBillRow)[]
}

/** One row as a column draws it: what it shows, and what its actions act on. */
type ColumnRow = {
  row: MonthRow<StoredEntry>
  target: EditTarget
  Icon: LucideIcon | undefined
  meta: string
}

/** What is left of a card's typed bill. No entry is behind it, so its actions are its own. */
type ColumnBillRow = { bill: BillRow; title: string; actionName: string; meta: string }

type BillActions = {
  onInfo: (row: BillRow) => void
  onEdit: (row: BillRow) => void
  onDelete: (row: BillRow) => void
}

type ColumnProps = {
  kind: ColumnKind
  groups: ColumnGroup[]
  /** Placement only — the order the column takes in the narrow, single-column flow. */
  className?: string
  onInfo: (target: InfoTarget) => void
  onEdit: (target: EditTarget) => void
  onDelete: (target: EditTarget) => void
  billActions?: BillActions
  /** Under the groups — an action of the column's own. */
  footer?: ReactNode
}

/**
 * One of the three columns. With nothing recorded on its side, it says so in
 * a neutral empty state: the month as a whole is not empty (that case takes
 * the whole screen, in coral), so only the column's own head is repeated in it.
 */
function Column({
  kind,
  groups,
  className,
  onInfo,
  onEdit,
  onDelete,
  billActions,
  footer,
}: ColumnProps) {
  const t = useTranslations('monthlyView')
  const head = COLUMN_HEAD[kind]
  // Spelled out per kind, never assembled: `check-messages` reads literal keys.
  const text: Record<ColumnKind, { title: string; emptyTitle: string; emptyMessage: string }> = {
    income: {
      title: t('columns.income'),
      emptyTitle: t('emptyColumn.income.title'),
      emptyMessage: t('emptyColumn.income.message'),
    },
    savings: {
      title: t('columns.savings'),
      emptyTitle: t('emptyColumn.savings.title'),
      emptyMessage: t('emptyColumn.savings.message'),
    },
    expense: {
      title: t('columns.expense'),
      emptyTitle: t('emptyColumn.expense.title'),
      emptyMessage: t('emptyColumn.expense.message'),
    },
  }
  const { title, emptyTitle, emptyMessage } = text[kind]

  return (
    <section
      className={cn('flex min-w-0 flex-col gap-3', className)}
      data-testid={`monthly-view-${kind}`}
    >
      <div className={cn('flex items-center gap-2 rounded-md px-3 py-3', head.head)}>
        <head.Icon aria-hidden className={cn('size-icon-md shrink-0', head.icon)} />
        <h3 className={cn('font-heading text-subhead font-extrabold', head.label)}>{title}</h3>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          icon={<head.Icon aria-hidden className="size-icon-xl" />}
          title={emptyTitle}
          message={emptyMessage}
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
          {group.rows.map((item) => {
            if ('bill' in item) {
              const { bill, title, actionName, meta } = item
              return (
                <ListRow
                  key={`bill:${bill.bill.cardId}`}
                  dense
                  icon={<CreditCard className="size-icon-md" />}
                  title={title}
                  actionName={actionName}
                  meta={meta}
                  amount={bill.remainder}
                  amountTone={AMOUNT_TONE[kind]}
                  onInfo={() => billActions?.onInfo(bill)}
                  onEdit={() => billActions?.onEdit(bill)}
                  onDelete={() => billActions?.onDelete(bill)}
                />
              )
            }
            const { row, target, Icon, meta } = item
            const fields = rowFields(row)
            return (
              <ListRow
                key={rowKey(row)}
                dense
                icon={Icon ? <Icon className="size-icon-md" /> : null}
                title={fields.name}
                meta={meta}
                amount={fields.amount}
                amountTone={AMOUNT_TONE[kind]}
                recurring={row.source === 'rule'}
                installment={
                  row.source === 'installment'
                    ? {
                        number: row.occurrence.number,
                        total: row.occurrence.installment.totalInstallments,
                      }
                    : undefined
                }
                onInfo={() => onInfo({ row, target })}
                onEdit={() => onEdit(target)}
                onDelete={() => onDelete(target)}
              />
            )
          })}
        </CategoryGroupCard>
      ))}

      {footer}
    </section>
  )
}

function rowKey(row: MonthRow<StoredEntry>): string {
  if (row.source === 'entry') return row.entry.id
  if (row.source === 'installment') return `${row.occurrence.installment.id}:${row.date}`
  return `${row.occurrence.recurrence.id}:${row.date}`
}
