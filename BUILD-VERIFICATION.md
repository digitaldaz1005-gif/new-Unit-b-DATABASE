# PCC France verification record

Date: 2 December 2026

## Passed in this environment

- `npm test`: 8 tests passed, 0 failed.
- `tsc -p tsconfig.json --noEmit`: passed using the globally available TypeScript 5.8.3 compiler.
- PCC France page is registered in the main router and sidebar.
- PCC France styling is present in the stylesheet imported by the app entry point.
- Five required core references are normalised and constrained to 560, 552, 553, 555 and 860.
- Receipt and dispatch quantity validation is covered by automated tests.
- Extra-price tier validation is covered by an automated test.
- Supabase schema includes row-level security and grants the ledger only to authenticated users.
- ZIP archive integrity checked after packaging.

## Not signed off

A Vite production build could not be completed in this environment. `npm ci` could not retrieve the locked `xlsx` package because the npm registry was unreachable; the subsequent install attempt exited with an npm error and Vite is not present in `node_modules`. The global TypeScript compiler is 5.8.3, not the package-locked TypeScript 6.0.2.

A live Supabase read/write test was not possible because this project has no real `.env` values or authorised test account. The `.env.example` contains placeholders only.

## Required before operational deployment

1. On a machine with npm registry access, run `npm ci`.
2. Run `npm run typecheck`, `npm test`, and `npm run build`; all three must pass.
3. Create/configure the Supabase project, run `SUPABASE_SCHEMA.sql`, disable public sign-ups, create named authorised users, and configure `.env` with the project URL and anon key.
4. Sign in and test a real PO, receipt, dispatch, adjustment, refresh, and second-device sync using test data before entering live customer figures.

Do not enter live production stock figures until these deployment checks have passed.
