# Recurring Transactions for Wealthfolio

Set up deposits, transfers and investments once, and the add-on records them in Wealthfolio on the dates you choose. It only writes records: it moves no money and places no orders.

Requires Wealthfolio 3.13.1 or newer.

## What it does

- **Deposits** into one account, such as your salary.
- **Transfers** between two accounts in the same currency.
- **Investments** for a fixed amount or a fixed number of shares, priced at the market price at the scheduled time.

Schedules repeat every N days, weeks, months or years. You can pick weekdays, days of the month or a pattern such as the first Monday, and move weekend dates to Friday or Monday.

A schedule either posts on its own while Wealthfolio is open, catching up on missed dates at the next launch, or waits on the **Recurring** page for you to edit, post or skip. Dates before you last saved a schedule always wait for review.

## Good to know

- Prices come from Yahoo Finance, which receives only the symbol and time. If the market was closed, the add-on uses the next trade. With no price after seven days, it asks you for one.
- On several devices, let Wealthfolio sync before switching, or a transaction can post twice.

## Install

Download the ZIP from [releases](../../releases), then choose **Install from File** in Wealthfolio's add-on settings.

## Development

```bash
pnpm install
pnpm dev:server   # live reload in Wealthfolio's add-on development mode
pnpm test
pnpm type-check
pnpm bundle       # creates the ZIP in dist/
```

The manifest declares no `contributes.routes`, so Wealthfolio starts the add-on at launch and automatic schedules run without opening the page.

## License

MIT
