-- Example data for local development (generated from backend/app/seed.py and rules.py).
-- EXAMPLE VALUES ONLY: prices (T02), dimension rules (T03) and materials/catalog (T05) are not decided.
-- No users or secrets here: create the admin through Supabase Auth, then set profiles.role = 'admin'.

insert into public.rule_sets (kind, version, data) values
  ('constraints', 1, '{"example":true,"width":[600,4000],"height":[1800,2800],"depth":[350,700],"cell_width":[300,1000],"panel":18,"rail_min_depth":550,"drawer_min_cell_width":450,"drawer_height":200,"hang_height":1000,"shelf_gap":250,"sliding_panel_max":1000,"max_walls_walkin":3,"max_count":8}'::jsonb),
  ('pricing', 1, '{"example":true,"currency":"ILS","body_per_m2":1400,"material_pct":{"oak":125,"walnut":140,"ash":110,"white":100},"door":{"hinged":350,"sliding":900,"none":0},"mirror":650,"handle":{"bar":60,"knob":45,"push":90},"shelf":110,"drawer":380,"rail":90}'::jsonb);

insert into public.materials (code, name, color, edge, sort) values
  ('oak', 'אלון טבעי', '#d8ab75', '#a87842', 1),
  ('walnut', 'אגוז', '#7d5236', '#4a2d19', 2),
  ('ash', 'אפר בהיר', '#f0e5d2', '#c9b48f', 3),
  ('white', 'לבן מט', '#f8f7f4', '#d6d3cc', 4);

insert into public.catalog_models (category, title, description, template, fixed_price, sort) values
  ('wardrobe', 'נורדי 3 דלתות', 'ארון ציר משולב: תלייה, מדפים ומגירות.', '{"category":"wardrobe","height":2400,"depth":600,"walls":[{"width":1800,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2}]}],"material":"oak","doors":"hinged","mirror":false,"handle":"bar","model_id":null}'::jsonb, 9800, 1),
  ('wardrobe', 'הזזה מראה', 'ארון הזזה רחב עם דלת מראה באמצע.', '{"category":"wardrobe","height":2500,"depth":650,"walls":[{"width":2400,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2},{"kind":"combo","shelves":1,"drawers":2}]}],"material":"white","doors":"sliding","mirror":true,"handle":"bar","model_id":null}'::jsonb, 12900, 2),
  ('wardrobe', 'מדפים פתוחים', 'ארון מדפים פתוח, בלי דלתות.', '{"category":"wardrobe","height":2200,"depth":400,"walls":[{"width":1200,"cells":[{"kind":"shelves","shelves":6,"drawers":0},{"kind":"shelves","shelves":6,"drawers":0}]}],"material":"ash","doors":"none","mirror":false,"handle":"bar","model_id":null}'::jsonb, 5400, 3),
  ('wardrobe', 'אגוז קלאסי', 'ארון ציר מאגוז, בעיקר תלייה.', '{"category":"wardrobe","height":2600,"depth":600,"walls":[{"width":2000,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"hang","shelves":1,"drawers":0}]}],"material":"walnut","doors":"hinged","mirror":false,"handle":"bar","model_id":null}'::jsonb, 13600, 4),
  ('walkin', 'חדר ארונות L', 'שני קירות פתוחים בצורת L.', '{"category":"walkin","height":2500,"depth":600,"walls":[{"width":2400,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2},{"kind":"combo","shelves":1,"drawers":2}]},{"width":2400,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2},{"kind":"combo","shelves":1,"drawers":2}]}],"material":"oak","doors":"none","mirror":false,"handle":"bar","model_id":null}'::jsonb, 17900, 5),
  ('walkin', 'חדר ארונות U', 'שלושה קירות: תלייה, מדפים ומגירות.', '{"category":"walkin","height":2500,"depth":600,"walls":[{"width":2000,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2}]},{"width":2000,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2}]},{"width":2000,"cells":[{"kind":"hang","shelves":1,"drawers":0},{"kind":"shelves","shelves":4,"drawers":2}]}],"material":"white","doors":"none","mirror":false,"handle":"bar","model_id":null}'::jsonb, null, 6);
