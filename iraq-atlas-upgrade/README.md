# Digital Civic Link — Iraq Atlas UI upgrade

## Files in this package

1. `src/components/OfficesMap.tsx` — complete replacement for the existing map component.
2. `src/iraq-atlas-premium.css` — premium visual overrides scoped to the offices directory.
3. `INSTALL-AR.md` — Arabic installation steps and verification checklist.

## Important scope note

This package preserves the existing `OfficesMap` props and `MapPin` type so the existing `/offices` route can continue to use the component. It does not change Supabase queries, office/candidate data models, route state, selection IDs, details cards, or permissions.

The map uses a simplified Iraq silhouette as a visual mask and geographic bounds. It is intended for visual framing, not as an official/legal border representation. Use an approved detailed GeoJSON for precise national or governorate boundaries.
