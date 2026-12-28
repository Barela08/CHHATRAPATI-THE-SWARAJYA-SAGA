-- =============================================================================
-- Migration 005: Persistent Empire World, Armies, Economy, Sieges & Identity
-- Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
--
-- Purpose:
-- - Safely preserves 004_factions_and_territories.sql (never drops user data).
-- - Reconciles the legacy 0003_swarajya_multiplayer_rls.sql `forts` column
--   naming discrepancy if 0003 ran before 004.
-- - Adds persistent, transactional tables for:
--     1. Player identity sessions & verified Firebase -> Supabase mapping
--     2. World state snapshots & fort sovereignty history
--     3. Active sieges (with concurrency lock — one active siege per fort)
--     4. Persistent armies & real-time army movements
--     5. Empire economy state & immutable economy ledger
--     6. Campaign history & alternate-history world events
--     7. Naval fleet vessels
--     8. Atomic RPC `execute_fort_conquest(...)` for transactional capture
-- =============================================================================

-- 0. Safe schema reconciliation if legacy 0003 created public.forts with fort_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'forts' AND column_name = 'fort_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'forts' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.forts ADD COLUMN id TEXT;
    UPDATE public.forts SET id = fort_id WHERE id IS NULL;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS name TEXT;
    UPDATE public.forts SET name = name_en WHERE name IS NULL;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS fort_type TEXT DEFAULT 'giri_durg';
    UPDATE public.forts SET fort_type = COALESCE(category, 'giri_durg') WHERE fort_type IS NULL;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS elevation_m INTEGER DEFAULT 900;
    UPDATE public.forts SET elevation_m = COALESCE(elevation_meters, 900) WHERE elevation_m IS NULL;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS current_controller TEXT DEFAULT 'swarajya';
    UPDATE public.forts SET current_controller = CASE controller_faction
      WHEN 'maratha_swarajya' THEN 'swarajya'
      WHEN 'siddi' THEN 'siddis'
      ELSE COALESCE(controller_faction, 'swarajya')
    END WHERE current_controller IS NULL;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS siege_phase TEXT DEFAULT 'peace';
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS defence_strength INTEGER DEFAULT 180;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS garrison_count INTEGER DEFAULT 1800;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS supplies INTEGER DEFAULT 82;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS commander_name TEXT DEFAULT 'Garrison Officer';
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS historical_year INTEGER;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS last_captured_by_player_id TEXT;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS last_capture_action_id TEXT;
    ALTER TABLE public.forts ADD COLUMN IF NOT EXISTS capture_count INTEGER NOT NULL DEFAULT 0;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_forts_id_reconciled ON public.forts(id);
  END IF;
END $$;

-- 1. Global World Campaign State
CREATE TABLE IF NOT EXISTS public.world_state (
  world_id TEXT PRIMARY KEY DEFAULT 'swarajya_main_1674',
  campaign_year INTEGER NOT NULL DEFAULT 1674,
  season TEXT NOT NULL DEFAULT 'post_monsoon' CHECK (season IN ('summer', 'monsoon', 'post_monsoon', 'winter')),
  weather TEXT NOT NULL DEFAULT 'clear' CHECK (weather IN ('clear', 'mist', 'monsoon', 'storm', 'dusk')),
  last_tick_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.world_state (world_id, campaign_year, season, weather)
VALUES ('swarajya_main_1674', 1674, 'post_monsoon', 'clear')
ON CONFLICT (world_id) DO NOTHING;

-- 2. Verified Firebase Identity Sessions & Account Status
CREATE TABLE IF NOT EXISTS public.player_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT NOT NULL,
  email TEXT,
  display_name TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'banned')),
  mavla_role TEXT NOT NULL DEFAULT 'vanguard' CHECK (mavla_role IN ('vanguard', 'jasoos_scout', 'cliff_climber', 'sea_raider')),
  last_fort_id TEXT DEFAULT 'shivneri',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (firebase_uid)
);
CREATE INDEX IF NOT EXISTS idx_player_sessions_seen ON public.player_sessions(last_seen_at DESC);

-- 3. Active Sieges (enforces at most ONE active siege lock per fort)
CREATE TABLE IF NOT EXISTS public.active_sieges (
  fort_id TEXT PRIMARY KEY,
  phase TEXT NOT NULL CHECK (phase IN ('siege_declared', 'outer_breach', 'garrison_cleared')),
  target_faction TEXT NOT NULL,
  initiated_by_player_id TEXT NOT NULL,
  breach_method TEXT CHECK (breach_method IN ('gate', 'cliff', 'sabotage')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_action_id TEXT NOT NULL UNIQUE
);

-- 4. Fort Sovereignty & Conquest History (immutable event log)
CREATE TABLE IF NOT EXISTS public.fort_sovereignty_history (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id TEXT NOT NULL UNIQUE,
  fort_id TEXT NOT NULL,
  previous_controller TEXT NOT NULL,
  new_controller TEXT NOT NULL,
  captured_by_player_id TEXT NOT NULL,
  captured_by_display_name TEXT,
  breach_method TEXT,
  garrison_after INTEGER NOT NULL DEFAULT 0,
  commander_after TEXT NOT NULL,
  linked_villages_updated JSONB NOT NULL DEFAULT '[]'::jsonb,
  outcome TEXT NOT NULL DEFAULT 'victory' CHECK (outcome IN ('victory', 'surrender', 'negotiated')),
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fort_sov_history_fort ON public.fort_sovereignty_history(fort_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_fort_sov_history_player ON public.fort_sovereignty_history(captured_by_player_id, captured_at DESC);

-- 5. Processed Action Idempotency Store (prevents replay across server restarts)
CREATE TABLE IF NOT EXISTS public.war_action_idempotency (
  action_id TEXT PRIMARY KEY,
  fort_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_war_action_idem_time ON public.war_action_idempotency(processed_at DESC);

-- 6. Persistent Armies
CREATE TABLE IF NOT EXISTS public.armies (
  army_id TEXT PRIMARY KEY,
  owner_player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT 'swarajya',
  commander_name TEXT NOT NULL DEFAULT 'Subhedar',
  stationed_fort_id TEXT NOT NULL DEFAULT 'raigad',
  status TEXT NOT NULL DEFAULT 'stationed' CHECK (status IN ('stationed', 'marching', 'besieging', 'retreating', 'sailing')),
  mavla_infantry INTEGER NOT NULL DEFAULT 0 CHECK (mavla_infantry >= 0),
  regular_infantry INTEGER NOT NULL DEFAULT 0 CHECK (regular_infantry >= 0),
  cavalry INTEGER NOT NULL DEFAULT 0 CHECK (cavalry >= 0),
  light_cavalry INTEGER NOT NULL DEFAULT 0 CHECK (light_cavalry >= 0),
  archers INTEGER NOT NULL DEFAULT 0 CHECK (archers >= 0),
  matchlocks INTEGER NOT NULL DEFAULT 0 CHECK (matchlocks >= 0),
  artillery INTEGER NOT NULL DEFAULT 0 CHECK (artillery >= 0),
  scouts INTEGER NOT NULL DEFAULT 0 CHECK (scouts >= 0),
  naval_units INTEGER NOT NULL DEFAULT 0 CHECK (naval_units >= 0),
  supplies INTEGER NOT NULL DEFAULT 100 CHECK (supplies BETWEEN 0 AND 100),
  morale INTEGER NOT NULL DEFAULT 88 CHECK (morale BETWEEN 0 AND 100),
  fatigue INTEGER NOT NULL DEFAULT 0 CHECK (fatigue BETWEEN 0 AND 100),
  health INTEGER NOT NULL DEFAULT 100 CHECK (health BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_armies_owner ON public.armies(owner_player_id);
CREATE INDEX IF NOT EXISTS idx_armies_fort ON public.armies(stationed_fort_id);

-- 7. Persistent Army Movements (no teleportation — real ETA & route metadata)
CREATE TABLE IF NOT EXISTS public.army_movements (
  movement_id TEXT PRIMARY KEY,
  army_id TEXT NOT NULL REFERENCES public.armies(army_id) ON DELETE CASCADE,
  owner_player_id TEXT NOT NULL,
  from_fort_id TEXT NOT NULL,
  to_fort_id TEXT NOT NULL,
  route_kind TEXT NOT NULL CHECK (route_kind IN ('planar_road', 'ghat_pass', 'coastal_sea_route', 'cross_country')),
  distance_km DOUBLE PRECISION NOT NULL CHECK (distance_km >= 0),
  speed_kmh DOUBLE PRECISION NOT NULL CHECK (speed_kmh > 0),
  weather_factor DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  arrives_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_transit' CHECK (status IN ('in_transit', 'arrived', 'cancelled', 'retreated'))
);
CREATE INDEX IF NOT EXISTS idx_army_movements_active ON public.army_movements(status, arrives_at);

-- 8. Empire Economy State & Immutable Ledger
CREATE TABLE IF NOT EXISTS public.empire_economy (
  faction_id TEXT PRIMARY KEY DEFAULT 'swarajya',
  treasury INTEGER NOT NULL DEFAULT 12450 CHECK (treasury >= 0),
  food INTEGER NOT NULL DEFAULT 5000 CHECK (food >= 0),
  grain INTEGER NOT NULL DEFAULT 4300 CHECK (grain >= 0),
  wood INTEGER NOT NULL DEFAULT 8200 CHECK (wood >= 0),
  stone INTEGER NOT NULL DEFAULT 5400 CHECK (stone >= 0),
  iron INTEGER NOT NULL DEFAULT 6750 CHECK (iron >= 0),
  military_supplies INTEGER NOT NULL DEFAULT 2200 CHECK (military_supplies >= 0),
  horses INTEGER NOT NULL DEFAULT 620 CHECK (horses >= 0),
  naval_supplies INTEGER NOT NULL DEFAULT 950 CHECK (naval_supplies >= 0),
  trade_goods INTEGER NOT NULL DEFAULT 1800 CHECK (trade_goods >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.empire_economy (faction_id)
VALUES ('swarajya')
ON CONFLICT (faction_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.economy_ledger (
  entry_id BIGSERIAL PRIMARY KEY,
  action_id TEXT NOT NULL UNIQUE,
  faction_id TEXT NOT NULL DEFAULT 'swarajya',
  actor_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tax', 'trade', 'recruit', 'dispatch', 'conquest_loot', 'upkeep', 'construction', 'naval')),
  resource_deltas JSONB NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_economy_ledger_time ON public.economy_ledger(created_at DESC);

-- 9. Historical & Alternate-History World Events
CREATE TABLE IF NOT EXISTS public.world_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_kind TEXT NOT NULL CHECK (event_kind IN ('historical', 'alternate_history', 'conquest', 'siege', 'army_march', 'economy', 'naval', 'intel')),
  campaign_year INTEGER NOT NULL DEFAULT 1674,
  fort_id TEXT,
  actor_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  is_verified_historical BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_world_events_time ON public.world_events(created_at DESC);

-- 10. Naval Fleet Registry
CREATE TABLE IF NOT EXISTS public.naval_vessels (
  vessel_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  vessel_class TEXT NOT NULL CHECK (vessel_class IN ('gurab', 'galbat', 'pal', 'trade_vessel')),
  faction TEXT NOT NULL DEFAULT 'swarajya',
  home_port_fort_id TEXT NOT NULL DEFAULT 'sindhudurg',
  current_fort_id TEXT NOT NULL DEFAULT 'sindhudurg',
  crew_count INTEGER NOT NULL DEFAULT 45 CHECK (crew_count >= 0),
  hull_hp INTEGER NOT NULL DEFAULT 100 CHECK (hull_hp BETWEEN 0 AND 100),
  cannons INTEGER NOT NULL DEFAULT 8 CHECK (cannons >= 0),
  status TEXT NOT NULL DEFAULT 'docked' CHECK (status IN ('docked', 'patrolling', 'sailing', 'engaged', 'repairing')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Row Level Security (strict: public read world, server service_role write)
ALTER TABLE public.world_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_sieges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fort_sovereignty_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.war_action_idempotency ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.armies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.army_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empire_economy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.economy_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.world_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.naval_vessels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_world_state" ON public.world_state;
CREATE POLICY "public_read_world_state" ON public.world_state FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_fort_sovereignty_history" ON public.fort_sovereignty_history;
CREATE POLICY "public_read_fort_sovereignty_history" ON public.fort_sovereignty_history FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_world_events" ON public.world_events;
CREATE POLICY "public_read_world_events" ON public.world_events FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_active_sieges" ON public.active_sieges;
CREATE POLICY "public_read_active_sieges" ON public.active_sieges FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_naval_vessels" ON public.naval_vessels;
CREATE POLICY "public_read_naval_vessels" ON public.naval_vessels FOR SELECT USING (TRUE);

-- All mutations & private tables (player_sessions, armies, economy_ledger, idempotency)
-- are exclusively accessible via trusted server `service_role`.
DROP POLICY IF EXISTS "service_all_world_state" ON public.world_state;
CREATE POLICY "service_all_world_state" ON public.world_state FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_player_sessions" ON public.player_sessions;
CREATE POLICY "service_all_player_sessions" ON public.player_sessions FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_active_sieges" ON public.active_sieges;
CREATE POLICY "service_all_active_sieges" ON public.active_sieges FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_fort_sov_history" ON public.fort_sovereignty_history;
CREATE POLICY "service_all_fort_sov_history" ON public.fort_sovereignty_history FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_war_idem" ON public.war_action_idempotency;
CREATE POLICY "service_all_war_idem" ON public.war_action_idempotency FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_armies" ON public.armies;
CREATE POLICY "service_all_armies" ON public.armies FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_army_movements" ON public.army_movements;
CREATE POLICY "service_all_army_movements" ON public.army_movements FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_empire_economy" ON public.empire_economy;
CREATE POLICY "service_all_empire_economy" ON public.empire_economy FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_economy_ledger" ON public.economy_ledger;
CREATE POLICY "service_all_economy_ledger" ON public.economy_ledger FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_world_events" ON public.world_events;
CREATE POLICY "service_all_world_events" ON public.world_events FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_all_naval_vessels" ON public.naval_vessels;
CREATE POLICY "service_all_naval_vessels" ON public.naval_vessels FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- 12. Atomic Transactional Fort Conquest RPC (service_role only)
CREATE OR REPLACE FUNCTION public.execute_fort_conquest(
  p_action_id TEXT,
  p_fort_id TEXT,
  p_new_controller TEXT,
  p_player_id TEXT,
  p_player_name TEXT,
  p_breach_method TEXT,
  p_new_garrison INTEGER,
  p_new_commander TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_controller TEXT;
  v_villages JSONB;
  v_event_id UUID;
BEGIN
  IF p_player_id IS NULL OR p_player_id = '' OR p_player_id = 'shivaji_ai' THEN
    RAISE EXCEPTION 'Only verified human Mavla players may capture forts.';
  END IF;

  -- Idempotency check
  IF EXISTS (SELECT 1 FROM public.war_action_idempotency WHERE action_id = p_action_id) THEN
    RAISE EXCEPTION 'duplicate_action';
  END IF;

  SELECT current_controller INTO v_prev_controller
  FROM public.forts
  WHERE id = p_fort_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'fort_not_found';
  END IF;

  UPDATE public.forts
  SET
    current_controller = p_new_controller,
    siege_phase = 'peace',
    garrison_count = GREATEST(0, p_new_garrison),
    commander_name = p_new_commander,
    last_captured_by_player_id = p_player_id,
    last_capture_action_id = p_action_id,
    capture_count = capture_count + 1,
    updated_at = NOW()
  WHERE id = p_fort_id;

  DELETE FROM public.active_sieges WHERE fort_id = p_fort_id;

  -- Village updates also handled by migration 004 trigger; capture resulting state
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'controller_faction', controller_faction,
    'morale', morale,
    'disguise_security', disguise_security
  )), '[]'::jsonb)
  INTO v_villages
  FROM public.villages
  WHERE parent_fort_id = p_fort_id;

  INSERT INTO public.fort_sovereignty_history (
    action_id, fort_id, previous_controller, new_controller,
    captured_by_player_id, captured_by_display_name, breach_method,
    garrison_after, commander_after, linked_villages_updated
  ) VALUES (
    p_action_id, p_fort_id, v_prev_controller, p_new_controller,
    p_player_id, p_player_name, p_breach_method,
    GREATEST(0, p_new_garrison), p_new_commander, v_villages
  )
  RETURNING event_id INTO v_event_id;

  INSERT INTO public.war_action_idempotency (action_id, fort_id, actor_id, action_type)
  VALUES (p_action_id, p_fort_id, p_player_id, 'hoist_bhagwa');

  RETURN jsonb_build_object(
    'event_id', v_event_id,
    'fort_id', p_fort_id,
    'previous_controller', v_prev_controller,
    'new_controller', p_new_controller,
    'villages', v_villages
  );
END;
$$;

REVOKE ALL ON FUNCTION public.execute_fort_conquest(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_fort_conquest(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO service_role;
