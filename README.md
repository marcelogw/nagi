# nagi

> 凪 — the calm after the wind stops.

Nagi is an open-source personal and household finance app. Track income,
expenses, savings, and goals with a calm, uncluttered month-by-month view —
no daily transaction logging, no anxiety-inducing spreadsheets.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/month-dark.png">
  <img src="docs/screenshots/month-light.png" alt="The monthly view: income, savings and expenses in columns, with the month summary and spending by category beside them">
</picture>

## Who it is for

Households that pay their credit cards as one bill a month. Nagi shows how much
of the income those bills and the other outflows take, and what is left to put
toward goals — not what each purchase was; the bank's statement already says
that. Entry is a few lines a month, not one per purchase.

## Model

`Income − Expenses − Savings = Net balance`. Saving/investing isn't spending
and isn't leftover cash — it's its own bucket, tracked against goals.

## What it does

- **Monthly view** — income, expenses and savings for one month, what is left
  over, and where the money went. Income and expenses can repeat every month;
  one month can differ or be skipped without touching the rest.
- **Cards and installments** — a card bill as one line, and a purchase in
  installments spread over the months it falls in. Nagi adds the two, so leave
  the installments you track out of the bill you type.
- **Goals** — a target, a deadline, what has been saved, and how much a month
  it takes to get there.
- **Dashboard** — two months to a year side by side, and spending by category.
- **Your data stays with you** — it is stored in your browser and sent nowhere.
  Export it to a file and import it back whenever you like.
- **Works offline** and installs like an app, on a phone or a computer.
- Light and dark themes. English and Brazilian Portuguese so far, with the
  currency (BRL, USD or EUR) chosen separately.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard-light.png" alt="The dashboard: totals for the last six months, a bar chart by month, savings over time and spending by category">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/goals-dark.png">
  <img src="docs/screenshots/goals-light.png" alt="The goals screen: total saved, and a card per goal with its progress and the monthly amount it needs">
</picture>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/month-phone-dark.png">
    <img src="docs/screenshots/month-phone-light.png" alt="The monthly view on a phone" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/goals-phone-dark.png">
    <img src="docs/screenshots/goals-phone-light.png" alt="The goals screen on a phone" width="49%">
  </picture>
</p>

The household in the pictures is made up.

## Hosting it yourself

Nagi builds to static files, with no server behind them:

```bash
npm ci
npm run build      # writes dist/
```

Serve `dist/` from the root of a domain with any web server, and:

- **Use HTTPS** (`localhost` is the exception). Browsers turn off features Nagi
  needs on a plain `http://` address, such as creating an entry's id.
- **Answer unknown paths with `index.html`**, so `/months/2026-07` opens
  directly.
- **Do not let a proxy or CDN cache `sw.js`**, or new versions arrive late.

Each browser keeps its own data, so clearing the site's data deletes it. Export
a backup from Profile now and then, and use the same file to move to another
device.

## Open-core

- **Self-hosted (free):** everything described above.
- **Nagi Cloud (paid, not available yet):** the same app, hosted for you, with
  sync, backup and household sharing. The only closed-source part of this
  project will be billing.

Nagi does not sync between devices today.

## Stack

Vite · React 19 · TypeScript · TanStack Router · Tailwind · shadcn/ui ·
Zustand. See [`AGENTS.md`](./AGENTS.md) for the conventions,
[`docs/glossary.md`](./docs/glossary.md) for what the product's words mean, and
[`docs/decisions.md`](./docs/decisions.md) for the choices behind them.

## Development

Needs Node 22.13 or later in the 22 line, or 24 and up.

```bash
npm install
npm run dev        # start the dev server
npm run quality    # every lint, the types and the formatting
npm run test       # vitest
npm run test:e2e   # playwright; once before: npx playwright install chromium
npm run build      # production build
```

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) and our
[`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md). What changed in each version is in
[`CHANGELOG.md`](./CHANGELOG.md).

## License

[AGPL-3.0](./LICENSE)
