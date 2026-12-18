# Event Ops

**A production-operations platform for an event lighting company: prep boards, inventory, bookings, receipts and payroll in one mobile-first web app.**

### ▶ Live demo: **[demo-event-ops.vercel.app](https://demo-event-ops.vercel.app)**
Click **Explore the demo**. No sign-up. Everything is interactive, and your changes are saved in your own browser.

![Master Prep Board](docs/screenshots/master-prep-board.png)

> This is a public, anonymized version of an app built for and used day-to-day by a two-shop event lighting company.
> All people, clients, events, expenses and payroll records here are fictional. The equipment catalog and product
> photography are real.

---

## What it does

Crews move hundreds of physical lighting cases between two shops and dozens of events a month. This app tracks every case from quote to load-out to return.

| Area | What it handles |
|---|---|
| **Master Prep Board** | Every event this weekend side by side. Drag (desktop) or touch-drag (mobile) cases across *Invoice → Charging → Prepped → Loaded*. Cases already booked on overlapping events are flagged. |
| **Event board** | Per-event Kanban with an inventory pool, case photos, notes, checklists, a vehicle/trailer fit calculator and drop-off/pick-up logistics. |
| **Lead-tech review & sign-off** | Equipment manifest with photo galleries, split light-vs-support totals, typed signature sign-off. |
| **Returns & history** | Process an event back into the shop. Log missing or damaged gear, comment threads and resolution tracking. |
| **Inventory** | Cases grouped by fixture type and shop, light counts, repair status, serial numbers, per-light pricing. |
| **Booking & quotes** | Sales pipeline (inquiry → quoted → confirmed). Builds a priced quote from live rates and turns confirmed bookings into events. |
| **Receipts** | Batch photo upload, client-side compression, duplicate detection and **AI extraction** of vendor/date/total/category (Claude vision in production, simulated in the demo). |
| **Payroll** | Employee pay-period submissions with reimbursements and receipt uploads. Admin dashboard with review states, follow-ups and printable reports. |
| **War Room** | Always-on TV display with live countdowns to each load-in, readiness bars and crew. |
| **Schedule, tasks, team, product catalog** | Crew calendar, task board, team page and a cinematic product catalog with spec sheets. |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/event-board.png" alt="Event board"/></td>
<td width="50%"><img src="docs/screenshots/receipts.png" alt="Receipts"/></td>
</tr>
<tr>
<td><img src="docs/screenshots/payroll-admin.png" alt="Payroll admin"/></td>
<td><img src="docs/screenshots/war-room.png" alt="War Room"/></td>
</tr>
<tr>
<td><img src="docs/screenshots/products.png" alt="Product catalog"/></td>
<td><img src="docs/screenshots/landing.png" alt="Landing"/></td>
</tr>
</table>

<p align="center">
<img src="docs/screenshots/mobile-master.png" alt="Mobile prep board" width="240"/>
&nbsp;&nbsp;
<img src="docs/screenshots/mobile-event.png" alt="Mobile event board" width="240"/>
&nbsp;&nbsp;
<img src="docs/screenshots/mobile-login.png" alt="Mobile login" width="240"/>
</p>

## Tech stack

- **Next.js 16** (App Router) · **React 19** · **TypeScript**
- **Tailwind CSS v4** with a CSS-variable theme system (dark and light)
- **Supabase** (Postgres, Storage, Realtime) in production. See [`supabase/schema.sql`](supabase/schema.sql)
- **Claude (Anthropic) vision** for receipt extraction in production
- framer-motion, react-globe.gl / Three.js, Recharts, Radix UI primitives, lucide icons
- Installable **PWA** with offline-friendly service worker, iOS safe-area handling and haptics

## How the demo works without a backend

The production app reads and writes through the Supabase JS client. For this public demo,
[`lib/supabase.ts`](lib/supabase.ts) swaps in an **in-browser implementation of the same client API**
([`lib/demo/db.ts`](lib/demo/db.ts)), so not a single page had to change:

- **Queries:** a PostgREST-style query builder (`eq / neq / in / is / not / or / gte / lte / match / contains`, ordering with
  null placement, limits, `single()`/`maybeSingle()`, `count`/`head`) including **embedded relations** such as
  `event:events(...)`, `events!inner(...)` and reverse one-to-many embeds.
- **Storage:** uploads are stored as data URLs, so photo and receipt uploads really work.
- **Realtime:** `postgres_changes` channels fire on local inserts/updates/deletes, so live-updating views keep working.
- **Persistence:** IndexedDB, one private workspace per visitor, with **Reset demo data** in Settings. The seed
  ([`lib/demo/seed.ts`](lib/demo/seed.ts)) is generated relative to today, so there's always a weekend load-in, upcoming
  shows and recent history.
- **Server routes** (payroll email, AI receipt extraction, Google Drive import, admin auth) are answered locally by
  [`lib/demo/api.ts`](lib/demo/api.ts) with the same request/response contracts.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

No environment variables needed. On Windows, if `next build` can't fetch Google Fonts under Turbopack, use `npx next build --webpack`.

## Project structure

```
app/                 routes (events, master prep board, inventory, booking, receipts, payroll, war-room, …)
components/          boards, sheets, modals, navigation, UI primitives (components/ui)
lib/
  demo/              in-browser database, seed data, local API stand-ins, receipt art
  team.ts            fictional roster + roles (admin, lead tech, drivers, approvers)
  products.ts        product catalog (specs, imagery)
  types.ts           domain types, stage model, readiness calculation
supabase/schema.sql  production database schema
```
