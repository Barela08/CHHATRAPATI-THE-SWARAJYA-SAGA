-- ============================================================================
-- CHHATRAPATI: THE SWARAJYA SAGA (छत्रपती: स्वराज्यगाथा) — HackifyPro
-- Migration 0002: Complete Life Story Campaign & Historical Verification System
-- ============================================================================

create table if not exists public.campaign_eras (
  era_id text primary key check (era_id in (
    'early_years',
    'rise_of_swarajya',
    'crisis_and_escape',
    'coronation_and_zenith',
    'legacy_1680_plus'
  )),
  sort_order integer not null unique,
  label_en text not null,
  label_mr text not null,
  span_label text not null
);

create table if not exists public.historical_events (
  event_id text primary key,
  sort_order integer not null unique check (sort_order between 1 and 29),
  era_id text not null references public.campaign_eras (era_id),
  mission_id text references public.missions (mission_id),
  date_label text not null,
  confidence text not null check (confidence in ('verified', 'approximate', 'debated')),
  title_en text not null,
  title_mr text not null,
  location text not null,
  -- Strict A / B / C Historical Verification separation
  documented_facts text not null,
  uncertainty_notes text not null,
  fictional_gameplay_adaptation text not null,
  gameplay_types text[] not null default '{}',
  sources text[] not null default '{}',
  release_status text not null default 'planned' check (release_status in ('playable_prototype', 'playable', 'planned'))
);
create index if not exists idx_historical_events_era on public.historical_events (era_id, sort_order);

create table if not exists public.historical_characters (
  character_id text primary key,
  name_en text not null,
  name_mr text not null,
  role_en text not null,
  active_period text not null,
  key_locations text[] not null default '{}',
  summary text not null,
  portrayal_note text not null
);

create table if not exists public.event_characters (
  event_id text not null references public.historical_events (event_id) on delete cascade,
  character_id text not null references public.historical_characters (character_id) on delete cascade,
  primary key (event_id, character_id)
);

-- Tracks which historical archive entries a player has read (server-authoritative writes)
create table if not exists public.player_archive_reads (
  firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  event_id text not null references public.historical_events (event_id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (firebase_uid, event_id)
);

alter table public.campaign_eras enable row level security;
alter table public.historical_events enable row level security;
alter table public.historical_characters enable row level security;
alter table public.event_characters enable row level security;
alter table public.player_archive_reads enable row level security;

create policy "Public read campaign eras"
  on public.campaign_eras for select using (true);

create policy "Public read historical events"
  on public.historical_events for select using (true);

create policy "Public read historical characters"
  on public.historical_characters for select using (true);

create policy "Public read event characters"
  on public.event_characters for select using (true);

-- Seed the 5 core campaign eras
insert into public.campaign_eras (era_id, sort_order, label_en, label_mr, span_label)
values
  ('early_years', 1, 'Early Years & Vision', 'बालपण व स्वराज्य संकल्प', '1630–1647'),
  ('rise_of_swarajya', 2, 'Rise of Swarajya', 'स्वराज्याचा विस्तार', '1647–1660'),
  ('crisis_and_escape', 3, 'Crisis, Agra & Revival', 'संकट, आग्रा व पुनरुत्थान', '1660–1670'),
  ('coronation_and_zenith', 4, 'Navy, Coronation & South', 'आरमार, राज्याभिषेक व दक्षिण मोहीम', '1664–1680'),
  ('legacy_1680_plus', 5, 'Succession & Legacy', 'उत्तराधिकार व वारसा', '1680+')
on conflict (era_id) do nothing;
