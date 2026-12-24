# Portfolio check

A simple stock performance site for Australian investors. This version does five things:

- **Imports trades** from a CSV file, including splits, mergers and foreign shares.
- **Checks each trade** against the same money in an index over the same days.
- **Compares the portfolio** with an index you mix yourself, such as 60% US and 40% Australia.
- **Projects the portfolio** forward from an assumed return and a regular contribution.
- **Estimates cashflow** from past dividends, and the year it could cover living costs.

Everything runs in the browser. There is no server, login or live price feed yet.

## Run it

You need [Node.js](https://nodejs.org) 22 or later.

```sh
npm install
npm run dev
```

Open the address it prints. You'll see a made-up portfolio.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the calculation tests |
| `npm run build` | Builds the site into `dist/`, with sample data only |
| `npm run build:private` | Builds one page from the files in `private/` into `dist-private/` |
| `npm run sample` | Rebuilds the made-up data in `sample/` |

## Real data stays out of this repository

This repository is public. Real files go in `private/`, which Git ignores: `trades.csv`, `valuation.csv`, `market.csv`, `prices.csv` and `dividends.csv`, in the same layout as the ones in `sample/`. Never publish `dist-private/`, because the data is inside the page.

## Where things are

| Folder | What's there |
| --- | --- |
| `src/engine/` | The calculations. No screen or storage code, so a server could run them later |
| `src/data/` | Loading and saving. `store.ts` is the one place to swap browser storage for a database and logins |
| `src/ui/` | The pages |

## Known gaps

- Where a share's dividends are missing, trades that a yield of up to 8% a year could change are marked "Depends on dividends".
- Franking credits count in the portfolio comparison but not in the trade check.
- Trades need a later price for the share. Without a price file, the check uses the prices in your later trades.
- Sales are matched to the oldest units first. This isn't a tax record.
- Spin-off shares aren't added back to the original buy.
