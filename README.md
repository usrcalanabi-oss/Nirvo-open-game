# Deadwood Outpost — Zombie Survival World

Standalone terrain-first branch for the new zombie survival game.

## Terrain pass 01
- Reuses the mountain-world direction from the earlier 3D terrain work, but removes the dam/reservoir infrastructure and all roads.
- Expands the landform into a continuous mountainous region with layered ridgelines, peaks, valleys and rocky high elevations.
- Adds dense procedural instanced broadleaf forest, palms and bamboo.
- Includes PBR-style procedural surface maps, a small natural highland reflection pool, emissive bloom, stylised volumetric sun shafts and colour grading.
- The start screen explicitly lists the rendering features before entering the world.
- Zombies, women/female survivors, houses and gameplay systems are intentionally deferred until terrain approval.

## Controls
- Drag: rotate view
- W/A/S/D: move the camera target
- Scroll: zoom

## Run
```bash
npm install
npm run dev
```
