-- =============================================================================
-- Migration 006: Co-op Multiplayer Worlds, Free Building, Medical Recovery,
--                Player Life/Survival, Horses, Skills & Territory Alertness
-- Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
--
-- Preserves 004_factions_and_territories.sql and 005_persistent_empire_world.sql.
-- Final Design Decisions:
--   - World Mode: CO-OP MULTIPLAYER (friendly fire disabled in free-roam)
--   - Death System: HOSPITAL / MEDICAL RECOVERY (no permanent death)
--   - Building System: FREE BUILDING (persistent, owner + co-builder perms)
-- =============================================================================

-- 1. Persistent Co-op Worlds (survives original host disconnect)
CREATE TABLE IF NOT EXISTS public.coop_worlds (
  world_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  host_player_id TEXT,
  friendly_fire_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  max_players INTEGER NOT NULL DEFAULT 16 CHECK (max_players BETWEEN 2 AND 64),
  campaign_year INTEGER NOT NULL DEFAULT 1674,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.coop_worlds (world_id, name, friendly_fire_enabled, max_players, campaign_year)
VALUES ('swarajya_coop_main', 'Swarajya Co-op Realm (1674)', FALSE, 24, 1674)
ON CONFLICT (world_id) DO NOTHING;

-- 2. Co-op Squads / Parties
CREATE TABLE IF NOT EXISTS public.coop_parties (
  party_id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES public.coop_worlds(world_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  leader_player_id TEXT NOT NULL,
  shared_objective TEXT,
  members_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Historical Medical Facilities (Vaidya Shala & Field Camps)
CREATE TABLE IF NOT EXISTS public.medical_facilities (
  facility_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  fort_id TEXT,
  region TEXT NOT NULL,
  controller_faction TEXT NOT NULL DEFAULT 'swarajya',
  vaidya_name TEXT NOT NULL,
  treatment_speed_mult NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  world_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  world_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.medical_facilities (facility_id, name, fort_id, region, controller_faction, vaidya_name, world_x, world_z)
VALUES
  ('med_shivneri', 'Shivneri Vaidya Shala', 'shivneri', 'Junnar', 'swarajya', 'Vaidya Raghunath', -10, -14),
  ('med_raigad', 'Raigad Royal Aushadhalaya', 'raigad', 'Konkan-Sahyadri', 'swarajya', 'Vaidya Narayan', -101, -428),
  ('med_rajgad', 'Padmavati Field Vaidya Camp', 'rajgad', 'Maval', 'swarajya', 'Vaidya Vishwanath', 6502, -106),
  ('med_pachad', 'Pachad Village Healing Hut', 'raigad', 'Konkan-Sahyadri', 'swarajya', 'Vaidya Ahilya', -240, -520),
  ('med_sindhudurg', 'Sindhudurg Coastal Infirmary', 'sindhudurg', 'Malvan Coast', 'swarajya', 'Vaidya Govind', 283, -61802)
ON CONFLICT (facility_id) DO NOTHING;

-- 4. Free Building Structures (persistent ownership separated from world host)
CREATE TABLE IF NOT EXISTS public.player_buildings (
  building_id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES public.coop_worlds(world_id) ON DELETE CASCADE,
  owner_player_id TEXT NOT NULL,
  owner_display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('personal', 'military', 'transportation', 'community', 'fort_development')),
  structure_type TEXT NOT NULL,
  label TEXT NOT NULL,
  world_x DOUBLE PRECISION NOT NULL,
  world_y DOUBLE PRECISION NOT NULL DEFAULT 0,
  world_z DOUBLE PRECISION NOT NULL,
  rotation_yaw DOUBLE PRECISION NOT NULL DEFAULT 0,
  radius_m DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  construction_state TEXT NOT NULL DEFAULT 'blueprint' CHECK (construction_state IN ('blueprint', 'foundation', 'framing', 'completed')),
  build_progress INTEGER NOT NULL DEFAULT 0 CHECK (build_progress BETWEEN 0 AND 100),
  health INTEGER NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
  upgrade_level INTEGER NOT NULL DEFAULT 1 CHECK (upgrade_level BETWEEN 1 AND 5),
  workers_assigned INTEGER NOT NULL DEFAULT 0 CHECK (workers_assigned >= 0),
  storage_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_player_buildings_world ON public.player_buildings(world_id);
CREATE INDEX IF NOT EXISTS idx_player_buildings_owner ON public.player_buildings(owner_player_id);

-- 5. Shared Building Permissions (Owner, Co-builder, Visitor, Restricted)
CREATE TABLE IF NOT EXISTS public.building_permissions (
  building_id TEXT NOT NULL REFERENCES public.player_buildings(building_id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('owner', 'co_builder', 'visitor', 'restricted')),
  granted_by_player_id TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (building_id, player_id)
);

-- 6. Player Life, Survival, Inventory, Reputation & Skills
CREATE TABLE IF NOT EXISTS public.player_life_state (
  player_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  world_id TEXT NOT NULL DEFAULT 'swarajya_coop_main',
  mavla_role TEXT NOT NULL DEFAULT 'vanguard',
  clothing_style TEXT NOT NULL DEFAULT 'mavla_angarkha',
  equipped_weapon TEXT NOT NULL DEFAULT 'talwar',
  money INTEGER NOT NULL DEFAULT 450 CHECK (money >= 0),
  health INTEGER NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
  stamina INTEGER NOT NULL DEFAULT 100 CHECK (stamina BETWEEN 0 AND 100),
  hunger INTEGER NOT NULL DEFAULT 88 CHECK (hunger BETWEEN 0 AND 100),
  thirst INTEGER NOT NULL DEFAULT 86 CHECK (thirst BETWEEN 0 AND 100),
  reputation INTEGER NOT NULL DEFAULT 100 CHECK (reputation >= 0),
  rank_title TEXT NOT NULL DEFAULT 'New Mavla',
  inventory_json JSONB NOT NULL DEFAULT '{"food":4,"water":4,"bandages":3,"herbal_medicine":2,"timber":120,"stone":90,"iron":30}'::jsonb,
  skills_json JSONB NOT NULL DEFAULT '{"sword":1,"riding":1,"archery":1,"survival":1,"construction":1,"medical":1,"leadership":1,"strategy":1}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Player Injury & Hospital Recovery State (no permanent death)
CREATE TABLE IF NOT EXISTS public.player_injuries (
  player_id TEXT PRIMARY KEY REFERENCES public.player_life_state(player_id) ON DELETE CASCADE,
  severity TEXT NOT NULL DEFAULT 'healthy' CHECK (severity IN ('healthy', 'minor', 'serious', 'critical')),
  bleeding BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'downed_awaiting_rescue', 'in_treatment', 'recovered')),
  facility_id TEXT REFERENCES public.medical_facilities(facility_id),
  rescue_expires_at TIMESTAMPTZ,
  treatment_completes_at TIMESTAMPTZ,
  rescued_by_player_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Player-Owned Horses & Recovery State
CREATE TABLE IF NOT EXISTS public.player_horses (
  horse_id TEXT PRIMARY KEY,
  owner_player_id TEXT NOT NULL REFERENCES public.player_life_state(player_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  coat_color TEXT NOT NULL DEFAULT 'bay',
  stamina INTEGER NOT NULL DEFAULT 100 CHECK (stamina BETWEEN 0 AND 100),
  health INTEGER NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
  fed_level INTEGER NOT NULL DEFAULT 85 CHECK (fed_level BETWEEN 0 AND 100),
  is_mounted BOOLEAN NOT NULL DEFAULT FALSE,
  injury_status TEXT NOT NULL DEFAULT 'healthy' CHECK (injury_status IN ('healthy', 'lame', 'recovering')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Row Level Security
ALTER TABLE public.coop_worlds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coop_parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.building_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_life_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_injuries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_horses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_coop_worlds" ON public.coop_worlds;
CREATE POLICY "public_read_coop_worlds" ON public.coop_worlds FOR SELECT USING (is_public = TRUE);
DROP POLICY IF EXISTS "public_read_medical_facilities" ON public.medical_facilities;
CREATE POLICY "public_read_medical_facilities" ON public.medical_facilities FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "public_read_player_buildings" ON public.player_buildings;
CREATE POLICY "public_read_player_buildings" ON public.player_buildings FOR SELECT USING (TRUE);

-- Mutations restricted to trusted backend service_role
DROP POLICY IF EXISTS "service_all_coop_worlds" ON public.coop_worlds;
CREATE POLICY "service_all_coop_worlds" ON public.coop_worlds FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_coop_parties" ON public.coop_parties;
CREATE POLICY "service_all_coop_parties" ON public.coop_parties FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_medical_facilities" ON public.medical_facilities;
CREATE POLICY "service_all_medical_facilities" ON public.medical_facilities FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_player_buildings" ON public.player_buildings;
CREATE POLICY "service_all_player_buildings" ON public.player_buildings FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_building_permissions" ON public.building_permissions;
CREATE POLICY "service_all_building_permissions" ON public.building_permissions FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_player_life_state" ON public.player_life_state;
CREATE POLICY "service_all_player_life_state" ON public.player_life_state FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_player_injuries" ON public.player_injuries;
CREATE POLICY "service_all_player_injuries" ON public.player_injuries FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_player_horses" ON public.player_horses;
CREATE POLICY "service_all_player_horses" ON public.player_horses FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
