-- Farm supplies beside livestock and feed (Phase 1): fodder, manure and
-- compost, and farm equipment. Run once by `npm run db:setup` (when no
-- manure or equipment category exists yet). Everything here is then managed
-- in Admin > Categories & Purposes, so it is never re-added after edits.
--
-- Like feed, they reuse the animals table (kind = 'feed', 'manure' or
-- 'equipment') and their kinds reuse categories, so the listings work exactly
-- like livestock listings (photos, price, Buy Now, orders, transport).

INSERT IGNORE INTO animals (name, description, kind, sort_order) VALUES
  ('Hay & Fodder', 'Hay bales, silage, mineral licks and feed ingredients.', 'feed', 109),
  ('Cattle Manure', 'Composted and fresh cattle manure, bagged or in bulk.', 'manure', 201),
  ('Poultry Manure', 'Chicken manure, bagged or in bulk.', 'manure', 202),
  ('Organic Compost', 'Bagged and bulk organic compost.', 'manure', 203),
  ('Feed Processing', 'Chaff cutters, feed mixers and hammer mills.', 'equipment', 301),
  ('Tractors & Trailers', 'Tractors, trailers and implements.', 'equipment', 302),
  ('Pumps & Irrigation', 'Water pumps and irrigation equipment.', 'equipment', 303);

INSERT IGNORE INTO categories (animal_id, name, description, sort_order)
SELECT a.id, s.name, s.description, s.sort_order FROM animals a
JOIN (
  SELECT 'Hay & Fodder' AS animal, 'Hay Bales' AS name, 'Square and round bales.' AS description, 1 AS sort_order
  UNION ALL SELECT 'Hay & Fodder', 'Silage', 'Maize and grass silage.', 2
  UNION ALL SELECT 'Hay & Fodder', 'Mineral Licks & Blocks', 'Salt and mineral licks.', 3
  UNION ALL SELECT 'Hay & Fodder', 'Feed Ingredients', 'Maize bran, soya cake, cottonseed cake and more.', 4

  UNION ALL SELECT 'Cattle Manure', 'Composted', 'Composted cattle manure.', 1
  UNION ALL SELECT 'Cattle Manure', 'Fresh / Bulk', 'Fresh cattle manure for collection or delivery.', 2
  UNION ALL SELECT 'Poultry Manure', 'Bagged', 'Bagged poultry manure.', 1
  UNION ALL SELECT 'Poultry Manure', 'Bulk', 'Poultry manure by the tonne or truck load.', 2
  UNION ALL SELECT 'Organic Compost', 'Bagged Compost', 'Organic compost in bags.', 1
  UNION ALL SELECT 'Organic Compost', 'Bulk Compost', 'Organic compost by the tonne or truck load.', 2

  UNION ALL SELECT 'Feed Processing', 'Chaff Cutters', 'Chaff cutters for fodder.', 1
  UNION ALL SELECT 'Feed Processing', 'Feed Mixers', 'Feed mixers.', 2
  UNION ALL SELECT 'Feed Processing', 'Hammer Mills', 'Hammer mills.', 3
  UNION ALL SELECT 'Tractors & Trailers', 'Tractors', 'Tractors.', 1
  UNION ALL SELECT 'Tractors & Trailers', 'Trailers', 'Farm trailers.', 2
  UNION ALL SELECT 'Tractors & Trailers', 'Implements', 'Ploughs, harrows, planters and more.', 3
  UNION ALL SELECT 'Pumps & Irrigation', 'Water Pumps', 'Petrol, diesel, electric and solar pumps.', 1
  UNION ALL SELECT 'Pumps & Irrigation', 'Irrigation Equipment', 'Sprinklers, drip kits and pipes.', 2
) s ON s.animal = a.name;
