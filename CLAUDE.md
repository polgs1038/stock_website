# Working in this repository

- The repository is public. Never commit real trades, valuations, licensed market data or anything from `private/` or `dist-private/`. Use the made-up data in `sample/` for tests and screenshots.
- Keep calculations in `src/engine/`, free of screen and storage code, with a test for each rule.
- When data is missing, say so on the page. Never fill a gap with an invented price.
- Run `npm test` and `npm run build` before pushing.
