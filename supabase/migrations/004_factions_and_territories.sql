-- =============================================================================
-- Migration 004: Historical Factions, Forts, Villages, Territory Links & Audit
-- Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
--
-- Security & Design Rules:
-- - Every fort, village (gaav), and strategic outpost stores its live
--   `controller_faction` matching real 17th-century factions.
-- - Public players may read world state (SELECT).
-- - Fort ownership (`forts.current_controller`) can ONLY mutate through the
--   authoritative server-side `service_role` after verified human Mavla players
--   complete the full siege loop (`start_siege` -> breach -> clear -> `hoist_bhagwa`).
-- - Immutable `fort_capture_audit` trigger records every player-driven flip.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.factions (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  display_name_mr TEXT,
  banner_name TEXT NOT NULL,
  hex_color TEXT NOT NULL,
  trim_hex TEXT NOT NULL DEFAULT '#f2c87e',
  is_playable_player_faction BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.factions (id, display_name, display_name_mr, banner_name, hex_color, trim_hex, is_playable_player_faction)
VALUES
  ('swarajya', 'Maratha Swarajya', 'मराठा स्वराज्य', 'Bhagwa Dhwaj', '#e67e22', '#f7c85c', TRUE),
  ('mughal', 'Mughal Empire', 'मुघल साम्राज्य', 'Imperial Alam', '#2e7d32', '#d4af37', FALSE),
  ('adilshahi', 'Adilshahi Sultanate', 'आदिलशाही', 'Bijapur Standard', '#b71c1c', '#e5b84b', FALSE),
  ('qutb_shahi', 'Qutb Shahi Sultanate', 'कुतुबशाही', 'Golconda Banner', '#c79a26', '#f4e095', FALSE),
  ('siddis', 'Siddis of Janjira', 'जंजिऱ्याचे सिद्दी', 'Janjira Coastal Standard', '#2b2b30', '#b8392e', FALSE),
  ('portuguese', 'Portuguese Estado', 'पोर्तुगीज', 'Estado Standard', '#1b4f72', '#d9534f', FALSE),
  ('english', 'English Factory', 'इंग्रज वखार', 'Company Flag', '#4a5568', '#cbd5e0', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.forts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_mr TEXT NOT NULL,
  fort_type TEXT NOT NULL CHECK (fort_type IN ('giri_durg', 'jala_durg', 'bhui_kot', 'coastal_fort')),
  biome TEXT NOT NULL,
  region TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL,
  elevation_m INTEGER NOT NULL,
  current_controller TEXT NOT NULL REFERENCES public.factions(id),
  siege_phase TEXT NOT NULL DEFAULT 'peace' CHECK (siege_phase IN ('peace', 'siege_declared', 'outer_breach', 'garrison_cleared')),
  defence_strength INTEGER NOT NULL DEFAULT 100 CHECK (defence_strength BETWEEN 10 AND 500),
  garrison_count INTEGER NOT NULL DEFAULT 250 CHECK (garrison_count >= 0),
  supplies INTEGER NOT NULL DEFAULT 100 CHECK (supplies >= 0),
  commander_name TEXT NOT NULL,
  historical_year INTEGER,
  last_captured_by_player_id TEXT,
  last_capture_action_id TEXT,
  capture_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.villages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_fort_id TEXT NOT NULL REFERENCES public.forts(id) ON DELETE CASCADE,
  biome TEXT NOT NULL,
  controller_faction TEXT NOT NULL REFERENCES public.factions(id),
  morale INTEGER NOT NULL DEFAULT 75 CHECK (morale BETWEEN 0 AND 100),
  tax_income_monthly INTEGER NOT NULL DEFAULT 120 CHECK (tax_income_monthly >= 0),
  disguise_security INTEGER NOT NULL DEFAULT 50 CHECK (disguise_security BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.territory_links (
  id TEXT PRIMARY KEY,
  from_fort_id TEXT NOT NULL REFERENCES public.forts(id) ON DELETE CASCADE,
  to_fort_id TEXT NOT NULL REFERENCES public.forts(id) ON DELETE CASCADE,
  link_kind TEXT NOT NULL CHECK (link_kind IN ('planar_road', 'ghat_pass', 'coastal_sea_route', 'river_crossing')),
  pass_name TEXT,
  width_m INTEGER,
  allow_bailgadi BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.fort_capture_audit (
  audit_id BIGSERIAL PRIMARY KEY,
  fort_id TEXT NOT NULL REFERENCES public.forts(id),
  previous_controller TEXT NOT NULL REFERENCES public.factions(id),
  new_controller TEXT NOT NULL REFERENCES public.factions(id),
  captured_by_player_id TEXT NOT NULL,
  action_id TEXT,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast regional sovereignty & audit lookups
CREATE INDEX IF NOT EXISTS idx_forts_controller ON public.forts(current_controller);
CREATE INDEX IF NOT EXISTS idx_villages_parent_fort ON public.villages(parent_fort_id);
CREATE INDEX IF NOT EXISTS idx_fort_capture_audit_fort_time ON public.fort_capture_audit(fort_id, captured_at DESC);

-- Audit trigger + automatic village sovereignty propagation
CREATE OR REPLACE FUNCTION public.handle_fort_controller_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NEW.current_controller IS DISTINCT FROM OLD.current_controller THEN
    IF NEW.last_captured_by_player_id IS NULL OR NEW.last_captured_by_player_id = 'shivaji_ai' THEN
      RAISE EXCEPTION 'Only verified human Mavla players may change fort ownership.';
    END IF;

    INSERT INTO public.fort_capture_audit (
      fort_id,
      previous_controller,
      new_controller,
      captured_by_player_id,
      action_id
    ) VALUES (
      NEW.id,
      OLD.current_controller,
      NEW.current_controller,
      NEW.last_captured_by_player_id,
      NEW.last_capture_action_id
    );

    -- Propagate sovereignty, morale, and disguise security to connected villages
    UPDATE public.villages
    SET
      controller_faction = NEW.current_controller,
      morale = CASE WHEN NEW.current_controller = 'swarajya' THEN LEAST(100, morale + 18) ELSE GREATEST(20, morale - 10) END,
      disguise_security = CASE WHEN NEW.current_controller = 'swarajya' THEN LEAST(100, disguise_security + 25) ELSE GREATEST(20, disguise_security - 15) END,
      updated_at = NOW()
    WHERE parent_fort_id = NEW.id;
  END IF;

  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fort_controller_change ON public.forts;
CREATE TRIGGER trg_fort_controller_change
BEFORE UPDATE ON public.forts
FOR EACH ROW
EXECUTE FUNCTION public.handle_fort_controller_change();

-- Row Level Security
ALTER TABLE public.factions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.territory_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fort_capture_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_factions" ON public.factions;
CREATE POLICY "public_read_factions" ON public.factions FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_forts" ON public.forts;
CREATE POLICY "public_read_forts" ON public.forts FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_villages" ON public.villages;
CREATE POLICY "public_read_villages" ON public.villages FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_territory_links" ON public.territory_links;
CREATE POLICY "public_read_territory_links" ON public.territory_links FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "public_read_fort_capture_audit" ON public.fort_capture_audit;
CREATE POLICY "public_read_fort_capture_audit" ON public.fort_capture_audit FOR SELECT USING (TRUE);

-- Mutations are restricted exclusively to server-side service_role (no anon/client direct updates)
DROP POLICY IF EXISTS "service_write_forts" ON public.forts;
CREATE POLICY "service_write_forts" ON public.forts
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_write_villages" ON public.villages;
CREATE POLICY "service_write_villages" ON public.villages
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
