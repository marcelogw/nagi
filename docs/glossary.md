# Glossary

One name per concept, so a single thing does not end up with three.

Identifiers, types and message keys use the canonical term below. No language
appears here: translations live in the message catalogues, so adding a locale is
a new catalogue plus a registry entry and changes nothing in this file.

## The domain

| Concept | In code |
| --- | --- |
| income | `income`, `Income` |
| expense | `expense`, `Expense` |
| savings entry | `savingsEntry`, `SavingsEntry` — set aside, not spent |
| net balance | `netBalance` — what the month leaves |
| goal | `goal`, `Goal` |
| goal status | `GoalStatus` — `completed`, `reached`, `overdue`, `on-track`, `behind`. Derived, never stored except `completed` (`Goal.status`) |
| forecast | `forecast` — a savings entry with `confirmed: false`, money planned but not moved; `forecastTotal` adds those from the current month up to a goal's deadline to its confirmed total |
| contribution | `contribution` — money put into a goal from /goals; stored as a confirmed savings entry with `goalId`, never an entity of its own |
| location | `location` on `SavingsEntry` — free text naming where the money was left |
| yield rate | `yieldRate` on `SavingsEntry` — free-text note of the return, never calculated |
| goal history | `goalHistory`, `GoalHistory` — a goal's movements (its confirmed savings entries, newest first) and its places (the same money summed by `location`) |
| reactivate | `reactivateGoal` — puts a completed goal back in progress |
| remaining amount | `remainingAmount` — what the target still lacks from the confirmed total |
| monthly need | `monthlyNeed` — what to set aside each month to reach a goal by its deadline |
| objectives | `objectives` — the seeded savings category for money put aside towards a plan. Not `goals`: a `Goal` is its own entity, tracked against a target, and one name means one thing |
| installment plan | `installmentPlan`, `InstallmentPlan`; one month's share is an `installment` |
| credit card | `creditCard`, `CreditCard` |
| card bill | `CardBill`, `cardBills` — what one card's bill came to in one month, typed as a total that includes the installments and entries on the card |
| bill remainder | `BillRow`, its `remainder` — the part of a card bill nothing entered explains. Derived, never stored |
| category | `category`, `Category` — the *kind* of an operation, single-valued, mandatory |
| category type | `type` on `Category` — which of `income`, `expense` or `savings` a category belongs to. Mandatory, and the axis every category list groups on |
| system category | `other-income`, `other-expense`, `other-savings` — one per category type, undeletable, and the reassignment target when a category of that type is deleted |
| tag | `tag`, `Tag` — the *context* of an operation, multi-valued, optional, user-created |
| catalogue | `catalogue` — the nav grouping over category, credit card and tag. A grouping, not a destination: no route, and the active destination is always one of its three leaves |
| recurrence | `recurrence`, `Recurrence` — the rule, stored once |
| occurrence | one month's row derived from a recurrence. Derived on read, never written ahead |
| exception | `RecurrenceException` — one month diverging from the rule, or skipped. Pointwise: it says nothing about the next month |
| close | `closeAt(rule, month)` in `domain/recurrence.ts` — sets `endMonth`. An operation, not a field: the stored fact is `endMonth`, and the `At` here reads "at a month", unlike `createdAt`/`completedAt`, which are timestamps |
| expense group | `ExpenseGroupKind` — `fixed` (a rule's occurrence), `variable` (a single entry), `card` (on a card, or an installment). Derived, never stored: how the Despesas column groups |
| spending breakdown | `spendingBreakdown`, `SpendingLine` — a month's expenses summed by category, largest first, with every installment in one `installment` line and every bill remainder in one `bill` line. Derived, never stored |
| analytics window | `AnalyticsWindow` — how far back the dashboard looks: `two-months`, `quarter`, `half-year` or `year`, ending at the current month |
| monthly change | `monthlyChange`, `MonthlyChange` — how a total moved from one month to the next: the difference, and its ratio to the previous month |
| unspent | `unspent` — income less expenses: what was saved plus what was left over |
| savings rate | `savingsRate` — savings over income, forecasts included |
| average expenses | `averageExpenses` — what a month spent on average over a window; `categoryAverages`, `CategoryAverage` split it by category |
| fixed and variable | `fixedAndVariable`, `FixedAndVariable` — all the expenses in two parts: what a rule produced, on a card or not, and the rest. Not the expense group, whose `fixed` and `variable` leave out anything on a card |
| category distribution | `categoryDistribution`, `DistributionLine` — the expenses of one or more months by category, the largest lines and one `rest` line |
| split | `splitAt(rule, month)` — closes the rule at M−1 and opens a new one at M. How "this and future" is stored; history is never rewritten |
| horizon | `horizon` — the last month the app derives and navigates to |
| payment | `Payment` — `upfront` or `installments`: whether an expense on a card is paid at once or becomes an installment plan. A form value, never stored: the plan is |
| repeat | `repeat` — the entry form's choice between `once` (a single entry) and `monthly` (a recurrence) |
| scope | `scope` — which months an edit or a delete of one month of a recurrence covers: that `month` alone (an exception) or that month `onwards` (a split, or a close) |
| name | `name` — what an entry is. Required on every entry |
| description | `description` — optional detail on an entry, read in its info panel and by search |
| monthly view | route `/months/$month`, destination id `months` |
| dashboard | route `/dashboard`, destination id `dashboard` |
| backup | `Snapshot` — everything the app holds except the settings, as one JSON file the user keeps. `lastExportedAt` is when this device last wrote one |
| export · import | `exportBackup`, `importBackup` — writing that file, and replacing what is on the device with one |
| profile | destination id `profile`, route `/settings` |

`income − expenses − savings = net balance`. Savings are subtracted rather than
counted as leftover cash: money set aside is neither spent nor free, and that
distinction is the reason the app exists.

The last two rows disagree with their concept on purpose — the destination is
the set of months and the route names one of them; the route holds settings, and
profile is where the design puts the way in.

## Money

`Cents`, an integer, everywhere: state, `src/domain/`, storage, props. Never a
float and never a formatted string. Formatting happens once at the edge, through
`useFormatters()` from `src/i18n`.

## Currency

A setting. Never derived from the language, never hardcoded — the design's `R$`
is one instance of the setting, not the setting.

## Reading the design artefacts

They are written in Portuguese. This maps their labels to the concepts above; it
is not a translation table and does not grow when the app gains a language.

| In the design | Concept |
| --- | --- |
| Entrou | income |
| Saiu | expense |
| Guardou | savings entry |
| Entrada · Despesa · Guardou | the entry form's three segments — the same three concepts the card calls Entrou · Saiu · Guardou |
| Repete · Uma vez · Todo mês | repeat — `once`, `monthly` |
| Só <mês> · <mês> em diante | scope — `month`, `onwards` |
| Balde · Entrada · Despesa · Guardar | the category form's type control — category type and its three values |
| Sobrou | net balance |
| Guardar (on a goal) · aporte | contribution |
| Local · Rendimento | location · yield rate, on a contribution's savings entry |
| Movimentações · Onde está guardado | goal history — its movements; its places |
| Reativar | reactivate |
| Meta | goal |
| No ritmo · Atingida · Concluída · Previsão · Falta | goal status `on-track`, `reached`, `completed` (the mockup's "Concluídas" filter also takes `reached`); the forecast; the remaining amount |
| Parcelamento | installment plan |
| Pagamento · À vista · Parcelado · Parcelas | payment — `upfront`, `installments`; the plan's `totalInstallments` |
| Bimestre · Trimestre · Semestre · Ano | analytics window — `two-months`, `quarter`, `half-year`, `year` |
| Guardou + sobrou | unspent |
| Outras (on the donut) | the distribution's `rest` line |
| Fixas · Variáveis · Cartão / Parcelas | expense group — `fixed`, `variable`, `card` |
| Cartão | credit card |
| Fatura do cartão | card bill |
| Fatura — outros | bill remainder |
| Categoria | category |
| Catálogo | catalogue |
| Visão Mensal | monthly view |
| Painel | dashboard |
| Perfil | profile |

## Related

Conventions in [`AGENTS.md`](../AGENTS.md) · the reasoning behind these choices
in [`decisions.md`](./decisions.md).
