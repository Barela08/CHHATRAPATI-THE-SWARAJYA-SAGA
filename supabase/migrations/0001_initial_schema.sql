-- ============================================================================
-- CHHATRAPATI: THE SWARAJYA SAGA (छत्रपती: स्वराज्यगाथा) — HackifyPro
-- Initial Supabase PostgreSQL Schema & Row Level Security (RLS) Migration
--
-- Identity Strategy:
--   Firebase Authentication owns user login/passwords/sessions.
--   `firebase_uid` is the external identity key in Supabase.
--   Browser clients MUST NOT write protected stats, XP, levels, inventory
--   ownership, mission completion, or audit logs directly.
--   All privileged mutations execute on the trusted Node.js backend after
--   verifying the Firebase ID token via Firebase Admin SDK.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Player Profiles
create table if not exists public.player_profiles (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null unique,
  username text not null unique check (char_length(username) between 3 and 24),
  display_name text not null check (char_length(display_name) between 2 and 40),
  avatar_key text not null default 'mavla_default',
  role text not null default 'player' check (role in ('player', 'moderator', 'admin')),
  level integer not null default 1 check (level >= 1),
  xp bigint not null default 0 check (xp >= 0),
  current_chapter integer not null default 1 check (current_chapter between 1 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_player_profiles_firebase_uid on public.player_profiles (firebase_uid);

-- 2. Player Statistics (server-authoritative writes only)
create table if not exists public.player_statistics (
  firebase_uid text primary key references public.player_profiles (firebase_uid) on delete cascade,
  missions_completed integer not null default 0 check (missions_completed >= 0),
  multiplayer_matches integer not null default 0 check (multiplayer_matches >= 0),
  multiplayer_wins integer not null default 0 check (multiplayer_wins >= 0),
  enemies_defeated integer not null default 0 check (enemies_defeated >= 0),
  parries_landed integer not null default 0 check (parries_landed >= 0),
  total_playtime_sec bigint not null default 0 check (total_playtime_sec >= 0),
  best_courtyard_score integer not null default 0 check (best_courtyard_score >= 0),
  updated_at timestamptz not null default now()
);

-- 3. Player Inventory (server-authoritative ownership & equipment)
create table if not exists public.player_inventory (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  item_key text not null,
  category text not null check (category in ('weapon', 'shield', 'clothing', 'armour', 'equipment', 'collectible', 'mission_item')),
  quantity integer not null default 1 check (quantity >= 1),
  equipped boolean not null default false,
  acquired_at timestamptz not null default now(),
  unique (firebase_uid, item_key)
);
create index if not exists idx_player_inventory_uid on public.player_inventory (firebase_uid);

-- 4. Missions Catalog
create table if not exists public.missions (
  mission_id text primary key,
  chapter_number integer not null check (chapter_number between 1 and 6),
  title_en text not null,
  title_mr text not null,
  title_hi text not null,
  is_historical_fiction boolean not null default true,
  min_level integer not null default 1 check (min_level >= 1),
  xp_reward integer not null default 100 check (xp_reward >= 0),
  is_active boolean not null default true
);

-- 5. Mission Progress (server-authoritative completion)
create table if not exists public.mission_progress (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  mission_id text not null references public.missions (mission_id) on delete cascade,
  status text not null default 'unlocked' check (status in ('locked', 'unlocked', 'in_progress', 'completed')),
  best_score integer not null default 0 check (best_score >= 0),
  best_rank text check (best_rank in ('S', 'A', 'B', 'C')),
  best_time_sec integer check (best_time_sec >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (firebase_uid, mission_id)
);
create index if not exists idx_mission_progress_uid on public.mission_progress (firebase_uid);

-- 6. Achievements Catalog
create table if not exists public.achievements (
  achievement_key text primary key,
  title_en text not null,
  title_mr text not null,
  description_en text not null,
  xp_bonus integer not null default 50 check (xp_bonus >= 0)
);

-- 7. Player Achievements (server-authoritative unlock)
create table if not exists public.player_achievements (
  firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  achievement_key text not null references public.achievements (achievement_key) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (firebase_uid, achievement_key)
);

-- 8. Match History (populated by Colyseus server on match end)
create table if not exists public.match_history (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  mode text not null check (mode in ('coop_campaign', 'fort_defence', 'battlefield_ops', 'stealth', 'training_ground', 'army_ops', 'historical_event')),
  mission_id text references public.missions (mission_id),
  started_at timestamptz not null,
  ended_at timestamptz not null default now(),
  outcome text not null check (outcome in ('victory', 'defeat', 'aborted')),
  player_count integer not null check (player_count >= 1),
  summary jsonb not null default '{}'::jsonb
);
create index if not exists idx_match_history_ended_at on public.match_history (ended_at desc);

-- 9. Leaderboards
create table if not exists public.leaderboards (
  id uuid primary key default gen_random_uuid(),
  board_key text not null,
  firebase_uid text not null references public.player_profiles (firebase_uid) on delete cascade,
  score integer not null check (score >= 0),
  rank_tier text check (rank_tier in ('S', 'A', 'B', 'C')),
  recorded_at timestamptz not null default now(),
  unique (board_key, firebase_uid)
);
create index if not exists idx_leaderboards_board_score on public.leaderboards (board_key, score desc);

-- 10. Player Settings (non-privileged UI/graphics/audio preferences)
create table if not exists public.player_settings (
  firebase_uid text primary key references public.player_profiles (firebase_uid) on delete cascade,
  language text not null default 'en' check (language in ('en', 'mr', 'hi')),
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  graphics_quality text not null default 'medium' check (graphics_quality in ('low', 'medium', 'high', 'ultra')),
  settings_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 11. Security Audit Logs (backend service_role only)
create table if not exists public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_firebase_uid text,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_created_at on public.security_audit_logs (created_at desc);

-- ============================================================================
-- Row Level Security (RLS) — Default Deny for Browser Anon Key
-- All mutations require verified Firebase tokens via the trusted backend.
-- ============================================================================
alter table public.player_profiles enable row level security;
alter table public.player_statistics enable row level security;
alter table public.player_inventory enable row level security;
alter table public.missions enable row level security;
alter table public.mission_progress enable row level security;
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;
alter table public.match_history enable row level security;
alter table public.leaderboards enable row level security;
alter table public.player_settings enable row level security;
alter table public.security_audit_logs enable row level security;

-- Public read-only catalogs (safe static metadata)
create policy "Public read missions catalog"
  on public.missions for select
  using (is_active = true);

create policy "Public read achievements catalog"
  on public.achievements for select
  using (true);

create policy "Public read leaderboards"
  on public.leaderboards for select
  using (true);

-- Seed Chapter 1 MVP mission record
insert into public.missions (mission_id, chapter_number, title_en, title_mr, title_hi, is_historical_fiction, min_level, xp_reward, is_active)
values (
  'MISSION_001',
  1,
  'Oath of Swarajya (Courtyard Defense Prototype)',
  'स्वराज्याची शपथ',
  'स्वराज्य की शपथ',
  true,
  1,
  250,
  true
)
on conflict (mission_id) do nothing;
