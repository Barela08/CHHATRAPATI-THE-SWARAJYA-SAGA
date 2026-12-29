-- =============================================================================
-- Migration 007: Military Spoils, Treasure Vaults, Warehouses & Destructibles
-- Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
--
-- Preserves 004, 005, and 006 migrations.
-- Design Rules:
--   - Civilian homes are NOT valid loot targets (strict source_kind check).
--   - Co-op loot splits fairly across squad participants with immutable audit log.
--   - Destructible siege gates/barricades are separate from protected landmarks.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.loot_catalog (
  item_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('coin', 'jewellery', 'textile', 'spice', 'military_supply', 'weapon', 'historical_relic')),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('military_spoil', 'fort_treasury', 'naval_prize', 'campaign_reward')),
  weight_kg NUMERIC(6,2) NOT NULL CHECK (weight_kg >= 0),
  base_value_money INTEGER NOT NULL CHECK (base_value_money >= 0),
  historical_context TEXT NOT NULL
);

INSERT INTO public.loot_catalog (item_key, name, category, source_kind, weight_kg, base_value_money, historical_context)
VALUES
  ('swarajya_hon', 'Gold Hon Coin (Shivrai Hon)', 'coin', 'fort_treasury', 0.01, 65, 'Gold coinage minted under Swarajya administration following the 1674 coronation.'),
  ('silver_rupee', 'Deccani Silver Rupee / Larin', 'coin', 'military_spoil', 0.02, 22, 'Standard 17th-century silver trade currency circulating across Konkan and Deccan.'),
  ('zari_textile', 'Royal Paithani / Zari Silk Bolt', 'textile', 'naval_prize', 2.40, 140, 'High-value woven silk carried on coastal trade vessels and royal treasuries.'),
  ('spice_chest', 'Malabar Pepper & Cardamom Chest', 'spice', 'naval_prize', 6.50, 180, 'Prized maritime trade cargo along the Arabian Sea ports.'),
  ('powder_keg', 'Black Powder Supply Keg', 'military_supply', 'military_spoil', 8.00, 95, 'Gunpowder stored in fortified magazines for matchlocks and iron cannons.'),
  ('cannon_shot', 'Cast-Iron Cannonball Crate', 'military_supply', 'military_spoil', 12.00, 110, 'Artillery ammunition captured from enemy bastions.'),
  ('forged_talwar', 'Deccani Steel Talwar', 'weapon', 'military_spoil', 1.35, 160, 'Curved Maratha-era steel blade balanced for close-quarters and mounted combat.'),
  ('pearl_necklace', 'Konkan Pearl Ornament', 'jewellery', 'fort_treasury', 0.15, 290, 'Treasury heirloom recorded only in captured military strongholds — never civilian homes.')
ON CONFLICT (item_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.warehouse_storage (
  storage_id TEXT PRIMARY KEY,
  storage_kind TEXT NOT NULL CHECK (storage_kind IN ('personal', 'group_party', 'fort_warehouse')),
  owner_id TEXT NOT NULL,
  max_weight_kg NUMERIC(8,2) NOT NULL DEFAULT 250.00,
  items_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loot_distribution_log (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fort_id TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('military_spoil', 'fort_treasury', 'naval_prize', 'campaign_reward')),
  total_money INTEGER NOT NULL DEFAULT 0,
  items_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  shares_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  distributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fort_destructibles (
  structure_id TEXT PRIMARY KEY,
  fort_id TEXT NOT NULL,
  label TEXT NOT NULL,
  structure_kind TEXT NOT NULL CHECK (structure_kind IN ('outer_gate', 'barricade', 'bastion_parapet', 'supply_door')),
  hp INTEGER NOT NULL CHECK (hp >= 0),
  max_hp INTEGER NOT NULL CHECK (max_hp > 0),
  is_destroyed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.loot_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_storage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loot_distribution_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fort_destructibles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_loot_catalog" ON public.loot_catalog;
CREATE POLICY "public_read_loot_catalog" ON public.loot_catalog FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "public_read_fort_destructibles" ON public.fort_destructibles;
CREATE POLICY "public_read_fort_destructibles" ON public.fort_destructibles FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "public_read_loot_distribution_log" ON public.loot_distribution_log;
CREATE POLICY "public_read_loot_distribution_log" ON public.loot_distribution_log FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "service_all_warehouse_storage" ON public.warehouse_storage;
CREATE POLICY "service_all_warehouse_storage" ON public.warehouse_storage FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_loot_distribution_log" ON public.loot_distribution_log;
CREATE POLICY "service_all_loot_distribution_log" ON public.loot_distribution_log FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
DROP POLICY IF EXISTS "service_all_fort_destructibles" ON public.fort_destructibles;
CREATE POLICY "service_all_fort_destructibles" ON public.fort_destructibles FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
