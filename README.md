# React + Vite

## Supabase migrations

Run the SQL migrations in `supabase/migrations` against the project database. They add product fields, owner-scoped categories, the `profiles`/legacy-login security setup, database guards that protect product pricing and the auth-user profile trigger, and the atomic `record_cashier_sale` RPC used by cashier checkout. Apply migrations before deploying the Edge Functions or the updated cashier app.

Deploy `auth-login` and `create-staff-account` with the Supabase CLI. The login function is public by design but validates credentials server-side, rate-limits legacy login attempts, and returns a Supabase Auth session; `create-staff-account` requires an owner session. Supabase Edge Function secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`) must be configured by the project and must never be added to client code.

If the API reports missing schema objects after applying migrations, reload the schema cache from the Supabase project dashboard or run `NOTIFY pgrst, 'reload schema';` in the SQL editor.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
