@AGENTS.md

# Demo Event Ops — project notes

Public, portfolio-safe demo of a production-operations app for an event lighting company.
Live: https://demo-event-ops.vercel.app · Repo: https://github.com/benjamincolemorris/demo-event-ops

## Ground rules
- **All data is fictional.** Never add real people, clients, addresses, phone numbers, emails, receipts or company names.
  Team roster lives in `lib/team.ts`; demo records in `lib/demo/seed.ts`.
- **No backend.** `lib/supabase.ts` returns the in-browser client from `lib/demo/db.ts`, which implements the subset of
  the Supabase JS API the app uses (queries with embeds, storage, realtime). Data persists per visitor in IndexedDB and
  re-seeds when `SEED_VERSION` changes or the workspace is > 3 days old (so relative dates stay current).
- **No server routes / secrets.** Former `/api/*` calls go through `demoFetch` in `lib/demo/api.ts`.
- If you add a query feature the mock doesn't support, extend `DemoQuery` in `lib/demo/db.ts`.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 (`@theme` in `globals.css`) · framer-motion · react-globe.gl · recharts.
Read `node_modules/next/dist/docs/` before using unfamiliar Next APIs (see AGENTS.md).

## Must not regress
- `EventBoard.tsx` and `CardDetailSheet.tsx` must never import framer-motion (iOS Safari crash). CSS transitions only.
- In `CardDetailSheet.tsx` all hooks stay above the `if (!card) return null` early return.
- Time-based UI initializes state as `null` and fills it in `useEffect` (avoids hydration mismatches).

## Commands
- `npm run dev` · `npm run build` (locally, `npx next build --webpack` if Google Fonts fetching fails under Turbopack)
- Deploy: `npx vercel --prod`
