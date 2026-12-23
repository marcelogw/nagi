# Decisions

Choices that shape the product and are expensive to reverse, each with the
reason it was made. A decision recorded here is made once; a decision that
lives in a conversation gets remade, differently, every time it comes up.

An entry is dated and never edited into a different decision — a change of mind
is a new entry that says what it supersedes.

The rules that follow from these live where they are enforced: coding
conventions in [`AGENTS.md`](../AGENTS.md), contribution rules in
[`CONTRIBUTING.md`](../CONTRIBUTING.md), vocabulary in
[`glossary.md`](./glossary.md).

---

## Decided

### English is the source language, and currency does not follow it

_2026-07-28_

`en` is the source locale and the naming authority for every identifier, type
and message key. `pt-BR` is the first translation, with more to follow — the
locale registry is a list, not a pair.

Currency is a separate setting. It is never derived from the language and never
hardcoded to one value.

**Why:** an open-source project needs one contribution language, and the
alternative — Portuguese identifiers with English keywords around them — makes
every reader translate before they can read. Tying currency to language is the
same mistake one layer down: a Portuguese speaker in Lisbon does not spend
reais, and someone reading the app in English in São Paulo does.

### Money is stored as integer cents

_2026-07-28_

Every amount in code is `Cents`, an integer. Floats appear nowhere — not in
state, not in storage, not in props. Formatting happens at the edge.

**Why:** `12.30` has no exact binary representation. Summing a month of them
drifts, and a finance app whose totals are off by a cent is wrong in the one
way users notice.

### Delete is red, never coral

_2026-07-28_

Destructive actions use `--danger`. Coral is the brand accent and is not
available to them.

**Why:** the accent appears roughly once per screen and carries the brand.
Spending it on deletion dilutes the accent and makes destruction read as
decoration.

### Notes are out of 1.0

_2026-07-28_

A free-text notes feature is not part of the first release. It stays on the
backlog, deprioritised.

**Why:** the approved monthly view has nowhere to put it, and nothing else in
1.0 depends on it. Adding it would mean redesigning the one screen the whole
app is anchored to.

### Local-first on IndexedDB, with no storage abstraction

_2026-07-28_

Data lives in the browser, through IndexedDB. There is no repository interface,
no storage adapter, and no client for a backend.

**Why:** there is no sync layer designed yet, so an abstraction over storage
would be a guess at an API nobody has specified. It gets designed against a real
backend, or not at all.

The authentication and backend technology for hosted sync is **not chosen**.
That decision needs its own entry here, written when the work starts.

### Local storage sits behind a `StorageAdapter`

_2026-08-06 · supersedes "Local-first on IndexedDB, with no storage abstraction" (2026-07-28)_

Where local state persists is now a formalised contract:
`src/persistence/storage-adapter.ts` defines `StorageAdapter`, a small
get/set/remove-plus-backup interface. `indexedDbAdapter`
(`src/persistence/db.ts`) is the only implementation and the only one wired
up — there is no registry and no user-facing backend choice.
`settings-store.ts` stays on `localStorage`, outside the contract: the theme
has to be read synchronously before React mounts, and IndexedDB is async.

**Why:** the previous entry's reasoning still holds for *sync* — no backend
is chosen, so a sync interface would be a guess. It does not hold for
*swapping where local data lives*: this is an open-source project, and adding
or replacing a local storage backend (OPFS, SQLite-wasm, a Node adapter for a
self-hosted server variant) should be a contained, one-file change. The seam
already existed implicitly, through Zustand's `persist({ storage })` option —
this decision formalises it rather than inventing something new.

Remote sync (Nagi Cloud) remains a separate, still-undesigned `SyncAdapter`
seam layered above this one. Authentication and backend technology for it
remain unchosen, unchanged from the superseded entry.

### Tailwind is the styling language for all product code

_2026-08-06_

Every component in `src/` is styled with Tailwind utilities over the design
tokens. There is no hand-written `.css` per component and no CSS Modules.
`src/components/ui/` stops being an exception and becomes the norm — the whole
tree speaks one styling language.

Three things follow from it, and they are part of the decision, not
implementation detail:

1. **Tailwind's default colour palette is cleared** (`--color-*: initial` in
   `@theme`). Only the semantic roles exist as utilities. `bg-gray-100` then
   generates nothing and breaks visibly, instead of rendering a plausible
   off-system grey nobody catches in review.
2. **The type scale is exposed under semantic role names** — `text-body`,
   `text-title`, `text-display`, mirroring the roles `typography.css` already
   documents. No t-shirt sizes: Tailwind's `text-base` is 16px and this
   design's body is 14px, and a utility whose name disagrees with its value is
   a trap. The `--text-*` tokens keep their current names, because the design
   repo symlinks `src/styles/tokens/` and the mockups read them directly.
3. **A small `.css` layer survives, and that is honest, not an escape hatch.**
   It holds what Tailwind genuinely cannot express — `@keyframes`, `mask:` on a
   pseudo-element, `env(safe-area-inset-bottom)`, `color-scheme` — and nothing
   else. A component style that lands there instead of in a `className` is a
   defect.

**Why:** two reasons survived scrutiny; several popular ones did not.

*An off-scale value has to announce itself.* Tailwind forces one into a marked
syntax — `w-[13px]`, `tracking-[-0.01em]` — which is greppable, so design drift
is machine-detectable. Hand-written CSS has no such marker: `width: 13px` is
indistinguishable from any other line. This is a structural property of the
tool, independent of any linter written around it. It was not theoretical when
this was decided: the CSS written the same week already carried `gap: 2px`
(off the 4px grid), `letter-spacing: -0.01em` (`--tracking-tight` exists and is
-0.02em), and four bare pixel sizes — none of which any check could see.

*This codebase is written end to end by AI, and the two approaches fail
differently.* Hand-written CSS fails silently in the ways an LLM fails most:
an invented `var(--text-md)` is dropped with no error and renders a wrong page;
a class name that disagrees between the stylesheet and the JSX applies nothing;
dead rules survive every deletion because cleanup requires remembering. Tailwind
removes the two-file synchronisation entirely, removes the naming step, deletes
styles with the component, and — once the default palette is cleared — turns an
invented utility into a visible break rather than a plausible one. The base
utility vocabulary is also among the most heavily represented code there is,
which is where hallucination is lowest.

**Considered and rejected:**

- **CSS Modules** — solves scope, dead code and co-location for the price of
  three renamed files and zero dependencies, and keeps the design's CSS
  vocabulary. Rejected on the two reasons above: it still has no marker for an
  off-scale value, and it keeps the two-file synchronisation that is the
  dominant LLM failure mode. It was the strongest alternative.
- **Plain CSS + BEM (the status quo)** — same objections, plus scope isolation
  by discipline rather than by build.
- **UnoCSS** — its headline feature is that `m-13` generates `margin: 13px`
  with no configuration and no brackets. That deletes the marker this decision
  rests on, and makes an arbitrary value indistinguishable from a scale
  utility. It also keeps every cost Tailwind has here while trading Tailwind's
  ecosystem and corpus representation for a niche, and adds compatibility risk
  against a `src/components/ui/` generated by the shadcn CLI. Two of the three
  advantages usually claimed for it (no JS config, build speed) describe
  Tailwind v3; this project is on v4, which has no `tailwind.config.js` at all.

**What this decision does not rest on**, recorded because both arguments were
made and both were wrong: that the mockups in the design repo are written in
plain CSS, and that Tailwind's naming collides with the type scale. The first
is a consequence of the stack never having been decided, not evidence for a
stack; the mockups already require translation into components and tokens, so
the extra step is a one-time learning curve, not a per-line tax. The second is
a solvable naming problem, and solving it (point 2 above) leaves the scale
better named than it was. Neither may be cited to reopen this.

**Bundle size did not enter the decision** in either direction: the CSS ships
at 4.7 KB gzipped against a 50 KB budget.

### Tags are a second taxonomy, orthogonal to categories

_2026-08-16_

A category answers *what kind of operation this was* — groceries, fuel, rent.
It is single-valued and mandatory. A tag answers *what context it belonged to*
— a trip, a renovation, a side project. It is multi-valued and optional, and it
is created freely by the user rather than picked from a list the app ships.

The two never merge. A trip has groceries and fuel in it; collapsing context
into the type hierarchy is how a category list grows to sixty entries and stops
classifying anything. Keeping them separate is what makes "everything I spent
on this trip, broken down by kind" a question the app can answer at all.

A tag is an entity, not a bare string on the entry: a string cannot carry the
colour the design may add later, and cannot be renamed without rewriting every
record that mentions it. Its id is its own normalised slug rather than a
surrogate `Uuid` — the slug is unique, deterministic and immutable, which is
the definition of a key, and it keeps the JSON export readable, which matters
in an app whose backup is a first-class feature.

Tags apply to income, expenses, installment plans and recurrence templates.
Not to savings entries — a goal already models "money set aside for something".

The rules are specified in [`specs/tags.md`](./specs/tags.md).

### Every entry has a name and an optional description

_2026-08-16_

The free-text label of a thing had four different names: `name` on
`CreditCard`, `Installment` and `Goal`; `description` on `Income`, `Expense`
and `RecurrenceTemplate`; `customLabel` on `Category`; and `source` plus `note`
on `SavingsEntry`. [`glossary.md`](./glossary.md) opens by requiring one name
per concept, and this was four.

Every entry now carries a required `name` — what the thing is, "new running
shoes" — and an optional `description` for anything worth remembering later,
"for the Japan trip, bought at the mall". `SavingsEntry.source` becomes `name`
and `note` becomes `description`; the origin of the money is a name like any
other, and a third free-text field is a question the user has to answer on
every single entry.

Decided now because it is free now: apart from categories and cards, no entity
has any stored data yet. After the ledger ships this is a migration plus a form
change with users on the other side of it.

`description` is not shown on the monthly row — `ListRow` is `title` plus a
`meta` line that is already *date · category*, and it is approved design. It
surfaces in the entry's info panel and in search results, and it is searchable.
A field that is never read back would not be worth its cost at entry time.

### An entry's date carries a day, and income has one

_2026-08-16 · closes "Whether an expense date carries a day" (raised 2026-07-30)_

`Expense.date` keeps day precision. `Income` gains the same field, required.

Income having only a month was the real defect: any screen that lists income
and expenses together in time order — search, a tag's history — has nothing to
sort half its rows by, and the asymmetry buys nothing.

No time of day. Time means time zones, in a local-first app that will sync
across devices, and nobody reconciles household finance by the hour. The hour
the user actually wants is "when did I enter this", which is `createdAt`.

Every entry carries `createdAt` and `updatedAt`. These are the one kind of
field that cannot be backfilled honestly: added later, every existing record
gets an invented timestamp and the info panel lies about it forever. Authorship
is deliberately *not* added — it is backfillable (in single-user storage every
record is the one user's), so it waits for the feature that needs it rather
than sitting null in the model.

### The future is bounded by a stored horizon, not materialised

_2026-08-16_

A recurrence is one rule with occurrences derived per month, never rows written
ahead (`P-04`), and it can be open-ended (`P-07`). Both are settled. What was
missing is where derivation stops: without a bound, "the total for this tag" is
an unbounded sum, because a rule expands into any month it is asked for.

A single stored `Month` — the horizon — is how far the app looks. Months beyond
it are not navigable and are never derived. The user moves it forward
deliberately, it advances on its own at the turn of the year, and creating an
installment plan that ends past it pushes it out to cover the plan.

An installment plan is the exception, and because it is finite rather than
because it is long: its schedule is fully determined at creation
(`startMonth + totalInstallments`, capped at 48). It is summed in full even
beyond the horizon, which is what makes "what did this trip cost" correct when
the trip was paid in twelve instalments. An open recurrence has no such end and
is never expanded past the horizon.

Realised and forecast are shown as separate figures, never added into one
number.

### Analytics functions take a set of entries, never a store and a period

_2026-08-16_

Every aggregation in `domain/analytics.ts` receives an already-filtered list of
entries. Filtering is the caller's job: the dashboard filters by window, a tag
view filters by tag, a category or card view will filter by its own facet.

The dashboard is windowed by period and a tag spans arbitrary, non-contiguous
months. If these functions are written to the dashboard's shape — store plus
period — no other view can reuse them and the arithmetic gets written twice,
which is the exact duplication EPIC-010 exists to prevent.

This also settles the shape of the analysis screen. It is not "the tag screen":
it is the analysis view of a facet — header totals, distribution by category,
change over time, the list of entries. Tags are its first instance; categories
and cards become instances when they gain the same treatment. One screen gets
built now, with no generic abstraction over facets — the generalisation belongs
to the second instance, where what actually varies is visible.

### A row's trailing actions are handlers, never a slot

_2026-08-16_

`ListRow` takes `onEdit` and `onDelete`. It does not take an `actions` slot, an
`actions` array, or children on the trailing edge.

The approved Visão Mensal anchor fixes the whole presentation — the order
edit → delete, the danger tone on delete, the confirmation, the reveal on
hover, the swipe on touch, the `…` fallback where neither exists, and an
`aria-label` built from the row title. A slot hands all of that to the caller,
and the caller is a different screen every time. Delete was already coral on
four cards once and had to be corrected repo-wide; a slot is how that comes
back one screen at a time.

Closing the set at two is deliberate. A third action is a design question — an
array of `RowAction` is the upgrade path when one actually exists, and it keeps
the row as the owner of the behaviour.

Recorded with it: `ListRowProps` was behind the anchor by three things, not
one. `recurring` (↻) and `installment` (`3/12`) were in the approved artefact
and missing from the contract. Both are neutral by the coral rule — they repeat
across many rows, so neither can be the screen's single accent — and both now
sit on the title line, which truncates around them. The ↻ is 12px in the
anchor, below the icon scale, so it gained a token (`--icon-2xs`) rather than
staying an arbitrary value.

### A tag is not marked on the monthly row

_2026-08-16_

Tags are read in the entry's info panel. The row shows no tag glyph.

The specification originally put one there, reasoning from the `↻` precedent —
and put it in the `meta` line while claiming to follow a marker that lives on
the *title* line, so the placement was never coherently specified either way.

Both spots lose, but the placement is the smaller half. The precedent argues
against the marker at either one: `↻` and `3/12` mark what an entry *is*, and
the marker is the whole fact. A tag is a membership — one glyph cannot say
which tag or how many, so wherever it sits it raises a question instead of
answering one.

The cost is accepted and named: an entry's tags are invisible until the panel
is opened, and a month cannot be scanned for tagged entries. That scan is the
analysis view's job, which does it better than a glyph would. Reversible — the
marker is one prop if use shows the gap hurts.

This makes the info panel load-bearing, and raises the question of what opens
it. That is now an open design blocker on `docs/specs/tags.md`, not an
implementer's judgement call.

### The info panel is a Modal, opened by a third trailing action

_2026-08-16_

An entry's info panel is a centered `Modal` on desktop and `Sheet side="bottom"`
below 960px, opened by an `info` action that leads the row's trailing set:
`info` → `square-pen` → `trash-2`.

Neither half is new. `Sheet.prompt.md` already documents that pairing for the
"Novo lançamento" flow, and the card-detail overlay is already a `Modal`; the
Cartões card head already carries that exact action triple, which is where the
system answered "how does a user open an entity's detail view". Both answers
existed and had simply never been pointed at this screen. Introducing a
`Popover` to host the panel, or a row-body tap to open it, would each give one
product a second idiom for a job it had already settled.

The row-body tap also fails on its own terms: the trailing buttons are in the
DOM on desktop, so a row that is itself a button nests interactive elements —
invalid, and it leaves a screen reader unable to announce any of the three.

On touch the three actions ride the existing swipe at 44px each — the system's
touch-target floor, not the 56px the foundation used for two. Three generous
targets eat the line the user needs in order to know which row they are acting
on, and 44px is a number this system already documents rather than a new one.

The resulting 132px is exactly what the Cartões grid shows permanently under
`@media (hover:none)`, which makes the difference precise: revealed on demand,
the money axis holds until the user asks; permanent, it is displaced always,
and not displacing it is the rule row actions exist under. A card has no axis
on that edge; a row does.

**This exercises the upgrade path named on 2026-08-16 and declines it.** The
third action arrived, and the contract stays three named props rather than
becoming `RowAction[]`. The set is still closed and still fixed in order; an
array's only new capability is letting a caller reorder or substitute, which is
precisely what closing it prevented.

### `ListRow` has a `dense` variant; density is vertical only

_2026-08-16_

The design system described the same `ListRow` twice, and nothing said which
one had authority. The approved Visão Mensal anchor drew it at `8px 9px`
padding, `10px` gap and a `--text-xs` meta line; the component showcase drew it
at `--space-3` padding, `--space-3` gap and a `--text-base` meta line. Neither
artefact cited the other, so "follow the anchor" and "follow the showcase" were
both defensible readings of the same contract.

`dense` names the difference instead of picking a winner. The Visão Mensal is
denser than the showcase on purpose — it stacks a whole grouped month, where
the showcase stacks three rows inside a card — so the divergence was a real
distinction that had never been given a name. Migrating either one onto the
other loses something true: the anchor is the proof of the whole system and
would lose its density, and the showcase would have to import five off-grid
pixel values into the component contract.

**The two differ in rhythm and inset, never in proportion.** `dense` drops the
block padding to `--space-2`, the meta line to `--text-xs`, and insets the row
on all sides so its rounded hover fill has room to sit; the default keeps
`--space-3` vertically, sits flush to its container, and is separated by a rule
instead of by a fill. The icon tile, the gap and the title size are identical
in both, which is the constraint that keeps this one component rather than two:
a row has to read as the same row in either treatment. Within one list every
row shares the text and money axes; across two lists those axes belong to the
container, not to this prop. A variant that changed the tile or the gap would
be a second component, not a density.

The five off-grid values are gone with it — `9px`, `10px`, `5px` and `6px`
snap to `--space-2` / `--space-3` / `--space-1`, and the `1px` gap between the
title and meta lines is deleted rather than tokenised, because two lines with
their own line-heights do not need one. The largest change any row sees is
two pixels.

One consequence worth stating: the anchor artefact already used the word
`dense` for an unshipped exploration toggle in its own control panel, tighter
than either variant. That knob is now `compact`, matching the Portuguese label
it already showed, so the vocabulary means one thing.

### The tag input keeps its chips outside the field, and creates on an exact miss

_2026-08-16_

`TagInput` is the one place a tag is attached to an entry or brought into
existence. Almost none of it is new: the suggestion menu is the `Select` menu
unchanged, filtering a set as you type is the category dialog's icon picker,
rejection is `Input`'s own `invalid` and `hint`, and a chip is `Badge` with a
new `onRemove`. Three things are decided here, and only those three. Two were
genuinely missing; the third replaces a rule that was already written and was
wrong, which is said where it is replaced rather than left to be noticed.

**The attached tags render below the field, not inside it.** A token field
changes height as the user types, which no other field in this product does,
and it would fork `Input` — a single `<input>` by contract. Below the field the
chips wrap freely, the field stays one calm line, and each remove target is a
real button instead of a glyph wedged into a text field, which is also the only
version that works on touch. Backspace on an empty query still removes the last
chip: that accelerator never depended on where the chips were drawn.

**The create row appears on an exact-slug miss, not on "no results".**
Filtering is a substring match; creating is an exact miss. Typing `viagem`
while only `viagem-japao` exists shows that match *and* offers to create
`viagem`. Tying the row to "nothing matched" would make every tag that is a
prefix of another one uncreatable, which is a dead end the user cannot even see
the shape of. This **reverses** the rule the spec carried — "create new appears
only when no slug matches" — rather than filling a gap. What that rule was
protecting survives: the row still cannot produce a duplicate, because it hides
precisely when the slug is taken. What it got wrong was the trigger.
The row is always last: above a match it would be the highlighted default, and
attaching an existing tag is the common act.

**The live slug preview lives in the create row's trailing slot** — the place
the `Select` menu already reserves for a trailing fact. It is on screen exactly
while a new tag is being made, which is the only moment normalisation can
surprise anyone, and when the text resolves to a tag that exists the matched
row says the same thing by showing that tag. A permanent hint line under the
field would restate the menu and shift the layout on every keystroke.

Only Enter and a click commit. Space never does: `viagem japao` normalises to a
single slug on purpose, so a committing space would make the two-word tag
unreachable from the keyboard.

`Badge.onRemove` is where the chip lives rather than a new component, on the
same rule `ListRow` follows: the caller supplies the handler, the component
owns the affordance. That is what keeps one remove control across every screen.
Its hit area reaches the 44px touch floor through an overlay rather than by
sizing the chip — six tags at 44px tall would shout on a form meant to stay
calm. Removing is not deleting, so the control is neutral and confirms nothing;
deleting the tag itself is a different act on a different screen, in danger
tone and behind a confirmation.

### Catalogue is a grouping, and it needed no new screen

_2026-08-16_

`Categories`, `Cards` and `Tags` sit behind one **Catalogue** grouping. It has
no route, nothing navigates to it, and the active destination is always one of
the three leaves.

The forcing function was the tab bar: five items is the documented ceiling in
both major mobile guidelines, and tags is the sixth destination. Grouping beats
squeezing because the three really are one kind of thing — reference data the
user maintains, and all three are expected to gain the analysis treatment tags
get — so the grouping will not have to be reopened when they do.

**What made it closeable is that neither half was new.** `NavRail` has drawn an
overline section label since it was written; it simply had one section, so a
group is a second one rather than a new component. `TabBar` has always carried
the rule "4–5 items max, overflow the rest into one destination"; this uses it
instead of reinventing it. The obvious alternative — a Catalogue hub screen
listing three sub-destinations — would have been an invented screen and a row
type the system does not have, and it would have had to stay blocked.

**The rail shows the three inline; the tab bar puts them one tap away.** A
vertical rail has no ceiling, so hiding the children behind a click there would
buy a navigation step to solve a problem desktop does not have. The bar opens a
`Sheet side="bottom"` listing the same nav items the rail draws — one
component, two hosts, so the sheet invents no row either. Both navs therefore
present one tree, and this is the only place they are allowed to differ.
Collapsed at 64px a group label becomes a `--border` rule: the grouping
survives, its name does not.

The name matters. "Catalogue" says what is inside; a generic "Mais" says only
that something did not fit, which is what turns an overflow bucket into a junk
drawer.

**One consequence, decided with it: tags' glyph is `Hash`, not `Tag`.**
Categorias is `Tags` and tags was `Tag` — an assignment that only ever had to
avoid a collision. Grouping put the two one item apart inside the same section,
where the silhouettes are the same shape at `--icon-md`, and the collapsed rail
keeps no label to separate them. `Hash` is the hashtag convention this
feature's normalisation is already argued from, so it says the right thing
rather than merely differing from its neighbour.

### A category belongs to one of income, expense or savings

_2026-08-16_

`Category.type: 'income' | 'expense' | 'savings'`. Every category answers to
exactly one of the three columns the monthly view draws.

The anchor (`ui-kit/visao-mensal.card.html`) groups each of its three columns by
a category of that bucket, and `CategorySelect` groups on the same axis. Without
the field a category list is one flat pool, and the income form offers
"Moradia".

No `subtype`. The design's `subtipo` on expenses — fixed, variable, cartão — is
derived, not stored: a rule's occurrence is fixed, a single entry variable, and
an expense on a card or an installment's occurrence is cartão. Storing it would
give the same fact two homes. The Despesas column groups on that axis, not on
category ("Despesas group as Fixas, Variáveis and Cartão / Parcelas").

The consequence is a seeding change. Every current default in
`src/domain/categories.ts` (`housing`…`courses`) is an expense, so a typed list
opens empty for income and for savings. The defaults grow from 11 to 18 — four
income and three savings categories, ids in English per the glossary.

### Every entry carries a category, savings included

_2026-08-16_

`Income.categoryId` and `SavingsEntry.categoryId` become required, joining
`Expense.categoryId`.

Income without a category cannot be grouped, and the anchor groups it. The
savings field was challenged as speculative — it is not: the Guardou column
groups into `Reserva` and `Investimentos`, which are `tipo: 'guardar'`
categories in the design's dataset, not goals. `Investimentos` appears in no
goal list.

`SavingsEntry.goalId` stays optional and answers a different question. The
category is what money was set aside *as*; the goal is what it was set aside
*for*, and most saving has no goal attached.

### There is one system category per bucket

_2026-08-16 · supersedes invariant 4's "exactly one"_

`other-income`, `other-expense` and `other-savings` replace the single `other`.
Invariant 4 becomes exactly one `isSystem` category *per type*.

Deleting a category reassigns its entries to the system category, and with one
global `other` that target is expense-typed: deleting an income category files
every income under an expense category. Invariant 3 cannot catch it, because
the id resolves. Three targets let the reassignment pick by the deleted
category's own bucket.

Two things follow, and neither is optional. `reassignCategory` in `ledger-store`
today rewrites expenses and recurrences and nothing else — incomes and savings
entries both need it the moment they carry a category, or deleting a category
leaves them pointing at an id that no longer resolves. And the v1→v2 migration
has to map the existing `other` onto `other-expense` and seed the other two, or
every install that already has data fails invariant 4 on load.

### A card expense needs no installment plan

_2026-08-16_

`Expense.cardId?: CardId`.

The anchor draws "Fatura — outros · Nubank": an expense on a card that is not
part of an installment plan. Without the field that row is unrepresentable, and
the only way to draw it is to invent a one-month plan — which would then show up
in every installment total.

It is a reference, so it gets the invariant a reference gets: `cardId`, when
present, resolves to an existing card. `Installment.cardId` already has exactly
that check (invariant 6), and an optional field is where a dangling id survives
an import unnoticed.

And a reference needs a cascade on delete. Deleting a card today reassigns
instalments through `planning-store` and nothing else, because instalments were
the only thing pointing at a card. Expenses and recurrence templates now do too,
so the ledger gets its own `reassignCard` — the same shape category deletion
already has, and the same defect if it is skipped.

### The horizon is ledger state, not a setting

_2026-08-16 · refines "The future is bounded by a stored horizon"_

The stored horizon lives in `ledger-store` and travels in the snapshot. **It is
in no store today** — Phase 3 is where the field first appears, so this decides
where it is born, not where it moves from.

`settings-store` persists to localStorage and is absent from `buildSnapshot`,
which reads ledger, catalog and planning. The horizon bounds recurrence
derivation, so a horizon outside the backup means a restore silently changes
what every open rule expands into — the same data yielding a different set of
rows. It is domain state that happens to be user-adjustable, not a preference.

It gains an invariant, and the `beforeLoad` on `/months/$month` keeps refusing
to navigate past it.

### Entry forms stay on `useState`; no zod, no react-hook-form

_2026-08-16 · corrects a stale line in EPIC-005_

EPIC-005 asks for a zod schema colocated with the form plus
`@hookform/resolvers`. Neither dependency is in the repo, and neither is added.

Two form dialogs already shipped on `useState` and typed domain errors, and they
are the shape a third form matches. Three dependencies for a six-field form also
spend a budget that is measured: `check:bundle` caps JS at 200 KB gzipped, and
`DatePicker`, `Sheet` and `ListRow` are all still unbuilt.

Validation belongs in `src/domain/` either way. A schema next to a form puts the
rule where only that form can enforce it, and the second caller — the importer,
a future sync — gets none of it. Zod's real home is the persistence boundary,
where untrusted JSON enters, and that is its own card.

### Phase 3 saves a confirmed savings entry from the third segment

_2026-08-16_

The entry form's type control has three segments — Entrada, Despesa, Guardou —
and Phase 3 renders all three. Guardou saves a `SavingsEntry` with
`confirmed: true` and no `goalId`.

Rendering two of three segments of an approved control would be an invented
variant, so the segment stays. Saving the entry is then the smaller commitment:
`goalId` is already optional, and `confirmed: false` — the forecast — belongs
with goals, where the UI that tells the two apart is designed. A default is
being chosen here rather than derived, which is why it is written down.

### Phase 3 ships recurrence as domain only

_2026-08-16_

`domain/recurrence.ts` lands complete and tested. The recurrence UI does not,
because it is not designed.

The "Novo lançamento" form is drawn in full, and it has no repeat control, no
scope choice on edit ("this month" / "this and future"), no single ↔ recurring
conversion and no exception UI. The ↻ on a row is an indicator, and that exists.
Building the four missing controls means inventing four components inside the
one form the design specifies completely.

The cost is stated rather than absorbed quietly: six of EPIC-005's thirteen
tasks are recurrence, and its exit criterion — an unskipped e2e for replication
— needs a creation UI. **EPIC-005 does not close this round.** The domain lands,
single-entry CRUD lands, and the four controls wait on a design card.

One boundary this settles, because the domain has to enforce it without the UI:
`exceptions` is pointwise — it applies to one month and does not touch the next.
`splitAt` is the long-term mutation — close the rule at M−1, open a new one at
M. No state is representable both ways, as long as an `exceptions` key outside
`[startMonth, endMonth]` is rejected.

### A category changes type only while nothing uses it

_2026-10-14_

`categorias.card.html` draws the type control (Balde) live in the edit dialog
as well as the create one, but no artefact says what retyping a category in use
does. Every entry, recurrence template and exception override pointing at it
would be left on a category of the wrong type — invariant 3.

So the control stays live, as drawn, and saving refuses with an inline error
when the ledger still references the category. Unused, the type is a free
choice. A system category never changes type, whatever its usage, or its type
is left without one (invariant 4).

Rejected: fixing the type at creation, which needs a disabled or hidden state
the design does not draw; and retyping with the references moved to the old
type's system category, which silently undoes the user's own filing.

### `Category.customLabel` keeps its name

_2026-10-14 · settles what "Every entry has a name" left open_

That entry counts `customLabel` among the four names for a thing's label, but
its remedy covers entries only. `customLabel` is not the same concept: it is an
optional override of a translated label — absent means the label comes from
the message catalogue — and a category is not an entry. Renaming it `name`
would give `name` two meanings, required on every entry and optional here.

### The horizon in effect is never earlier than this December

_2026-10-14 · refines "The horizon is ledger state, not a setting"_

A fresh install stores December of the current year, and nothing advances it.
Read literally, every January `/months/<this month>` would redirect to last
December. So what the app honours is `effectiveHorizon`: the stored horizon,
floored at December of the current year. It is derived on read and never
written back, so the stored value and the snapshot stay exactly what the user
set. It also needs no new number of its own.

Going past this December stays a deliberate user action. The design puts that
action in Perfil as "Ano em foco" (`ui-kit/perfil.card.html`), and leaves the
year out of the month selector on purpose (`readme.md`, AppHeader). Whether that
screen counts as approved is card #146, so the control is not built until #146
is settled.

### Nagi reads the month at the level of the card bill

_2026-12-15_

Nagi is for households that pay their credit cards as one bill a month. The
question it answers is how much of the income those bills and the other
outflows take, and what is left to put toward goals — not what each purchase on
a bill was. The bank's statement already answers that, and a second copy of it
would cost the household the entry work this product exists to remove.

The test for any feature is whether it still works when the user enters a few
lines a month. One that needs an entry per purchase to be useful is out of
scope.

Itemising stays possible and is never required. A household that wants to see
where the money goes enters purchases by category, or tracks the ones paid by
debit; a household that does not enters one line per card. Both read the month
correctly.

### A card's bill is entered as one total

_2026-12-15 · refines "A card expense needs no installment plan" (2026-08-16)_

For each card and month the user enters the bill's total. The instalments due
that month are shown as part of it, and what remains is derived: it is not an
amount the user computes, and it is not stored. `Expense.cardId` stays, for a
purchase entered on its own; what changes is the "Fatura — outros" row, which
becomes that derived remainder instead of an entered expense.

Entering the total and also projecting the instalments would count the same
money twice, and asking the user to type only the remainder means subtracting
by hand and going stale when a plan is edited. One figure seen at two levels
avoids both.

If the instalments due exceed the typed total, the screen says the total looks
too low instead of showing a negative remainder.

### Health is read through indicators; a score comes later

_2026-12-15_

The month view and the dashboard show a few indicators, each a plain question
with a plain answer: how much of the income was saved; whether the month closed
positive; how much of the income fixed costs and instalments already commit,
coming months included; how much of it the card bills take; how this month
compares with recent ones; and how far the household is toward its goals.

Goals are on the list because they are the only indicator of intent. They show
that a household is planning past the month, and how much of that plan it is
meeting.

A month in which a card has no bill total reads as incomplete, not as a good
one: the missing figure is the one that would change the reading. Entering zero
says the card had no bill.

A single score and written suggestions are a later layer. They need real months
to show where "tight" begins, and they would be plain rules computed on the
device — no model, and no recommendation of a financial product.

### An entry that carries a card is part of that card's bill

_2026-12-15 · settles the open question on itemised card purchases_

An entry with a card is part of that card's bill for the month. It breaks the
typed total down and is never added to it: the month counts the bill once, and
the remainder is the total minus the instalments due and the entries on the
card.

An entry with no card — debit, cash, a transfer — is an outflow of its own and
always counts. There is no per-entry switch to forget. A household that wants to
show why a bill was high enters the purchase on the card, and the bill is where
it appears.

An entry belongs to the month of the bill it is on, not the month of the
purchase.

One rule covers the shapes a card takes. A card of instalments only is offered
its total pre-filled with what is already known, and confirming it is the whole
entry. A card of occasional costs only has a total and a remainder that is all
of it. A mixed one carries the large purchase on the card: a bill of 10,000
with a 6,000 course and 1,200 of instalments reads 1,200 · 6,000 · 2,800 other,
and counts 10,000.

Instalments and entries together above the total raise the same "total looks
too low" warning. With no total typed, the bill is what is known and the month
reads as incomplete.

### A card's bill is typed from the monthly view

_2026-12-23 · builds "A card's bill is entered as one total" (#208) · to confirm with the maintainer_

- **A fact of its own.** `CardBill` is a total per card and month, in the ledger
  (`cardBills`, store v4, backup v5). A backup of an older version imports with
  none.
- **Only the remainder is added.** `withBillRemainders` (`domain/card-bills.ts`)
  puts one "Fatura — outros" row per typed bill after the month's expenses,
  worth the total minus every instalment, entry and rule on that card. Each
  screen sums rows, so the month, the summary, the Painel and the breakdown all
  count the bill once.
- **Existing card expenses stay as they were.** Nothing tells a whole bill
  entered as one expense from a purchase, so none is converted and no month
  changes. Someone who typed bills that way, and now types the total too, sees
  that expense as part of it.
- **A total that is too low** leaves the remainder at zero, so the month counts
  what is known. The form says so while typing, and saves it all the same; the
  row and its info panel repeat it.
- **Where it is typed (not drawn).** A "Fatura do cartão" button under the
  Despesas groups, and beside "Novo lançamento" in an empty month, while a card
  has no total that month. It opens a `ModalSheet` with the card and the total,
  pre-filled with what is known. The row is the anchor's; its edit reopens the
  form, and its delete takes the total away with an undo in the toast.
- **In the breakdown and the donut** the remainders are one line, "Fatura —
  outros": nobody said what they were spent on.
- **Deleting a card** merges its bills into the receiving card's, each at what
  it counted for, so no month's total changes. The deletion dialog says so.
- **Not built:** a month with no bill total reading as incomplete, which belongs
  to the health indicators; and the total on the card's detail, which still
  shows the month's instalments.

### A recurring entry is made and changed from the entry form

_2026-12-16 · settles the four controls "Phase 3 ships recurrence as domain
only" left undesigned (#147)_

The controls are drawn in the design review for #147
(<https://claude.ai/artifact/YJaKf4wk6YF6r8WcxSztPt>) and approved as follows.

**Repeat.** The entry form gains a "Repete" field in its body, right after
Descrição: a `SegmentedControl` of two segments, Uma vez · Todo mês, defaulting
to Uma vez. With Todo mês selected, a "Termina" `Select` appears below it —
"Não termina" by default, or a month — and a hint line reads "Todo dia N, a
partir de <mês>", from the entry's date. The field is hidden in the Guardou
segment. While the entry repeats, instalments leave "Adicionar detalhes": a
rule and an installment plan are two different schedules, and one entry
carrying both would be neither.

**Scope.** Editing or deleting month M of a rule asks which months the change
covers, in a `ConfirmDialog` whose ✕ cancels and whose two buttons are:

- "Só <mês>" — a pointwise exception for M: an `override` on edit, a `skip` on
  delete.
- "<mês> em diante" — `splitAt(M)` on edit, `closeAt(M−1)` on delete. When M is
  the rule's `startMonth` there is nothing before it to keep, so this is the
  whole rule: edit changes it, and delete removes it under a button that reads
  "Excluir todos".

No question is asked when only the end month changes — that is a property of
the rule, not of a month — and an edit made at M == `startMonth` changes the
whole rule without asking.

**Exceptions.** A skipped month disappears from that month's list, and the skip
shows a `Toast` with Desfazer. The rule's info panel lists the months that
differ from it under "Meses diferentes", each with "Restaurar", which removes
that month's exception.

**Conversion** follows the next entry.

### A single entry and a rule convert into each other at the month being edited

_2026-12-16 · part of #147_

Single → recurring: a rule starts in the entry's month, with the end the
form's "Termina" gives it — none by default — and the
entry is replaced by that month's occurrence. Nothing is counted twice, because
the single entry no longer exists.

Recurring → single, at month M: the rule is closed at M−1 (`closeAt`), and M
becomes a single entry holding the template in effect in M — the rule's
template with M's override applied, if it has one. When M is the rule's
`startMonth` there is no earlier month to keep, and the rule is deleted.

### A recurrence template carries its day of the month

_2026-12-16 · settles the open question on the day an occurrence gets_

`RecurrenceTemplate` gains `day`, an integer from 1 to 31. An occurrence's
`date` is that day in its month, clamped to the month's last day — a rule on
the 31st lands on 30 April and 28 or 29 February — and the clamp is applied on
derivation, never stored. Without it, the day an occurrence gets would be a
guess, while `Entry.date` is required.

Schema: `day` is a new required field, so the ledger store needs a migration.
No shipped screen creates a rule, so a stored rule without a day can only have
come from an import; the migration gives it day 1.

### Recurring savings are out of v1

_2026-12-16_

The repeat field is hidden in the Guardou segment, and no rule produces a
`SavingsEntry`. `Recurrence.kind` stays `'income' | 'expense'`. A regular
contribution belongs with goals, where the forecast it would produce is
designed; it is not added under a control drawn for income and expenses.

### An expense is fixed when a rule produced it

_2026-12-16 · supersedes the stored `Expense.kind`_

Whether an expense is fixed or variable is derived: it is fixed when it is an
occurrence of a rule — a month row whose source is the rule (`MonthRow`,
amended by "A rule's rows are derived, never stored") — and variable
otherwise.
The form never asks. A stored field the user sets separately from the repeat
control can disagree with it, and an expense that repeats every month while
marked variable is a contradiction the screen would have to choose between.

Schema: `Expense.kind` is removed from the entity, and a ledger-store migration
drops it from stored expenses. Nothing that reads it is lost — the fixed share
of the month is computed from the rows a rule produced.

### A rule's rows are derived, never stored

_2026-12-18 · #150, #160_

A month's income or expense list is its stored entries plus the occurrences
`expandMonth` derives from the rules of that kind (`monthRows` in
`domain/ledger.ts`). No occurrence is ever written to the store: editing one
month is an exception on the rule, and turning a month into a stored entry is
the conversion to single, which closes the rule before it. So nothing the app
writes carries a `recurrenceId`.

What makes the sum count each row once is an invariant, not the read.
Invariant 15: a stored entry's `recurrenceId`, when present, resolves to an
existing rule of the entry's own kind, and that rule does not produce a row in
the entry's month (outside its range, or skipped). The field can only arrive
from an import; there it is checked like any other reference, and a payload
that would show a month twice is refused rather than silently deduplicated.

The store checks it on every write it makes, so no action — deleting a rule,
moving its end, restoring a skipped month — can leave an imported link
dangling or doubled: the change is refused with `RecurrenceLinkError` and
nothing is written. Editing a rule "from M on" also drops M's own exception,
so the month the user edited shows the edit.

Rejected: storing occurrences ahead, which is N rows for one fact and the
predecessor's drift between the rule and its copies; and deduplicating on read,
which hides a stored row behind its rule and leaves two representations of the
same month.

### An installment plan is edited as a whole

_2026-12-16 · settles the open question raised 2026-07-30_

A plan can be edited, and an edit applies to the whole plan: total, number of
instalments and start month recompute every month it touches. When that
includes months already past, the form says so before saving — those months
change too. Name, card and category change with no warning (a plan carries no
category today; if it gains one, the same applies).

Supporting no edit would leave deleting and recreating a twelve-month plan as
the way to fix a typo. Splitting a plan into "before" and "after", as a rule is
split, would make one purchase two plans.

### The goal status that detects a reached target is `reached`

_2026-12-16 · settles the open question raised 2026-07-30_

The status formerly named `ahead` is `reached`: the target amount is already
saved while the goal is still active. That is what it detects, and the name now
says so. A comparison against the deadline — being ahead of schedule — is not a
status in v1.

### Charts are drawn by hand in SVG

_2026-12-16 · settles the open question raised 2026-07-30_

The four charts are hand-drawn SVG, with no charting library. The design
already fixes their shapes, track, gaps and series order, so a library's
defaults would all be overridden, and it would cost a dependency against the
bundle budget and the accessibility rules that come with the design.
Aggregation stays a pure function in `src/domain/`.

### The settings screen is `perfil.card.html`, without account or sync

_2026-12-16 · settles #146_

`ui-kit/perfil.card.html` is the approved settings screen, minus the parts
about an account and sync: v1 is local-only and has neither. Everything else
it draws — "Ano em foco" included — is built as drawn.

### The horizon also moves forward from settings

_2026-12-16 · refines "The horizon in effect is never earlier than this
December"_

Besides the turn of the year, the user moves the horizon forward with an action
in settings, the "Ano em foco" control of `perfil.card.html`. Its control is now
unblocked, since #146 is settled.

### Tags wait until after 1.0

_2026-12-16 · scopes "Tags are a second taxonomy" (2026-08-16); that decision
stands_

Tags are not in v1. The model and [`specs/tags.md`](./specs/tags.md) stand and
are built after 1.0; no tag control reaches a v1 screen.

### PWA and export come right after the ledger

_2026-12-16_

The order agreed is ledger, then installable PWA and the export button, then
installments with the card-bill total, goals, the monthly view with
indicators, the dashboard and the rest of settings. A local-only app is only as
safe as its backup, so the way out of the device ships as soon as there is
something in it worth keeping.

### Glass only on layers that float

_2026-12-16_

A frosted, translucent surface is used only where a layer floats over content
that scrolls beneath it: the TabBar, Dialog and AlertDialog, sticky bars, Sheet
and Toast. The TabBar is the first to use it. Cards, lists and money values stay solid, the scrim is
never blurred, and every glass surface comes from the three `glass-*` utilities
in `src/styles/globals.css`.

**Why:** the frost is only legible where something moves behind it, and only
honest where nothing behind it carries meaning. Text sits on a surface at least
72% opaque so contrast that passes AA solid still passes frosted. A full-screen
blur behind a modal is the expensive kind and adds nothing the dim does not.
The utilities fall back to opaque for reduced transparency, forced colours and
browsers without `backdrop-filter`, so the rule cannot be half-applied by a
component writing its own.

### An entry's description is the form's "Nota"

_2026-12-18 · settles where "Every entry has a name and an optional description" lands in the entry form_

The entry form's "Descrição" field writes the entry's required `name`. The
optional `description` is the "nota" item inside "Adicionar detalhes · cartão,
parcelas, nota", labelled "Nota" in pt-BR and "Note" in en.

**Why:** the design draws one free-text field in the form's body and one
behind the disclosure; the body's is the label every entry must have, so the
disclosure's is the optional one. "Notes are out of 1.0" is about a separate
notes *feature* with its own place on the screen, not about this field: the
word is shared, the concept is not, and the identifier stays `description`
per the glossary.

### The entry form's smaller rules

_2026-12-18 · the #153 review; behaviour the artefact and the specs left unstated_

- **Edit hides the type segment.** The edit canvas draws none, and changing
  an entry's kind is a flow nobody designed.
- **Zero is a valid amount.** Only a negative is refused — a waived bill is a
  real value.
- **A new entry is dated today when today is in the month on screen**, the
  month's first day otherwise.
- **A repeating month's date stays in its month.** Moving it out would turn
  M's row into another month's.
- **"Termina" lists from the rule's first month to the horizon**, plus a
  stored end outside that run, so the field never shows an end the rule lacks.
- **The scope question words itself to the state:** the amount line only when
  the amount changed, "os meses antes" dropped at the first month, its own
  sentence when the rule ends that month — never a sentence that is false.
- **An undo toast stays 8 s** (`TOAST_DURATION_MS`), paused on hover and focus.
- **"<mês> em diante" writes only what the user changed** over the rule's own
  template: a one-month override is not copied forward, and a clamped day
  (the 28th of a day-31 rule's February) is never read back as the rule's day.
- **Below 960px Categoria and Data stack, and one full-width save closes the
  sheet**, as the artefact's sheet draws it. One Radix Dialog switches between
  modal and sheet in CSS, so crossing the breakpoint never loses what was typed.

### "Adicionar detalhes" opens in place: card, payment and note

_2026-12-19 · the maintainer approved frame 5 of the #147 design review
(<https://claude.ai/artifact/YJaKf4wk6YF6r8WcxSztPt>, Detalhes)_

The link expands a section inside the form itself — the foundation's
collapse/expand motion, no second dialog — and reads "Ocultar detalhes" while
open. Closed, it summarises what was filled in ("Nubank · 12×").

- **Despesa, once:** Cartão (`Select`, none by default). With a card, a
  "Pagamento" `SegmentedControl` (À vista · Parcelado). Parcelado shows
  "Parcelas" (`Select`, 2×–48×), relabels the amount "Valor da parcela", shows
  the hint "12 × R$ 200,00 = R$ 2.400,00. Última em <mês>." and saves an
  `Installment`, not an `Expense`.
- **Despesa that repeats:** Cartão — written to the rule's template — and
  Nota; no Pagamento (a rule and an installment plan are two schedules).
- **Entrada and Guardou:** Nota only.
- **Nota** is the entry's optional `description`, with an example placeholder.

### "Adicionar detalhes" — the smaller rules of card and note

_2026-12-19 · #161 part A; the maintainer's answers of 2026-12-19, plus copy
the artefact left undrawn_

- **"Sem cartão" is the Cartão `Select`'s first option**, and its default: it
  is how a card is taken away again.
- **Cartão is hidden when no card exists.** A select with only "Sem cartão"
  asks nothing.
- **The link reads "· cartão, nota" for Despesa** until Parcelado ships, then
  "· cartão, parcelas, nota" (shipped: see "Parcelado in the entry form");
  **"· nota" for Entrada and Guardou**, where only Nota applies.
- **Closed, the summary** is the card's name, "com nota" after it when a note
  is filled ("Nubank · com nota"), and "Com nota" alone without a card.
- **Guardou's note placeholder** is "Ex.: reserva de emergência".
- **On edit the section starts closed**, with the summary, after the
  conversion notice.
- **A card picked before switching to Entrada or Guardou is not saved**:
  income is never on a card (invariant 16) and savings are not spent.

### Despesas group as Fixas, Variáveis and Cartão / Parcelas

_2026-12-19 · the maintainer's call on #168_

The monthly view's Despesas column draws the anchor's three groups, in its
order, instead of one group per category. Entradas and Guardou still group by
category. The group is derived on read (`expenseGroupKind`), never stored.

- **Cartão / Parcelas:** any expense on a card — a single entry with a
  `cardId`, or a rule's month whose template (after that month's override)
  holds one — and every installment occurrence. The card bill wins over the
  rule: a phone bill paid on Nubank is Cartão, and the month "Só <mês>" takes
  the card away is Fixas again.
- **Fixas:** a rule's occurrence with no card.
- **Variáveis:** a single entry with no card.
- **The second line** names the category in Fixas and Variáveis, and the card
  in Cartão / Parcelas, with the credit-card icon, as the anchor draws it.
- A group with no row in the month is left out; inside a group, rows keep the
  date order.
- **Installments join Cartão / Parcelas** with Parcelado in the entry form,
  which is what first puts one in the ledger.
- **Cartão / Parcelas starts folded**, as the anchor draws it: a card bill is
  read by its total, the rows one click away. Fixas and Variáveis start open.
  The fold is per visit, not remembered.
- **Entradas keeps "date · category"** on the second line; only Despesas
  drops the date, as the anchor draws each column.

### An installment plan carries a category and a day

_2026-12-19 · follows from #168 and frame 5 of the #147 design review_

Parcelado saves an `Installment` in place of an `Expense`, and the form has
already asked for a category and a date. A plan therefore keeps both, so its
months can be grouped, charted and dated like any other expense:

- **`categoryId`**, required, an expense category (invariant 3). Deleting the
  category moves the plan to the expense system category, as it moves the
  ledger's rows. A category a plan still uses cannot change type.
- **`day`**, 1–31, the day each instalment falls on. A shorter month clamps it,
  as it clamps a rule's day (invariant 14).
- **Migration:** planning store v1 → v2 and snapshot v3 → v4 file an existing
  plan under the expense system category, on the 1st. No shipped screen ever
  created a plan, so this only reaches imports and hand-made data.

### Parcelado in the entry form, and a plan's months in the ledger

_2026-12-19 · builds frame 5 of the #147 design review; the edit warning's copy
is the maintainer's (2026-12-19). Calls marked "flag" are mine, made where the
design drew nothing — confirm or overrule._

- **Pagamento shows** for a Despesa entered once, with a card picked. "Todo
  mês" hides it, and taking the card away drops Parcelado: the entry saves as
  an `Expense` again.
- **Parcelas opens on 12×**, as the frame draws it, and offers 2× to 48×
  (invariant 7).
- **Parcelado relabels** the amount "Valor da parcela" and shows the hint
  under it once there is an amount and a date: "12 × R$ 200,00 = R$ 2.400,00.
  Última em nov 2027."
- **Saving writes an `Installment`**: Categoria, the date's day and month as
  `day` and `startMonth`, the amount as one instalment's, and Nota.
- **Closed, the summary** adds the count: "Nubank · 12×", "Nubank · 12× · com
  nota". The link reads "· cartão, parcelas, nota" for a Despesa entered once,
  and "· cartão, nota" while it repeats.
- **A plan's month is a row of its own** (`MonthRow` source `installment`),
  derived like a rule's occurrence and never stored, in Cartão / Parcelas with
  the neutral `3/12` badge. Its info panel shows Valor — one instalment — as a
  single entry's does.
- **Editing a plan's month edits the plan** ("An installment plan is edited as
  a whole"). Moving the date moves the first month by as many months, and the
  new day becomes the plan's.
- **The past-months warning** is the existing `ConfirmDialog`, primary tone,
  Cancelar / Salvar: "Mudar as 12 parcelas?" — the plan's count before the edit
  — "Isso muda também as parcelas de meses que já passaram." It shows only when
  the amount, count, first month or day changes and the plan, before or after
  the edit, starts before the current month. Name, category, card and note save
  with no warning. Its icon is the credit card of the Cartão group (flag).
- **A plan stays a plan when edited** (flag): the form shows no "Repete" and no
  Pagamento for it, and its Cartão offers no "Sem cartão". Converting a plan to
  a rule or a single expense is undrawn and not offered.
- **Deleting a plan's month deletes the plan** (flag), every month, through
  "Excluir lançamento?" with its own line: "Isso remove “Notebook” e as suas 12
  parcelas, em todos os meses. Não dá para desfazer depois." It follows from
  the edit applying to the whole plan; a one-month skip, as a rule has, is not
  designed.
- **A plan that ends past the horizon pushes it out** to its last month, on
  create and on edit, as "The horizon is ledger state, not a setting" says.

### "Adicionar detalhes" — the closed summary is the link's suffix

_2026-12-19 · the maintainer's call on #161_

Closed, the section's summary renders as the link's muted suffix
("+ Adicionar detalhes · Nubank · com nota"), not as a line of its own.

### No "Leave site?" guard on a pending write

_2026-12-19 · the maintainer's call on #167_

The ledger's IndexedDB write is not awaited before the page can unload, and
no `beforeunload` dialog guards it. #167 suspected a quick reload lost a
change; it did not reproduce (0 of 50 probes, 48/48 e2e runs without waiting
for the write), because the write's transaction opens within microtasks of the
change and a later read queues behind it. What remains is a tab closed in the
same task as the edit — not worth a native dialog on every quick close.
Reopen only with a reproduction.

### An override clears an optional field with null

_2026-12-19 · the maintainer's call on #161_

"Só <mês>" can take away a card or a note the rule's template holds — a
phone bill paid in cash in March. The override says so with `null`
(`{ cardId: null }`): that month expands with no card, and the month stays the
rule's occurrence, ↻ included. Skipping the month and storing a single entry
in its place was rejected: the row would stop being the rule's.

- **Only optional fields can be cleared** — `cardId` and `description`
  (`CLEARABLE_TEMPLATE_KEYS`). `null` on a required one (name, day, amount,
  category, tags) is refused by `setException` (`NullOverrideKeyError`) and by
  invariant 13.
- **`null`, not `undefined`:** `undefined` does not survive the JSON round
  trip, and an undefined key stays refused (`UndefinedOverrideKeyError`).
- Additive: data stored before this holds no `null`, so it needs no migration.

### The monthly view's open gaps are built from existing components

_2026-12-20 · the maintainer's call on #162–#166_

Five gaps #154 left — the month selector, "Ver todos os N →", a single
entry's info panel, an override that changes no amount, and one empty column —
were held as design cards. The maintainer closed them as code instead: each is
built from components and patterns the design system already has, with no new
screen or variant, and the behaviour chosen is recorded here.

- **One empty column (#166).** When the month has entries but one side has
  none, that column keeps its head and shows the neutral `EmptyState` under it,
  its icon the head's arrow: "No income this month" / "No expenses this
  month". Neutral, not coral — coral stays with the whole-month empty state,
  and no second "New entry" button: the header's is right there.
- **A single entry's info panel (#164).** The rule panel's field grid, filled
  with what the entry has: Amount · Date · Category · Card, then Note across
  the full width. An installment plan's month swaps Date for Installment
  ("3 of 12") and its Amount is one instalment. Card shows only on a card,
  Note only when written; timestamps stay out — nothing on screen asks for
  them yet.
- **An override that changes more than the amount (#165).** "Months that
  differ" keeps "{month} · {amount}" and, when the amount changed, "The rule
  says …". Every other field the override changes is named on one more line,
  "Differs from the rule: name and day", in the locale's own list form — the
  field, not its new value: the edit form is where the value is read.
- **"See all N →" under a dense group (#163).** The anchor's dense state caps
  a group at 224px with its own scroll and the link under it. The link shows
  only when that cap actually cuts rows off — measured, not a row count: the
  cap is a height, and a row's height follows the type scale — and it lifts
  the cap in place. With every row in view it has nothing left to do and
  goes; no new screen, sheet or filtered list.
- **The month selector (#162).** From 960px up, the anchor's "📅 July ▾"
  button beside "New entry"; below it, `responsivo.card.html`'s "‹ July ›",
  whose arrows step one month, on its own row under the title. Either opens
  the same Radix Select `CategorySelect` uses, listing the shown month's year
  from January up to the horizon — no year shown or chosen, as the AppHeader
  spec says; past years stay reachable by URL until "Year in focus" (#146).
  Choosing a month navigates, so the month stays in the URL. Below 960px
  (#172) it moves into the shell's header, between the brand and the
  profile, and "New entry" becomes a "New" FAB over the tab bar, as
  `responsivo.card.html` draws both. The FAB shows over a populated month
  only: the empty state already carries "New entry", and the design draws
  the FAB over a list. To fit 360px the profile became a round button
  instead of a text link — a user icon, not the design's initial, since a
  local install has no name to take one from; the theme toggle stays in the
  header until Settings has its Theme control (maintainer's call,
  2026-12-20).

### A goal is on track when its forecast reaches the target

_2026-12-20 · to confirm with the maintainer_

`domain/goals.ts` (#173) judges a goal the way `ui-kit/metas.card.html`
draws it, not the way the predecessor's `goal-utils.ts` did:

- **On track or behind** is whether the forecast reaches the target by the
  deadline — "No ritmo" when `previsto >= alvo` in the mockup. The forecast is
  the confirmed total plus the goal's unconfirmed savings entries dated from
  the current month up to the deadline month. The predecessor compared
  confirmed money against a straight line from `createdAt`, with a 10%
  tolerance; the design draws neither the line nor the tolerance, so they
  are dropped.
- **The deadline month is inclusive.** A goal due this month is still open
  (`behind` or `on-track`); it is `overdue` only from the month after. The
  monthly need counts months as the mockup's `mesesAte` does (July → December
  is five) with a floor of one, so a goal due this month asks for all that is
  missing, never a division by zero.
- **A target of zero reads as reached and full**, not as 0% — nothing is left
  to save. Whether a goal may be created with a zero target is the goal form's
  question (#174), not this function's — settled below: it may not.
- **A goal without a deadline is judged on its forecast from the current month
  on** — "No ritmo"
  or "Falta" in the mockup's list row, as with a deadline. The card's "Sem
  prazo — guarde no seu ritmo." line keys off the missing deadline, not off a
  status.
- **Status order:** completed → reached → overdue → on track / behind. A
  target met after the deadline reads `reached`, not `overdue`. A completed
  goal has no monthly need.
- **`overdue` has no drawing.** The mockup never shows a goal past its
  deadline. The status exists so the domain can tell it apart; how the screen
  shows it is a design question for #175, not to be approximated.
- An unconfirmed entry in a month already past no longer counts — see the
  next entry.

Recorded rather than asked because the build does not stop on it: each rule is
one line in a pure function with a test, cheap to turn if the maintainer
prefers otherwise.

### A forecast in a past month no longer counts

_2026-12-21 · confirmed by the maintainer · settles a point left open in the
entry above_

A goal's forecast adds only unconfirmed savings entries from the current month
onward (up to the deadline, when there is one). One dated in a month already
past was planned and never moved; counting it would keep a goal `on-track` on
money that never arrived. `forecastTotal`, `forecastProgress` and `goalStatus`
take the month in for this.

### What creating, editing and deleting a goal may do

_2026-12-21 · to confirm with the maintainer_

`domain/goals.ts` and `planning-store` (#174):

- **A target is more than zero cents.** A goal of nothing has nothing to
  track; this settles the zero-target question left above.
- **A deadline is the current month or later** when a goal is created, and
  when an edit changes it. An edit that leaves the deadline alone is not
  checked, so a goal already past its deadline can still be renamed or
  re-targeted without being moved. Removing the deadline is always allowed.
- **Completing stamps `completedAt`; reactivating removes it** (invariant
  10). Completing a goal that is already completed keeps the first
  timestamp. Reactivating a goal past its deadline is allowed — it reads
  `overdue`.
- **Deleting a goal unlinks its savings entries, never deletes them.** The
  money was still set aside; only `goalId` comes off. The entries keep their
  `updatedAt`, as a category reassignment does. The entries are unlinked
  before the goal goes, so no entry ever points at a missing goal
  (invariant 9).

### An overdue goal reads as a warning badge

_2026-12-21 · provisional · to confirm with the maintainer_

The design draws no goal past its deadline (see above). Until it does, the
/goals screen (#175) shows one with the existing `Badge` `warning` variant in
place of the on-track / behind line: "Was due {month}" / "Venceu em {mês}",
followed on the card by "Mark as done" and, once the goal form exists (#176),
"Change deadline". The list row shows the badge alone. The forecast band and
the "to go" amount stay, as for any open goal. Coral stays reserved for a
reached goal.

"Mark as done" can complete a goal short of its target, which the design does
not draw either: its done goal always has the money. Such a goal keeps its real
bar and percent, and in place of the coral seal ("Goal reached — target
complete.") a neutral note reads "Marked as done before reaching the target." /
"Concluída antes de atingir o objetivo."; the list row reads "Completed"
without coral. Coral stays a target actually met. Completing takes one click,
with no confirmation; since #176 its toast offers Undo ("Completing a goal can
be undone").

The English reads "Was due" rather than "Overdue since" because the month it
names is the deadline, not the first month late. All of it lives in
`GoalOverdueNotice`, so a drawing from the design replaces one component.

### The /goals screen's smaller rules

_2026-12-21 · to confirm with the maintainer_

`GoalsScreen` and `domain/goal-list.ts` (#175), where `metas.card.html` left a
choice open:

- **History is not drawn yet.** It opens the detail a later card builds
  (#177); a button that does nothing would look final. "New goal" and Edit
  open the goal form since #176, "Save" the contribution since #178.
- **With no goals, the summary and the filter are hidden** and the empty state
  stands alone — a summary of nothing and a filter over nothing say nothing.
- **Percentages round down**, clamped to 0–100, so an open goal never reads
  100% before it is reached.
- **"This month" counts confirmed savings only**, like the saved total; a
  planned entry is in the forecast, not in what was put aside.
- **Sorting by deadline puts the nearest first** — a deadline already past
  first of all — and goals without one last; ties go to the larger amount
  still to save.
- **Filter, sort and view are screen state**, not URL state, and reset when
  the screen is left.
- **The forecast band is a token**, `--primary-forecast`: the mockup's
  `color-mix(in oklab, var(--primary) 30%, var(--surface))`, which follows
  the dark theme on its own. The bars grow in with `animate-grow-x`, and not
  at all under reduced motion.
- **A long amount makes room for itself** (#204, 2026-12-22). On a card too
  narrow for both, at any width, the target drops under the saved amount. The
  summary's total, past twelve characters ("US$ 4.176,00"), takes the title
  size below 960px instead of the display one. The limit is what fits at
  360px, so a wider phone or a tablet gets the smaller size with room to
  spare. From nine digits before the cents ("US$ 156.000.000,00") a card's
  amount can still touch its percentage at 360px.

### The goal form

_2026-12-21 · to confirm with the maintainer_

`GoalFormDialog` and `domain/goal-form.ts` (#176), from `metas.card.html`'s
`openModal`, where the mockup left a choice open:

- **No colour on the form.** `Goal.color` is required, but nothing in the
  design draws it — not the form, not the card, not the tile. A new goal is
  stored with `GOAL_DEFAULT_COLOR` (the category palette's blue) and an edit
  keeps the stored one. Whether the field should go is the open question.
- **Errors show after the first save attempt**, under each field, as the entry
  form's do, rather than the mockup's silently disabled button, which never
  says what is missing.
- **A deadline before the current month is refused** — "The deadline cannot be
  before {month}." — except the one the goal already has, so an overdue goal
  can be renamed without being moved (`editGoal`'s rule). A new goal starts at
  December of the current year, the mockup's default; the year is typed, four
  digits.
- **The icons are the mockup's twenty, less `ring`**, which lucide does not
  have; its `home` and `palmtree` are lucide's `house` and `tree-palm`. Ten
  columns, no search field — `IconPicker` takes both.
- **A sheet below the breakpoint**, the drawn modal above, like every form.
- **"Change deadline"** on an overdue goal opens the same form with focus on
  the deadline.
- **Saving shows the mockup's toast**, "Goal created" / "Goal updated".

### Completing a goal can be undone

_2026-12-21 · recommended option, to confirm with the maintainer_

Completing a goal takes one click, with no confirmation, so its toast —
"“{name}” marked as done" — carries Undo, which reactivates it (the toast
pattern the entry delete uses). A "Reactivate" action in the goal's detail is
#177's. Nothing else on /goals reactivates a goal.

### Screens past the month load on the way to them

_2026-12-21 · recommended option, to confirm with the maintainer_

#176's goal form took the single JS chunk to 200.4 KB gzipped, past the
200 KB `check:bundle` budget. The budget was not raised: /categories, /cards
and /goals now load as their own chunks (`lazyRouteComponent`), and the month
view — what Nagi is opened for — stays in the first download. The router waits
for a screen's chunk before rendering it, so nothing flashes.

That only helps if the budget measures what is split, so `check:bundle` now
reads Vite's manifest:

- **The first download** — the entry and its static imports, and since #200 the
  largest message catalogue — holds the
  200 KB the whole app used to share (190.8 KB after the split).
- **Every chunk loaded later** has its own 50 KB cap, so a heavy dependency
  behind a lazy route still trips the wire. The largest today is /goals,
  8.8 KB.

Summing every file, as before, would charge a lazy screen exactly what it cost
in the first download, and splitting would buy nothing. Dashboard and Settings
join the lazy list when they are built.

### Only the language in use is downloaded

_2026-12-23 · to confirm with the maintainer_

Every catalogue used to be in the first download, so each new string cost it
once per language, and it stood at 197.5 KB of 200 (#200). Each catalogue is
now a chunk of its own, and the app fetches the one it is set to.

- **None is built in**, `en` included. With `en` always there, everyone reading
  another language would download two.
- **The first start waits for the language.** Nothing is drawn until it
  arrives, and the screen's own chunk downloads alongside it. If it never
  arrives the page is blank, as when the app's own script does not.
- **`check:bundle` counts the largest catalogue in the first download**, since
  no one opens Nagi without one. A second language now costs nothing.
- **Changing the language waits for the download**, with the screen still in the
  old one and the row naming the choice, and does not reload. If the download fails, the setting stays as it
  was and a toast says "Couldn't change the language" / "Check your connection,
  reload the page and try again": Chromium does not download a failed module
  again before a reload. The design draws no message for this. In another open tab that
  cannot download it, the screen keeps its language until a reload, and says
  nothing.

### A goal contribution is a confirmed savings entry

_2026-12-21 · confirmed by the maintainer_

"Guardar para “{name}”" (`metas.card.html`, `openAporte`; #178) saves a
`SavingsEntry` — no entity of its own — linked to the goal by `goalId`:

- **Two optional fields on `SavingsEntry`**: `location?` ("Local" — where the
  money was left) and `yieldRate?` ("Rendimento"), both free text. The return
  is bookkeeping only: nothing parses or calculates with it. Optional, so
  stored data needs no migration and `LEDGER_STORE_VERSION` stays.
- **The entry is named after the goal** and goes into the seeded `objectives`
  category, or into `other-savings` when `objectives` was deleted or retyped.
  The modal draws neither field.
- **Always confirmed, dated today**, in the current month. The design draws no
  forecast toggle here; a planned contribution is a question for later, not a
  toggle to invent.

The form's smaller rules, where the mockup left a choice open:

- The quick amounts are 100, 250 and 500 while they fit in what is missing,
  then "Completar · {missing}" when that is at most 2000; a quick amount that
  is exactly what is missing becomes that chip rather than repeating it.
- "Local" suggests every place already used for this goal, most recent first,
  and starts on the latest one, with its return (see "The Guardar form
  prefills from the last real contribution").
- As in the goal form, errors show after the first save attempt rather than
  the mockup's disabled button. A blank place or return is left off the entry.
- The modal is the drawn 456px form width every form here uses, not the
  mockup's 412px, and the amount is the shared `AmountField` at its usual
  size rather than the mockup's larger figure.

### The Guardar form prefills from the last real contribution

_2026-12-21 · to confirm with the maintainer_

"Local" and "Rendimento" start on the goal's latest contribution that named a
place **and is confirmed and dated today or earlier**. A forecast, or an entry
dated ahead, is a plan — it says where money may go, not where it is — so it
does not move the prefill. Nothing real to start on leaves both blank. The
"Local" suggestions still list every place the goal has used.

### The monthly view's Guardou column

_2026-12-21 · to confirm with the maintainer_

The anchor's Guardou column (`ui-kit/visao-mensal.card.html`), built from the
same parts as the other two:

- **Placement.** From 960px up, under Entradas behind a divider — the
  anchor's two-column layout. Below it, after Despesas, the order
  `responsivo.card.html` stacks them in. The DOM is in that narrow order, so
  keyboard and screen-reader order match it at every width; grid placement
  draws the wide layout (#177).
- **Rows.** Every savings entry of the month, grouped by category in the
  catalogue's order, a group's total beside it; the amount in
  `--primary-text`, the head in the primary tint with `piggy-bank`. A row's
  meta is its date and where the money was left, when the entry says — as the
  anchor's "Conta poupança" — else its category. Forecasts are listed like
  confirmed entries: nothing in the design marks them yet.
- **Actions.** Info → edit → delete, as every row: edit opens the entry form
  on Guardou, delete asks first. The info panel is a single entry's, plus
  Local and Rendimento when the entry has them.
- **Empty.** A month holding only savings is not empty. A month with other
  entries and no savings keeps the Guardou head over the neutral empty state
  ("Nothing saved this month"), as "One empty column" does for the other two.
- "Resumo do mês" — Entrou · Saiu · Guardou · Sobrou — is not built here; it
  waits for `domain/totals.ts` (EPIC-009).

---

### A goal's history

_2026-12-21 · to confirm with the maintainer_

"Movimentações · {name}" (`ui-kit/metas.card.html`, `openHistorico`), built
from `ModalSheet` like the other read-only panels (card #177):

- **Addressable.** `/goals/$goalId` opens it over /goals — a child route of
  the lazy goals route, marked `staticData.overlay` so the shell does not
  cross-fade the screen under it, and filter, sort and view survive.
  Closing goes back a step when it was opened in the app, and replaces the
  URL with /goals when it came from a link. An id that names no goal lands
  on /goals with no message.
- **What a movement is.** A confirmed savings entry linked to the goal —
  exactly what the card's saved total counts, so the panel's "{n}
  contributions · {amount} saved" always matches the card. Forecasts are
  plans and are not listed.
- **Where it is stored.** The movements summed by trimmed `location`,
  largest first, a tie by name. The return shown is the one most recently
  noted for that place (the mockup's loop happens to keep the oldest).
  Money saved with no place is a place of its own, "No place given" /
  "Sem local informado". With no movements the section is not drawn — the
  mockup would show its label over nothing — and the history says "No
  movements yet".
- **Left out of the mockup's row.** Who saved it (Nagi has no household
  members yet), and the per-movement Edit and Delete: the mockup's Edit is
  itself "em breve", and Delete there has no confirmation or undo, which
  every other delete here has. A savings entry is still edited and deleted
  from its month.
- **Reactivate.** Not drawn anywhere. A completed goal's history gets a
  "Reactivate" / "Reativar" button in the footer (outline, full width on the
  phone sheet); it puts the goal back in progress, toasts "“{name}” is back
  in progress", and closes the panel.
- **Width.** The shared modal width (456px), not the mockup's 480px.

### The month summary's totals and colours

_2026-12-21 · Sobrou below zero settled by the maintainer 2026-12-21 · the rest to confirm_

"Resumo do mês" (`ui-kit/visao-mensal.card.html`'s right rail,
`responsivo.card.html`'s top card), built from `domain/totals.ts` (card #180):

- **One total per kind.** `monthIncomeTotal`, `monthExpenseTotal` and
  `monthSavingsTotal` sum exactly the rows the month's columns list, so the
  summary always equals its columns. Saiu holds every installment plan's
  month, every card purchase and what is left of each typed card bill. Anything that later
  compares months reads the same functions (P-21).
- **Guardou counts forecasts.** A contribution not yet confirmed counts with
  the confirmed ones, as the Guardou column lists both unmarked.
- **Sobrou by sign.** At or above zero it is the anchor's teal box. Below zero
  — the month spent and saved more than came in — it is amber with a
  `circle-alert` icon, the tone of the overdue goal's badge: it asks for
  attention without the alarm of red. Amber has no tint, so the box is solid
  `--warning` with `--warning-foreground`, and the icon shows at every width.
  The label stays "Sobrou" and the amount carries its minus. The design draws
  only the positive case; the maintainer chose amber on 2026-12-21, replacing
  the `--danger` box first built.
- **Formula.** From 960px up the subtractions read "− Saiu", "− Guardou" and a
  rule closes the cascade, as the anchor draws them; below 960px the card
  follows `responsivo.card.html` — no minus, no rule, Sobrou as the screen's
  one large number. Its "Neste dispositivo" sync badge waits for the
  data-status work.
- **An empty month has no summary.** The month's empty state takes the screen
  whole, and four zeros would say nothing it does not.
- **The rail.** 322px on `--surface-subtle` behind a divider, bled to the
  edges of the content area as the anchor runs it to the window's. Only the
  summary and "Para onde foi o dinheiro" sit in it.
- **The rail starts at 1200px** (`--breakpoint-rail`), not at 960px. At
  960px it would leave each column about 170px and cut the amounts; between
  the two the summary is the top card, in its wide dress. The anchor is drawn
  at 1320px and defines nothing narrower. The rail scrolls with the page
  (the anchor scrolls it on its own), and the `responsivo` "Neste
  dispositivo" badge is not drawn.

### Where the month's money went

_2026-12-21 · to confirm with the maintainer_

"Para onde foi o dinheiro" (`ui-kit/visao-mensal.card.html`, the right rail's
second card), from `spendingBreakdown` in `domain/monthly-view.ts` (card #184):

- **Installments are one line.** Every plan's month adds to a single
  "Installments" / "Parcelas" line, whatever category the plan carries — never
  "Other" (P-10). A card purchase paid at once stays with its category, and so
  does a rule's month. The mockup's "Cartão" bar is not built: a card is how
  something was paid, and its purchases have categories.
- **The lines add up to Saiu.** Each expense row is in exactly one line, and
  each line is summed by `domain/totals.ts`.
- **Bars.** Scaled to the largest line and painted in the category's own
  colour, as the anchor draws them. Installments and the system category have
  no colour of their own and take the neutral `--expense-strong`.
- **Five lines, then "See all N →"**, which lists the rest in place, as a
  column's group does. The mockup's "Ver todas as categorias →" shows always
  and says nothing of where it leads; here it shows only when lines are hidden.
- **Below 1200px the card comes after the columns.** `responsivo.card.html`
  does not draw it: the summary answers first, then the lists, then the chart.
- **Nothing spent, no card.** The Despesas column already says so.

### The month-over-month change belongs to the Painel

_2026-12-21 · settled by the maintainer_

The monthly view shows no change against the previous month: no design draws
one on its summary, and comparing months is the Painel's job (EPIC-010). When
it is built there, both months are summed by `domain/totals.ts`, and a
previous month of `0` is a valid baseline, not missing data.

### What the dashboard's figures count

_2026-12-22 · to confirm with the maintainer_

The arithmetic behind the Painel, in `domain/analytics.ts` (card #185). Every
month in it is summed by `domain/totals.ts`, as the monthly view sums it, so
forecast savings count here too.

- **The window ends at the current month**, as `ui-kit/painel.card.html` draws
  it, so the last month is usually still running. "Ano" is the last twelve
  months, not January onwards.
- **It starts no earlier than the first month with data.** Months from before
  the user started would count as months of spending nothing and pull every
  average down.
- **The change compares the last two months of the window**, whatever its
  length, as the mockup's "vs. mês anterior" does. From zero to zero is 0%.
  From zero to anything else there is no percentage, so the ratio is `null` and
  the difference in money is what there is to show. With one month there is
  nothing to compare.
- **A net balance below zero** is compared by its size, so going from −1,000
  to 500 is a rise of 150%; the mockup's formula would call it a fall.
- **The savings rate is savings over income**, and `null` with no income.
- **Fixed is what a rule produced**, on a card or not; everything else is
  variable, installments included ("An expense is fixed when a rule produced
  it").
- **The distribution names six lines and adds the rest into one**, "Outras" in
  the mockup. Installments are one line, ranked with the categories, so when
  they are smaller than six categories they are part of the rest. Each line
  carries its total and its monthly average, for the mockup's "Acumulado" and
  "Média". It uses the window's real expenses, where the mockup projects the
  current month's shares over the window.
- **Every average divides by the window's months**, not by the months a
  category appears in: a yearly bill of 1,200 averages 100. The lines can then
  be compared with each other and with the average month.

`painel.card.html` shows the average expenses and the categories' averages in
the donut's "Média" mode only. It draws no tile for the average, no savings
rate, no fixed against variable, and no grid of category averages. EPIC-010
lists them, so they are computed, but nothing shows them until they are
designed (card #192).

### The Painel's window and empty states

_2026-12-22 · to confirm with the maintainer_

The head of /dashboard (#186), where `ui-kit/painel.card.html` left a choice
open:

- **The window is in the URL**, `/dashboard?window=quarter`, and "Semestre" is
  what no param means. A reload keeps it and a link carries it. Changing it
  replaces the history entry, so Back leaves the screen. Unlike the /goals filter it changes what the
  screen is about, not how it is laid out. The navigation links carry no
  window, so coming back through them opens on "Semestre" again. It takes the place of
  the `year` param: the design has no period navigator, and nothing read it.
- **The subtitle says the months actually compared**, so with two months of
  data "Ano" reads as those two. The year is said once, or on both ends when
  the window crosses January. With a
  single month of data every window shows that month, and all four stay.
- **With nothing recorded up to this month, the control is hidden** and the
  empty state stands alone, as on /goals. Entries that only start in a later
  month are still nothing to compare.
- **A window with no entries keeps the control** and says so: a longer
  window may reach some. It is the same coral empty state, as /goals shows
  for a filter with no matches.
- **The empty state's action goes to the current month**, where entries are
  made. The mockup draws no empty state for this screen; this is the shared
  `EmptyState`, coral as for any empty collection.
- **/dashboard is a lazy chunk although `/` lands on it**, as "Screens past the
  month load on the way to them" planned: opening the app waits for one more
  chunk, 1.1 KB today.
- **Below 960px the control goes under the title**, full width, as the other
  screens' heads stack. `responsivo.card.html` does not draw the Painel.

### The Painel's four tiles

_2026-12-22 · to confirm with the maintainer_

Entrou, Saiu, Guardou and Sobrou over the window (#187), from
`ui-kit/painel.card.html`. What the mockup leaves open:

- **Sobrou below zero is amber**, the whole tile solid `--warning` with a
  `circle-alert` icon in place of the wallet: the month summary's rule, on the
  screen that adds those months up. The sign is taken before rounding, so 30
  cents short is amber although the figure reads zero.
- **Whole units, as drawn.** Each total is rounded on its own from its cents,
  so the four can look one unit apart from adding up. The cents are in the
  monthly view.
- **Three layouts.** From 1200px up the tiles share one row and one with a
  longer figure takes more of it, as the mockup's flex row does; when they
  still do not fit, the last wraps. From 960px they are two by two, and below
  that stacked. The mockup draws only its 1320px frame. Totals fit down to
  360px up to seven digits in reais, minus included; past that the display
  figure has no smaller size to fall back to.
- **A shortfall the figure rounds away is said in words** to a screen reader,
  "R$ 0, just below zero", where the eye has the amber and the icon.
- **The change against the previous month is a badge under each figure**
  (#182), in the tile's own colours as drawn, whichever way it went: it never
  turns red, and a fall in Entrou stays teal. It compares the last two months,
  while the figure above it is the whole window.
- **Where the badge is not drawn:** from zero to something it gives the
  difference in money, "+R$ 500", because there is no percentage. A change that
  rounds to zero reads "0%", or "R$ 0" when the previous month was zero, with no
  sign and no arrow, where the mockup prints "+0%" with one pointing up. With one month alone there is no badge. On the
  amber Sobrou it is plain text in the tile's own colour, since amber has no
  tint.

### The Painel's monthly bars

_2026-12-22 · to confirm with the maintainer_

"Renda, despesa e guardou" (#189): Entrou, Saiu, Guardou and Guardou + sobrou,
month by month, from `ui-kit/painel.card.html`. What the mockup leaves open:

- **"Guardou + sobrou" gets one new token, `--unspent`.** The mockup paints it
  in a raw colour that is in no token and is under 3:1 on the dark surface. It
  stands next to Guardou, `--primary`, so that is the pair that has to read as
  two colours. The nearest existing token, `--primary-text`, is ΔE 8.5 from it
  in light (OKLab ×100; 15 is the floor for full colour vision). `--unspent` is
  17.6 in light and 19.8 in dark, still the savings blue: darker in light, as
  drawn, and lighter in dark. Both are above 3:1 on `--surface`. `--income` and
  `--expense-strong` stay as the design has them, both under 3:1 in light and
  `--expense-strong` in dark too (2.9:1): the legend, the fixed order and the
  table carry what the colour does not. The design wants this series calm, a
  dark tone of the primary; in dark the lighter step makes it the brightest
  bar, because the tone as drawn is 2.5:1 there.
- **The axis is computed**, where the mockup stops at a fixed 10k: at most four
  steps of 1, 2, 2.5 or 5 times a power of ten, one more when it crosses zero.
  Its labels are the locale's own short form, so "2,5 mil" where the mockup
  writes "2,5k".
- **A month that spent more than came in** has its "Guardou + sobrou" bar hang
  below the zero line, in the same colour, and the zero line is then the
  stronger one. Amber is for Sobrou alone, and this is another figure.
- **On a phone the bars get narrower** instead of scrolling, and past six
  months every other month is named, the last one always.
- **The amounts** are each bar's tooltip and, for a screen reader, a table in
  place of the drawing. Someone on a touch screen reads the axis only: no
  design shows the amounts there.

### The Painel's two lines

_2026-12-22 · to confirm with the maintainer_

"Guardou e sobrou no período" (#190), month by month, from
`ui-kit/painel.card.html`. What the mockup leaves open:

- **Sobrou below zero** crosses the zero line, which is the strong one wherever
  it stands, and keeps its teal. The amber of a negative Sobrou is the tile's:
  a line that changed colour halfway would read as a third series.
- **The axis is computed**, as the bars' is, where the mockup stops at 2.5k.
- **One month alone** is two dots in the middle of the plot, with no line.
- **On a phone** the plot narrows and past six months every other month is
  named, as under the bars.
- **The amounts** are a tooltip per month, with both figures, and a table for a
  screen reader. Touch has none, as with the bars.
- **Sobrou's line is dashed**, in both themes, and the legend shows each line
  as it is drawn. The mockup has two solid lines, but in dark `--primary` and
  `--success` are ΔE 10.1 apart (OKLab ×100, where the bars' floor is 15) at
  the same lightness, the lines cross, and hue was all that named them. In
  light they are 20.7 apart, with Sobrou's line at 2.25:1 on the surface. A
  name at each line's end was the other way; it needs room the phone's plot
  does not have.
- **The lines are uncovered from left to right** instead of drawn by their dash:
  a stroke that keeps its width while the plot stretches cannot be measured in
  dashes.

### The Painel's donut

_2026-12-22 · to confirm with the maintainer_

"Distribuição das despesas" (#191), from `categoryDistribution`, beside the two
lines from 1200px up and under them below that. The design leaves these open:

- **Slices are in the category's own colour**, as `ui-kit/painel.card.html`
  draws them and as the bars of "Para onde foi o dinheiro" already are.
  `CategoryDonut.prompt.md` asks for one slate at stepped opacity instead; the
  approved screen wins, and a category keeps one colour across the app.
  Installments and the system category are `--expense-strong`, the rest is
  `--foreground-subtle`. Two slices can share a colour, so the gaps and the
  list, in the ring's order, are what tell them apart.
- **"Acumulado" is what it opens on**, as drawn. The choice is not in the URL
  and is not kept.
- **Under the figure it says "total" or "por mês" alone.** The mockup's
  "Despesas · total" is wider than the hole and runs over the ring; the card's
  title already says expenses. A figure past nine characters is set smaller, which
  holds seven digits; eight run a few pixels onto the ring.
- **Shares are rounded one by one**, as drawn, so they can add up to 99 or 101.
- **On a phone** the ring stands over its list, and Média / Acumulado is the
  same size as every other control; the mockup's small one is for 960px up.
- **Nothing spent, no card**, as in the monthly view, and the lines take the
  whole row.

### Exporting and importing a backup

_2026-12-22 · to confirm with the maintainer_

/settings opens with its data group (#194), the user's only backup while Nagi
is local. `ui-kit/perfil.card.html` draws two variants and, in its self-hosted
mode, one row: "Backup local", the time of the last file, "Exportar dados".
What is decided here:

- **The layout is variant 1a**, the 640px reading column of titled groups.
  Variant 1b is built around a profile hero, and without an account there is no
  profile to put in it.
- **The group is called "Data"**, not "Sincronização": nothing syncs. A group
  appears when it is built, so the screen has only this one until the next.
- **Import is a second row** of the same shape. The mockup has no way back in,
  and a backup that cannot be restored is not one.
- **The file is checked in full before anything is asked.** A refused one says
  why under the row: not a Nagi backup, a version this app cannot read, or
  damaged. The validator's own lines are under "Technical details", in English.
- **Importing replaces, never merges**, and the confirmation says so. With data
  on the device it is the two-answer `ConfirmDialog`: "Export and import", the
  primary, and "Just import". A fresh install has nothing to lose and gets one
  answer. The danger zone (#197) makes the same offer.
- **An import is stored whole or not at all**, in one transaction, before the
  screen shows it. An exported file is checked as an import would be: one that
  would not come back is still written, says so, and does not count as the last
  backup, and "Export and import" then stops before replacing anything.
- **The import can be undone** from its toast, which puts back exactly what was
  there, unless something changed since: undoing would take that with it. The browser does not say whether a download was really saved, so the
  exported file cannot be the only way back.
- **Theme, language and currency stay out of the file**, as before, and the
  confirmation says they do not change. The time of the last export is kept with
  them: it is about the device, not the data.

### Open tabs read again what another one writes

_2026-12-22 · to confirm with the maintainer_

Each tab keeps its own copy of the stores and writes a whole store at a time, so
a tab left open used to put its old copy back over an import made in another
(#202). Now a tab says what it stored, over a `BroadcastChannel`, and the others
read those stores again. Settings do the same through the browser's own
`storage` event.

- **Not one tab at a time.** Locking the second tab is the other way to be safe,
  and it needs a screen nobody has drawn. Reading again needs none: the other
  tab simply shows the new data.
- **What cannot be read again reloads the page.** The usual cause is a newer
  version of Nagi in the other tab, and reloading brings it here; a form open at
  that moment is lost. Data from a
  newer version is now refused when it is read; it used to be written back
  labelled as the older one.
- **A few milliseconds are left open**, between a write in one tab and the read
  in the other. An edit landing exactly there is stored over what the
  other tab wrote, but can leave this tab's memory, and the next save here then
  drops it for good; one person cannot edit both in that time.
- **A form saves what it changed, over the data as it is by then** (#206). An
  edit of a rule, card, category or goal carries only the fields that were
  changed, so what another tab did to the rest stays. An edit of a rule's month
  is refused once the month is skipped or belongs to another rule, and a new end
  once the rule's end has moved.
- **No write may name a category, card or goal that is gone.** The stores check
  it, not only the forms, because a stored id that resolves to nothing makes
  the backup one the import refuses. A category of another type counts as gone.
  Undoing a skip whose month named a deleted card or category leaves the
  month skipped. That includes data that already named something missing
  before the skip.
- **A refused save says so** (#205), with components that already exist, since
  no message is drawn. When what a form or a delete dialog is about was removed
  by another tab, or its month went to another rule, it closes and a toast
  reads "This item was changed or removed in another tab" / "Nothing was changed
  here". What was typed is lost: there is nothing left to save it on.
- **A chosen card or category that is gone keeps the form open**, with that
  field in error and the rest as typed. It is not a toast: on a phone the form
  covers the place where toasts appear.
- **Undoing a skip that cannot be put back** shows "Couldn't bring {name} back
  in {month}" and why. It stays silent when the rule is gone or
  no longer reaches the month, or the month is already back, since the screen
  shows that.

### Theme, language and currency on the settings screen

_2026-12-22 · to confirm with the maintainer_

"Você" and "Preferências" of `ui-kit/perfil.card.html` (#195), without the
account row and "Ano em foco", which is #196.

- **Three currencies: BRL, USD, EUR**, in that order, named by `Intl` in the
  app's language with the symbol its amounts carry. The mockup's "Real — R$
  (BRL)" reads "Real brasileiro — R$ (BRL)".
- **Changing the currency converts nothing.** The same numbers take another
  symbol, and the screen does not say so: the design has no text for it.
- **What a row opens is not drawn.** It is the menu every other select in the
  app opens, and the whole row is its trigger.
- **A language is named in itself**, and choosing one changes the screen in
  place, without a reload. The currency stays as it was.
- **The header and rail keep their theme toggle.** It was there "until Settings
  has its Theme control"; one tap from any screen still earns its place, and
  only the settings control offers "System".

### The cents are smaller, not fainter

_2026-12-23 · to confirm with the maintainer_

The specimen draws an amount's cents smaller and at 55% opacity. Faded, they
fall under the 4.5:1 that WCAG AA asks of normal-size text: about 4.1:1 on a
plain surface, 3.3:1 on the amber Sobrou and 2.2:1 on the teal one (#183).

They now keep the amount's full colour, and only the size sets them apart.
`MoneyText` is the one place that draws them, so going back is one class there.

### Deleting a year and deleting all entries

_2026-12-23 · to confirm with the maintainer_

"Zona de perigo" of `ui-kit/perfil.card.html` (#197), without the account. The
mockup draws "delete a month" and a plain confirmation; the epic asks for a year
and a typed phrase, and this follows the epic.

- **Categories, cards and goals stay**, as drawn, and the dialog says so.
  Contributions are entries, so a goal goes back by what is deleted.
- **A rule loses only the year.** It is cut around it, and goes on in the other
  years: deleting the current year does not stop next January's rent.
- **An installment plan goes only if all of it is in the year.** Plans are
  deleted as a whole, so one that reaches another year stays, with its months in
  the deleted one, and the dialog counts those.
- **The years offered** are those with something to delete; a rule counts up to the horizon.
  The year is chosen first, from the row's menu, so the question can name it.
- **A phrase has to be typed**: "delete 2026", "delete everything". It is one
  message, shown and compared, so it cannot differ between languages. Case and
  spaces around it do not count.
- **Exporting first is a step of its own.** Its button leaves the dialog open and
  deletes nothing. The browser does not say whether a file was really saved, and
  unlike an import there is no undo, so one button for both could lose the data.
  The dialog then asks to check that the file was saved. If the file would not
  import again it says so, and the phrase has to be typed once more: deleting
  stays possible, but not on the strength of a copy that is not one.
- **Copies left by a data migration go too**, since they hold the same entries.
  Each is a whole store, so deleting one year removes the copies of every year.
- **There is no undo**, and the dialog says so, as drawn.
- **With nothing recorded both rows are disabled** and say so. So is the
  year's when what is left belongs to no single year. Not drawn.

### What a finger and a keyboard need

_2026-12-23 · to confirm with the maintainer_

From the accessibility pass over every route (#199, #207). The design system asks
for 44px targets on a phone and draws many controls smaller.

- **The tap area grows, not the drawing.** `touch-area` puts an invisible 44px box
  around a control, only where the pointer is coarse. `--touch-min` is the number.
- **Where two boxes would overlap, something visible moves**, with a coarse pointer
  only: row actions on /categories and /cards take 44px each, as on /goals, and a name
  that no longer fits beside them on a small phone wraps to a second line; colour
  swatches keep their 26px and stand 18px apart, so they wrap to a second row; the
  icon grid has as many 44px columns as fit instead of eight or ten.
- **Still under 44px**, all above the 24px of WCAG 2.2 AA: the calendar's days
  (35px, seven to a row), the month's name between its two arrows (32px wide), and
  three text fields drawn at 39px. Growing those needs a drawing.
- **A colour has a name** ("Sea green", "Lavender"), for a screen reader only. The
  icon search looks through the names in the reader's language, accents aside.
- **A dialog is never taller than the screen.** Its middle scrolls; the ✕ and the
  answers stay put.
- **Closing a dialog gives the focus back** to what opened it. When a deletion took
  that away it goes to the nearest thing left: the screen's title, or the "New"
  button on /categories and /cards.

### Installable and offline, with vite-plugin-pwa

_2026-12-23 · to confirm with the maintainer_

`vite-plugin-pwa` writes the manifest and, through Workbox, the service worker
(#198).

- **Why not a worker written by hand:** the hard part is replacing an old version
  without mixing its files with the new one's, and a mistake there stays on the
  reader's device. Workbox has that solved. The price is about 260 packages, all of
  them build-time; the app itself downloads 0.8 KB more up front and 2 KB later.
- **The whole app is stored on the first visit**, every screen and both languages,
  about 950 KB before compression. After that no screen needs the network.
- **A new version waits.** A toast says "New version ready" with "Reload". Left
  alone, it is offered again on the next load or an hour later, and the version
  takes over by itself once every Nagi tab is closed. Reloading on its own would
  throw away a half-typed entry.
- **Accepting in one tab reloads the others too**, because the files they were
  running from are gone. Something half-typed in one of those is lost.
- **A tab opened by a hard reload cannot hold a version back**, since the browser
  runs it without the worker. The version takes over behind it, and the tab still
  asks before it reloads.
- **The data-error screen takes the new version without asking**: it may be the one
  that repairs the error, and that screen has no toast. It reloads the other tabs too.
- **An app left open asks for a new version** when the reader comes back to it, at
  most once an hour.
- **Nothing announces that offline is ready**, and nothing invites to install: the
  browser has its own way in, and neither is drawn.
- **The icon is "Selo · app icon" of `marca.card.html`**: the symbol on the primary,
  with today's symbol in place of the one the card still shows.
  `scripts/make-app-icons.mjs` draws the files from `public/favicon.svg`.
- **A proxy or CDN in front must not cache `sw.js`**, or a new version arrives late.
  The browser's own cache is not a concern: it skips it for that file.

## Open

Each of these has to be settled before the feature it belongs to is built —
not during, and not in code.

Nothing is open.
