# Level Design: Procedural and Custom Levels

Every run is built from a **layout** stored in the active level profile
(`levelProfiles[id].data.layout`, schema v2 in `js/ProfileSchemas.js`). There is
one runtime format, **segments**, and two ways to make them: the seeded
procedural generator, or hand-authoring in the Level Studio. A generated level
can be **baked** into segments and then edited by hand.

## Modules (`js/level/`)

All of these are free of DOM access; only `ChunkPlacer.js` imports `Config` and
the entity factory. The rest can be used from Node scripts and Jest.

| Module | Role |
| --- | --- |
| `SeededRandom.js` | mulberry32 RNG, `normalizeSeed` (numbers or text), `fork(label)` for independent streams, `createRunStreams(seed)` |
| `LevelEntities.js` | What can be placed: `PLACEABLE_TYPES`, `normalizePlacement`, `chunkSpan`. Shared by patterns.json validation, layouts, the generator, the studio and `scripts/pattern-config-checker.js` |
| `LevelLayout.js` | Layout schema, defaults, `GENERATOR_FIELDS` (with clamps) and `validateLayout(raw, { knownChunks })` |
| `LevelGenerator.js` | Seeded, endless stream of segments. Gaps shrink from `gapMax` to `gapMin` over `rampDistance`, divided by `density`; never below `MIN_FAIR_GAP`. Patterns follow the stage active at that distance unless `patternPool` is set |
| `LevelTrack.js` | Plays segments by world distance: `due(horizon)`. Handles `afterEnd` (`endless`, `loop`, `procedural`) |
| `LevelRun.js` | `createLevelRun(layout, content, seedOverride)` builds seed + streams + track; `bakeProceduralSegments()` |
| `ChunkPlacer.js` | Turns placements into entities (`placeEntities`, `rollStageHazard`, `resolveItem`). Used by `HazardSpawner` and `TrackSpawner` |

## Layout format

```json
{
  "mode": "custom",
  "seed": 1105637618,
  "generator": { "density": 1.0, "startDistance": 2200, "gapMin": 420, "gapMax": 950,
                 "rampDistance": 30000, "patternChance": 0.35, "platformChance": 0.3, "itemChance": 0.25 },
  "patternPool": [],
  "segments": [
    { "at": 2200, "chunk": "staircase" },
    { "at": 3400, "entities": [{ "type": "hazard", "dx": 0 }, { "type": "item", "dx": 10, "dy": -180 }] }
  ],
  "afterEnd": "procedural"
}
```

- `mode`: `endless` (classic random spawners), `procedural` (generator), `custom` (segments).
- `seed`: `null` = new seed each run. Text seeds are hashed. Every mode is seeded, so a fixed seed makes even endless runs repeat.
- `at`: world distance in px (the same unit as `LevelSystem.distance`). A segment is spawned once `distance + spawnX >= at`, at screen x `at - distance`, so authored spacing is exact at any speed.
- Placements: `{ type, dx, dy?, width?, height?, itemId? }`, same as patterns.json. `hazard` is rolled from the current stage's `hazards` table.
- Keep the first segment at or beyond about 2200: earlier segments spawn during the safe-start runway (`Config.SAFE_START`).

## Runtime flow

1. `LevelSystem._startRun()` (on construction and every `reset()`) calls `createLevelRun` with the active profile's layout, `Config.PATTERNS`, `Config.STAGES` and `DISTANCE_PER_LEVEL`, then emits `LEVEL_RUN_STARTED` with `getRunInfo()` (`{ mode, seed, trackActive }`).
2. `SpawnManager` passes `level.run.streams` to spawners as `context.rng`: `hazard`, `platform`, `item`, `cloud` and `track` streams are independent, so cloud timing never changes the hazard sequence.
3. `TrackSpawner` (registered first) places due segments. Each segment's random rolls use `streams.track.fork('segment:<sequence>')`, so the same seed always builds the same level.
4. While the track has segments, `getSpawnSettings()` returns `classicHazards: false` and `classicPlatforms: false`, and the classic `HazardSpawner`/`PlatformSpawner` stand down. Items and clouds keep spawning.
5. `LevelSystem.setSeedOverride(seed)` forces the seed of later runs, for replays and tests.

## Authoring in the Level Studio (`level-customize.html`)

- **Level Layout**: choose Endless, Procedural or Custom.
- **Seed**: type a number or word, roll a new one, or clear it (random each run).
- **Generator** (procedural): density, pattern, platform and item chance.
- **Bake into a custom level**: copies the previewed procedural level (first 16,000 px) into segments and pins its seed.
- **Segments** (custom): add a quick chunk or a pattern after a gap, edit each segment's distance, remove segments, and choose what happens after the last one.
- **Level track** minimap: hazards on the ground line, platforms at their height, items in gold, level boundaries as ticks.

Code: `js/level-studio/LayoutEditor.js` (panel) and `js/level-studio/TrackPreview.js` (minimap).

## Extending

- **New placeable entity**: register it in `EntityFactory`, add its type to `LevelEntities.js` (and `DEFAULT_FOOTPRINT`), handle it in `ChunkPlacer.placeEntities` if it needs special construction, and give it a minimap marker in `TrackPreview`.
- **New quick chunk**: add it to `QUICK_CHUNKS` in `LayoutEditor.js`, or add a named pattern to `js/config/patterns.json` (available to the studio, the generator and endless mode).
- **New generator knob**: add it to `GENERATOR_FIELDS` (default + clamp), read it in `LevelGenerator`, and add a `data-generator-field` slider to the studio.
