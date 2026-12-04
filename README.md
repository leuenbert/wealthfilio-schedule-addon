# Recurring Transactions for Wealthfolio

Schedule deposits, transfers between accounts and investments that repeat. Each schedule either posts automatically or waits for your review.

Requires Wealthfolio 3.13.1 or newer.

## Install

1. Download the ZIP from this repository's releases.
2. In Wealthfolio, open the add-on settings and choose **Install from File**.

## Schedules

- Repeat every N days, weeks, months or years.
- Set the time of day.
- Pick weekdays, days of the month, or a pattern such as the first Monday.
- Move dates that fall on a weekend to Friday or Monday.
- End on a date, after a number of times, or never.

With **Review before execution** on, you can edit, post or skip each transaction. With it off, transactions post while Wealthfolio is open, and missed dates post the next time you open it. Dates before you last saved the schedule always wait for review.

## Good to know

- The add-on records transactions in Wealthfolio. It doesn't move money or place orders.
- Transfers need two accounts in the same currency.
- Investments use the market price at the scheduled time, or the next trade if the market is closed. If no price arrives within seven days, you're asked for one.
- Prices are exact to the minute for the last 25 days. Older dates use 5-minute, then hourly prices. Securities without intraday prices use the daily price.
- If you use Wealthfolio on several devices, let them sync before opening the app on the next one. Two devices that post before syncing can record the same transaction twice.
- The add-on asks Yahoo Finance for prices. It sends the security's symbol and the time, and nothing about your accounts or amounts. Schedules are stored in Wealthfolio.

## Development

```bash
pnpm install
pnpm dev:server   # live reload in Wealthfolio's add-on development mode
pnpm test
pnpm type-check
pnpm bundle       # creates the ZIP in dist/
```

The manifest declares no `contributes.routes`, because Wealthfolio only starts add-ons at launch when they don't.

## License

MIT
