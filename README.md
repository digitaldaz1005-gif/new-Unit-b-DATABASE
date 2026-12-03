# CIC Unit B Core Stock Manager

## PCC France module

The PCC France customer stock-control page covers cores **560, 552, 553, 555 and 860**. It includes:

- Overview of physical stock, open standard/extra POs, weekly requirement, dispatch progress, sales values and suggested production.
- Separate Standard and Extra purchase-order entry and balances.
- Stock receipts against Standard or Extra POs, plus opening stock receipts.
- Dispatch booking with Standard or Extra selling-price selection and automatic stock deduction.
- Weekly requirement and planned additional-sales inputs.
- Production recommendation for the remaining current-week requirement plus one further standard week, less physical stock and open POs.
- Adjustments for physical stock, PO balances, weekly requirements, planned extras and both prices.
- Browser-local storage when no Supabase settings are supplied; authenticated shared Supabase storage when configured.

## Run locally

1. Install Node.js 20.19+ (Node 22 LTS recommended).
2. Run `npm ci`.
3. Copy `.env.example` to `.env`.
4. Run `npm run dev` for local use, or `npm run build` to create the production bundle in `dist/`.

## Shared Supabase setup

1. Create a Supabase project and enable Email/Password authentication.
2. Disable public sign-ups. Create named accounts for authorised operators in Authentication > Users.
3. Run the complete `SUPABASE_SCHEMA.sql` in the Supabase SQL editor.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` using the project URL and public anon key. Never use a service-role key in the browser.
5. Run `npm ci`, then `npm run dev` or `npm run build`.
6. Open PCC France and sign in with an authorised account. The customer ledger table has RLS enabled and access is limited to authenticated users.

Without Supabase configuration, PCC France stores data only in the current browser's local storage. It does **not** synchronise between computers. Configure Supabase before using the page as a shared operational ledger.

## Verification commands

- `npm run typecheck` — TypeScript source check.
- `npm test` — automated planning, week/date, quantity validation and Supabase-auth adapter tests.
- `npm run build` — full TypeScript + Vite production build.

The production build must be run in an environment where npm dependencies can be installed. A live Supabase read/write check also requires the actual project URL, anon key and an authorised user account.
