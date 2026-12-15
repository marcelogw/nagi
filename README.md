# nagi

> 凪 — the calm after the wind stops.

Nagi is an open-source personal and household finance app. Track income,
expenses, savings, and goals with a calm, uncluttered month-by-month view —
no daily transaction logging, no anxiety-inducing spreadsheets.

## Who it is for

Households that pay their credit cards as one bill a month. Nagi shows how much
of the income those bills and the other outflows take, and what is left to put
toward goals — not what each purchase was; the bank's statement already says
that. Entry is a few lines a month, not one per purchase.

## Model

`Income − Expenses − Savings = Net balance`. Saving/investing isn't spending
and isn't leftover cash — it's its own bucket, tracked against goals.

## Open-core

- **Self-hosted (free):** the full app, no feature gated behind a paywall.
  Bring your own server for multi-device sync and household sharing.
- **Nagi Cloud (paid):** the same app, hosted for you — sync, backup, and
  sharing that work out of the box. The only closed-source part of this
  project is billing.

## Stack

Vite · React 19 · TypeScript · TanStack Router · Tailwind · shadcn/ui ·
Zustand. See [`AGENTS.md`](./AGENTS.md) for the conventions,
[`docs/glossary.md`](./docs/glossary.md) for what the product's words mean, and
[`docs/decisions.md`](./docs/decisions.md) for the choices behind them.

## Getting started

```bash
npm install
npm run dev        # start the dev server
npm run quality    # lint + typecheck + format:check, the one you run before a PR
npm run test       # vitest
npm run build      # production build

npm run typecheck  # tsc --build
npm run lint       # oxlint
npm run format     # prettier --write
```

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) and our
[`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).

## License

[AGPL-3.0](./LICENSE)
