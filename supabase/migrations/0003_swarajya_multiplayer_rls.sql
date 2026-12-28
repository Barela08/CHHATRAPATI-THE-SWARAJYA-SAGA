-- ============================================================================
-- Swarajya: Rise of the Mavlas (CHHATRAPATI: THE SWARAJYA SAGA) — HackifyPro
-- Migration 0003: Multiplayer Lobbies, Forts Registry, Jasoosi Intel Reports,
--                 Feature Flags, Webhook Dedupe & PgBouncer-Ready Indexing
-- ============================================================================

-- 1. Historical Forts Registry (Hill Forts / Giri Durg & Sea Forts / Jala Durg)
create table if not exists public.forts (
  fort_id text primary key,
  name_en text not null,
  name_mr text not null,
  category text not null check (category in ('giri_durg', 'jala_durg')),
  region text not null,
  elevation_meters integer not null check (elevation_meters >= 0),
  terrain_seed integer not null,
  plateau_radius numeric(6,2) not null default 38.00,
  controller_faction text not null default 'maratha_swarajya'
    check (controller_faction in ('maratha_swarajya', 'adilshahi', 'mughal', 'siddi', 'contested')),
  approach_mode text not null
    check (approach_mode in ('gate_siege_or_stealth', 'cliff_rope_climb', 'naval_coastal_raid')),
  release_status text not null default 'planned'
    check (release_status in ('playable_prototype', 'playable', 'planned')),
  updated_at timestamptz not null default now()
);
create index if not exists idx_forts_category_faction
  on public.forts (category, controller_faction);

-- 2. Extend player profiles with 2FA verification metadata & preferred Mavla role
alter table public.player_profiles
  add column if not exists two_factor_enabled boolean not null default false,
  add column if not exists preferred_role text not null default 'vanguard'
    check (preferred_role in ('vanguard', 'jasoos', 'climber', 'raider'));

-- 3. Multiplayer Squad Lobbies (authoritative server creates/updates match state)
create table if not exists public.lobbies (
  lobby_id uuid primary key default gen_random_uuid(),
  fort_id text not null references public.forts (fort_id),
  host_firebase_uid text not null references public.player_profiles (firebase_uid),
  mode text not null check (mode in ('coop_siege', 'jasoosi_infiltration', 'fort_defence', 'naval_raid')),
  formation text not null default 'shield_wall'
    check (formation in ('shield_wall', 'ganimi_kava_pincer', 'cliff_infiltration', 'coastal_flank')),
  status text not null default 'open' check (status in ('open', 'briefing', 'active', 'completed', 'cancelled')),
  max_players integer not null default 8 check (max_players between 2 and 32),
  current_players integer not null default 1 check (current_players >= 0),
  region text not null default 'ap-south-1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_lobbies_status_fort
  on public.lobbies (status, fort_id, created_at desc);
create index if not exists idx_lobbies_host_uid
  on public.lobbies (host_firebase_uid);

-- 4. Jasoosi Intel Reports (verified scout discoveries delivered via pigeon)
create table if not exists public.intel_reports (
  intel_id uuid primary key default gen_random_uuid(),
  fort_id text not null references public.forts (fort_id),
  scout_firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  lobby_id uuid references public.lobbies (lobby_id) on delete set null,
  intel_kind text not null check (intel_kind in ('patrol_timings', 'hidden_tunnel', 'treasury_location', 'guard_relief')),
  summary text not null check (char_length(summary) between 5 and 280),
  delivered_via_pigeon boolean not null default true,
  verified_by_server boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_intel_reports_fort_created
  on public.intel_reports (fort_id, created_at desc);
create index if not exists idx_intel_reports_scout
  on public.intel_reports (scout_firebase_uid);

-- 5. XP Leaderboard & Performance Composite Index (PgBouncer high-concurrency reads)
create index if not exists idx_player_profiles_xp_desc
  on public.player_profiles (xp desc, level desc);

-- 6. Dynamic Runtime Feature Flags (zero-downtime mission/fort rollouts)
create table if not exists public.feature_flags (
  flag_key text primary key,
  enabled boolean not null default false,
  rollout_percent integer not null default 0 check (rollout_percent between 0 and 100),
  description text not null,
  updated_at timestamptz not null default now()
);

-- 7. Verified Webhook Events (idempotency & replay-attack protection)
create table if not exists public.webhook_events (
  event_id text primary key,
  source text not null,
  received_at timestamptz not null default now()
);
create index if not exists idx_webhook_events_received
  on public.webhook_events (received_at desc);

-- ============================================================================
-- Strict Row Level Security (RLS) — Default Deny on All Sensitive Writes
-- ============================================================================
alter table public.forts enable row level security;
alter table public.lobbies enable row level security;
alter table public.intel_reports enable row level security;
alter table public.feature_flags enable row level security;
alter table public.webhook_events enable row level security;

-- Public read access to static historical catalog & runtime flags
create policy "Public read forts registry"
  on public.forts for select using (true);

create policy "Public read feature flags"
  on public.feature_flags for select using (true);

-- Open lobbies readable by authenticated players; mutations via trusted backend service_role
create policy "Authenticated read active lobbies"
  on public.lobbies for select
  using (status in ('open', 'briefing', 'active'));

-- Players can ONLY read their own submitted intel reports directly (squad sharing flows via backend)
create policy "Scout reads own intel reports"
  on public.intel_reports for select
  using (scout_firebase_uid = coalesce(auth.jwt() ->> 'sub', ''));

-- Note: No INSERT/UPDATE/DELETE policies granted to anon/authenticated roles for
-- forts, lobbies, intel_reports, feature_flags, or webhook_events.
-- Trusted Node.js backend verifies Firebase ID tokens + 2FA claims + HMAC webhook signatures
-- and executes mutations using SUPABASE_SERVICE_ROLE_KEY via PgBouncer Transaction Pooler.

-- ============================================================================
-- Seed Core Historical Forts Registry (Honest Release Status)
-- ============================================================================
insert into public.forts
  (fort_id, name_en, name_mr, category, region, elevation_meters, terrain_seed, plateau_radius, approach_mode, release_status)
values
  ('shivneri', 'Shivneri Fort', 'शिवनेरी किल्ला', 'giri_durg', 'Junnar, Pune', 1024, 1630, 34, 'gate_siege_or_stealth', 'playable_prototype'),
  ('torna', 'Torna (Prachandagad)', 'तोरणा (प्रचंडगड)', 'giri_durg', 'Velhe, Pune', 1403, 1646, 42, 'cliff_rope_climb', 'planned'),
  ('rajgad', 'Rajgad Fort', 'राजगड', 'giri_durg', 'Bhor, Pune', 1376, 1648, 46, 'gate_siege_or_stealth', 'planned'),
  ('pratapgad', 'Pratapgad Fort', 'प्रतापगड', 'giri_durg', 'Satara / Jawali', 1080, 1659, 38, 'gate_siege_or_stealth', 'planned'),
  ('sinhagad', 'Sinhagad (Kondhana)', 'सिंहगड (कोंढाणा)', 'giri_durg', 'Haveli, Pune', 1312, 1670, 40, 'cliff_rope_climb', 'planned'),
  ('raigad', 'Raigad Fort', 'रायगड', 'giri_durg', 'Mahad, Raigad', 820, 1674, 52, 'gate_siege_or_stealth', 'planned'),
  ('sindhudurg', 'Sindhudurg Sea Fort', 'सिंधुदुर्ग जलदुर्ग', 'jala_durg', 'Malvan Coast, Konkan', 14, 1664, 44, 'naval_coastal_raid', 'planned'),
  ('vijaydurg', 'Vijaydurg Sea Fort', 'विजयदुर्ग', 'jala_durg', 'Devgad Coast, Konkan', 22, 1653, 48, 'naval_coastal_raid', 'planned')
on conflict (fort_id) do nothing;

insert into public.feature_flags (flag_key, enabled, rollout_percent, description)
values
  ('jasoosi_stealth_mode', true, 100, 'Disguise & vision-cone espionage simulation'),
  ('tactical_undo_stack', true, 100, 'Pre-mission Undo/Redo formation & loadout history'),
  ('authoritative_multiplayer', false, 0, 'WebRTC/WebSocket live squad rooms (Phase 5)'),
  ('webgpu_compute_grass', false, 0, 'WGSL compute grass culling pipeline'),
  ('cdn_photogrammetry_streaming', false, 0, 'Draco/KTX2 CDN tile loader')
on conflict (flag_key) do nothing;
