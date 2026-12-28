-- ============================================================================
-- Swarajya: Rise of the Mavlas — A Product of HackifyPro
-- Migration 003: Mavla-Only Role Constraints, 2FA Metadata, Feature Flags,
--                PgBouncer Port 6543 Readiness, B-Tree/GIN Indexes & Audit Triggers
--
-- Connection Pooling Note:
--   Configure trusted Node.js backend `SUPABASE_POOLER_URL` to use Supabase
--   PgBouncer Transaction Pooler on port 6543:
--     postgres://postgres.<project>:<pass>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true
-- ============================================================================

-- 1. Enforce strict Mavla-only role set across player profiles
--    (Chhatrapati Shivaji Maharaj is strictly an independent AI commander NPC.)
alter table public.player_profiles
  drop constraint if exists player_profiles_preferred_role_check;

update public.player_profiles
set preferred_role = case preferred_role
  when 'jasoos' then 'jasoos_scout'
  when 'climber' then 'cliff_climber'
  when 'raider' then 'sea_raider'
  when 'vanguard' then 'vanguard'
  else 'vanguard'
end
where preferred_role not in ('vanguard', 'jasoos_scout', 'cliff_climber', 'sea_raider');

alter table public.player_profiles
  add constraint player_profiles_preferred_role_check
  check (preferred_role in ('vanguard', 'jasoos_scout', 'cliff_climber', 'sea_raider'));

alter table public.player_profiles
  add column if not exists two_factor_enabled boolean not null default false,
  add column if not exists two_factor_verified_at timestamptz,
  add column if not exists tags text[] not null default '{}';

-- 2. Immutable Security Audit Log Table & Trigger Function
create table if not exists public.security_audit_events (
  audit_id bigserial primary key,
  table_name text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  actor_uid text,
  row_id text,
  changed_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index if not exists idx_security_audit_changed_desc
  on public.security_audit_events (changed_at desc);
create index if not exists idx_security_audit_details_gin
  on public.security_audit_events using gin (details);

create or replace function public.log_security_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.security_audit_events (table_name, operation, actor_uid, row_id, details)
  values (
    tg_table_name,
    tg_op,
    coalesce(auth.jwt() ->> 'sub', 'service_role'),
    case
      when tg_op = 'DELETE' then to_jsonb(old) ->> 'flag_key'
      else to_jsonb(new) ->> 'flag_key'
    end,
    jsonb_build_object(
      'old', case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
      'new', case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
    )
  );
  return coalesce(new, old);
end;
$$;

-- 3. Feature Flags Table (gates forts, missions, & experimental shaders without client redeploy)
create table if not exists public.feature_flags (
  flag_key text primary key,
  enabled boolean not null default false,
  rollout_percent integer not null default 0 check (rollout_percent between 0 and 100),
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_audit_feature_flags on public.feature_flags;
create trigger trg_audit_feature_flags
  after insert or update or delete on public.feature_flags
  for each row execute function public.log_security_audit_event();

-- 4. High-Concurrency B-Tree & GIN Indexes (PgBouncer-friendly query plans)
create index if not exists idx_player_profiles_tags_gin
  on public.player_profiles using gin (tags);
create index if not exists idx_forts_landmarks_name_btree
  on public.forts (category, elevation_meters desc);
create index if not exists idx_lobbies_open_mode_btree
  on public.lobbies (mode, status, current_players);
create index if not exists idx_intel_reports_kind_fort
  on public.intel_reports (fort_id, intel_kind, verified_by_server);
create index if not exists idx_player_profiles_leaderboard_btree
  on public.player_profiles (xp desc, level desc, created_at asc);

-- 5. Strict Row Level Security (RLS)
alter table public.security_audit_events enable row level security;
alter table public.feature_flags enable row level security;

-- Public read-only access for feature flags (no browser writes)
drop policy if exists "Public read feature flags" on public.feature_flags;
create policy "Public read feature flags"
  on public.feature_flags for select using (true);

-- Zero public/authenticated access to security_audit_events (service_role backend only)

-- Seed shader/fort/mission feature flags
insert into public.feature_flags (flag_key, enabled, rollout_percent, description, metadata)
values
  ('fort_shivneri_playable', true, 100, 'Shivneri Fort vertical slice', '{"fort_id":"shivneri"}'::jsonb),
  ('fort_sinhagad_beta', false, 0, 'Sinhagad night cliff-climb mission', '{"fort_id":"sinhagad"}'::jsonb),
  ('fort_sindhudurg_naval', false, 0, 'Sindhudurg coastal naval raid', '{"fort_id":"sindhudurg"}'::jsonb),
  ('jasoosi_stealth_mode', true, 100, 'Disguise & vision-cone espionage system', '{}'::jsonb),
  ('shader_webgpu_grass', false, 0, 'Experimental WGSL compute grass culling', '{}'::jsonb),
  ('voice_pack_cdn_mr_hi', false, 0, 'Actor-grade Marathi/Hindi CDN voice packs', '{}'::jsonb)
on conflict (flag_key) do nothing;
