-- ============================================================================
-- Event Ops — Postgres schema (Supabase)
--
-- Consolidated schema used by the production deployment. The public demo does
-- not connect to a database: lib/demo/db.ts implements the same tables in the
-- browser and seeds them from lib/demo/seed.ts.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ── Events & prep board ─────────────────────────────────────────────────────

create table if not exists events (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  primary_shop            text not null default 'Orlando',      -- 'Orlando' | 'Dallas'
  location                text,
  load_by_date            date,
  event_start_date        date,
  event_end_date          date,
  google_doc_url          text,
  notes                   text,
  team_members            text[] not null default '{}',
  is_driving              boolean not null default false,
  dropoff_time            timestamptz,
  dropoff_driver          text,      -- vehicle on driving events, driver on fly-in events
  pickup_time             timestamptz,
  pickup_driver           text,
  shop_signoff_name       text,
  shop_signoff_typed      text,
  leadtech_signoff_name   text,
  leadtech_signoff_typed  text,
  signoff_complete        boolean not null default false,
  processed_at            timestamptz,
  processed_by            text,
  archived_at             timestamptz,
  last_updated_by         text default 'Guest User',
  last_updated_at         timestamptz default now(),
  created_at              timestamptz not null default now()
);

create table if not exists inventory_cases (
  id                    uuid primary key default gen_random_uuid(),
  type                  text not null,               -- fixture / equipment family, e.g. 'Pinspot'
  letter                text not null,               -- case identifier within the family
  sort_order            int  not null default 0,
  shop                  text not null default 'Orlando',
  standard_light_count  int  not null default 0,
  actual_light_count    int,
  has_issue             boolean not null default false,
  issue_note            text,
  in_repair_count       int not null default 0,
  repair_note           text,
  price_per_light       numeric(10,2) default 0,
  serial_numbers        jsonb not null default '[]',  -- [{ label, serial }]
  links                 jsonb not null default '[]',
  dimensions            text,
  case_notes            text,
  led_strips            int default 0,
  led_connectors        int default 0,
  led_batteries         int default 0,
  last_updated_by       text default 'System',
  last_updated_at       timestamptz default now(),
  created_at            timestamptz not null default now()
);

-- A case (or custom item) assigned to an event and its prep stage.
create table if not exists event_cards (
  id                       uuid primary key default gen_random_uuid(),
  event_id                 uuid not null references events(id) on delete cascade,
  inventory_case_id        uuid references inventory_cases(id) on delete set null,  -- null = custom card
  is_custom                boolean not null default false,
  custom_name              text,
  custom_color             text,
  stage                    text check (stage in ('invoice','charging','prepped','loaded')),  -- null = pool
  notes                    text,
  approved_by              text,
  prepped_by               text,
  checklist_state          jsonb not null default '{}',
  checklist_packed         boolean not null default false,
  has_tools_warning        boolean not null default false,
  dual_beam_cover_color    text,
  led_strips_selected      int default 10,
  led_connectors_selected  int default 10,
  led_batteries_selected   int default 10,
  returned_at              timestamptz,
  return_status            text,            -- 'ok' | 'missing' | 'note'
  return_note              text,
  return_missing_count     int,
  returned_by              text,
  last_updated_by          text,
  last_updated_at          timestamptz default now(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index if not exists event_cards_event_idx on event_cards(event_id);
create index if not exists event_cards_case_idx on event_cards(inventory_case_id);

create table if not exists event_card_images (
  id             uuid primary key default gen_random_uuid(),
  event_card_id  uuid not null references event_cards(id) on delete cascade,
  url            text not null,
  storage_path   text,
  created_at     timestamptz not null default now()
);

-- ── Returns & incident history ──────────────────────────────────────────────

create table if not exists return_incidents (
  id                 uuid primary key default gen_random_uuid(),
  event_id           uuid references events(id) on delete set null,
  inventory_case_id  uuid references inventory_cases(id) on delete set null,
  type               text not null,          -- 'ok' | 'missing' | 'note'
  case_type          text,
  title              text,
  missing_count      int,
  note               text,
  resolved           boolean not null default false,
  resolved_at        timestamptz,
  resolved_by        text,
  last_updated_by    text,
  last_updated_at    timestamptz default now(),
  created_at         timestamptz not null default now()
);

create table if not exists incident_comments (
  id                  uuid primary key default gen_random_uuid(),
  return_incident_id  uuid references return_incidents(id) on delete cascade,
  inventory_case_id   uuid references inventory_cases(id) on delete cascade,
  content             text not null,
  author              text,
  created_at          timestamptz not null default now()
);

-- ── Sales ───────────────────────────────────────────────────────────────────

create table if not exists bookings (
  id                   uuid primary key default gen_random_uuid(),
  status               text not null default 'inquiry',  -- inquiry | quoted | confirmed | cancelled
  client_name          text,
  client_contact       text,
  client_email         text,
  client_phone         text,
  client_address_line  text,
  client_city          text,
  client_state         text,
  client_zip           text,
  client_country       text,
  event_name           text,
  event_start_date     date,
  event_end_date       date,
  venue                text,
  event_type           text,
  budget               numeric(12,2),
  notes                text,
  primary_shop         text default 'Orlando',
  equipment_selection  jsonb not null default '{}',  -- { [type]: { cases: uuid[], lightCount, pricePerLight } }
  total_price          numeric(12,2),
  event_id             uuid references events(id) on delete set null,
  created_at           timestamptz not null default now(),
  last_updated_at      timestamptz default now()
);

create table if not exists pricing_settings (
  id             uuid primary key default gen_random_uuid(),
  light_type     text not null unique,
  price_per_day  numeric(10,2) not null default 0,
  updated_at     timestamptz default now()
);

-- ── Expenses & payroll ──────────────────────────────────────────────────────

create table if not exists receipts (
  id                 uuid primary key default gen_random_uuid(),
  uploader_name      text,
  receipt_date       date,
  vendor             text,
  location           text,
  total_amount       numeric(10,2),
  expense_type       text,      -- Fuel | Lodging | Equipment | Food | Office | Travel | Other
  notes              text,
  image_url          text,
  storage_path       text,
  raw_text           text,
  ai_confidence      text,
  processing_status  text not null default 'done',   -- processing | done | failed
  error_msg          text,
  is_receipt         boolean,
  rejection_reason   text,
  file_hash          text,
  file_name          text,
  file_size          bigint,
  uploaded_at        timestamptz not null default now()
);
create index if not exists receipts_hash_idx on receipts(file_hash);

-- Per-uploader rate limiting for AI categorization.
create table if not exists receipt_upload_events (
  id             uuid primary key default gen_random_uuid(),
  uploader_name  text,
  outcome        text,
  reason         text,
  file_size      bigint,
  file_hash      text,
  created_at     timestamptz not null default now()
);

create table if not exists payroll_submissions (
  id                    uuid primary key default gen_random_uuid(),
  employee_name         text not null,
  employee_role         text not null,     -- 'Lead Tech' | 'Assistant Tech / Other'
  pay_period_start      date not null,
  pay_period_end        date not null,
  events_count          int default 0,
  events_description    text,
  shop_hours_type       text default 'none',   -- none | workforce | manual | days
  shop_hours_manual     numeric(6,2),
  shop_hours_note       text,
  shop_hours_breakdown  jsonb default '[]',    -- [{ date, start, end, hours }]
  general_notes         text,
  status                text not null default 'submitted',  -- submitted | reviewed | needs_followup
  admin_notes           text,
  review_note           text,
  submitted_at          timestamptz not null default now(),
  created_at            timestamptz not null default now()
);

create table if not exists payroll_reimbursements (
  id                    uuid primary key default gen_random_uuid(),
  submission_id         uuid not null references payroll_submissions(id) on delete cascade,
  amount                numeric(10,2) not null,
  description           text,
  receipt_url           text,
  receipt_storage_path  text,
  created_at            timestamptz not null default now()
);

-- ── Tasks ───────────────────────────────────────────────────────────────────

create table if not exists tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text,
  priority      text not null default 'medium',   -- urgent | high | medium | low
  status        text not null default 'todo',     -- todo | in_progress | done
  category      text not null default 'other',    -- shop | events | admin | finance | other
  assigned_to   text[] not null default '{}',
  due_date      date,
  created_by    text,
  completed_at  timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references tasks(id) on delete cascade,
  author      text,
  content     text not null,
  created_at  timestamptz not null default now()
);

-- Storage buckets: card-images (event card photos), receipts, payroll-receipts.
-- Realtime is enabled on events, event_cards, receipts and inventory_cases.
