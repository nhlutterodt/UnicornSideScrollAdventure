# Level Design: Procedural, Custom and Campaign Levels

Every run is built from a **layout** stored in the active level profile
(`levelProfiles[id].data.layout`, schema v2 in `js/ProfileSchemas.js`). There is
one runtime format, **segments**, and two ways to make them: the seeded
procedural generator, or hand-authoring in the Level Studio. A generated level
can be **baked** into segments and then edited by hand. The ten curated
**campaign levels** (`js/level/Campaign.js`) are built from the same segments.

A level is made of **layers** (`LEVEL_LAYERS` in `LevelEntities.js`), and every
level is checked by a **playability solver** before it reaches a player:

| Layer | Placements | Notes |
| --- | --- | --- |
| terrain | `platform`, `crumbling_platform`, `jump_pad` | |
| hazards | `hazard` (stage-rolled), `obstacle`, `ice_spike`, `lava_geyser`, `neon_barrier` | Every one costs a life on contact |
| destructibles | `breakable` | Hurts like a hazard; a laser, a roar or an invincible charge smashes it for points and star bits |
| pickups | `item` | `itemId: "star_bit"` for score trails; omit `itemId` for a random power-up |
| bonus | `bonus_portal` | Opens a bonus room |
| weather | layout `weather` fronts (not a placement) | Changes gravity and visibility over a stretch of distance |

## Modules (`js/level/`)

All of these are free of DOM access; only `ChunkPlacer.js` imports `Config` and
the entity factory. The rest can be used from Node scripts and Jest.

| Module | Role |
| --- | --- |
| `SeededRandom.js` | mulberry32 RNG, `normalizeSeed` (numbers or text), `fork(label)` for independent streams, `createRunStreams(seed)` |
| `LevelEntities.js` | What can be placed: `PLACEABLE_TYPES`, `LEVEL_LAYERS`/`layerOf`, `HAZARD_SIZE`, `normalizePlacement`, `chunkSpan`. Shared by patterns.json validation, layouts, the generator, the solver, the studio and `scripts/pattern-config-checker.js` |
| `LevelLayout.js` | Layout schema, defaults, `GENERATOR_FIELDS` (with clamps) and `validateLayout(raw, { knownChunks })` |
| `LevelGenerator.js` | Seeded, endless stream of segments, composed layer by layer and **checked for playability as it is built** (see below). Gaps shrink from `gapMax` to `gapMin` over `rampDistance`, divided by `density`; never below `MIN_FAIR_GAP`. Patterns follow the stage active at that distance unless `patternPool` is set. Also rolls the weather fronts (`weatherIdAt`, `frontsUntil`) |
| `Playability.js` | The solver: `checkPlayable()`, `PlayabilityRunner`, and the two speed models `ProgressionEnv` (normal runs) and `FixedEnv` (campaign levels) |
| `Weather.js` | Weather types and what they do, front validation, `frontAt`, `applyWeather` |
| `Campaign.js` | The ten curated levels and `buildCampaignLayout()` |
| `LevelQA.js` | `qaCampaignLevel()`, `qaLayout()`, `layerCounts()`: run the solver at every difficulty preset |
| `LevelTrack.js` | Plays segments by world distance: `due(horizon)`. Handles `afterEnd` (`endless`, `loop`, `procedural`) |
| `LevelRun.js` | `createLevelRun(layout, content, seedOverride)` builds seed + streams + track + `weatherAt(distance)` + `finishAt`; `bakeProceduralSegments()` (segments and their weather) |
| `ChunkPlacer.js` | Turns placements into entities (`placeEntities`, `rollStageHazard`, `resolveItem`). Used by `HazardSpawner` and `TrackSpawner` |

## Layout format

```json
{
  "mode": "custom",
  "seed": 1105637618,
  "generator": { "density": 1.0, "startDistance": 2200, "gapMin": 420, "gapMax": 950,
                 "rampDistance": 30000, "patternChance": 0.35, "platformChance": 0.3, "itemChance": 0.25,
                 "breakableChance": 0.18, "starChance": 0.45, "bonusChance": 0.2, "weatherChance": 0.6 },
  "patternPool": [],
  "segments": [
    { "at": 2200, "chunk": "staircase" },
    { "at": 3400, "entities": [{ "type": "hazard", "dx": 0 }, { "type": "item", "dx": 10, "dy": -180 }] }
  ],
  "weather": [{ "at": 6000, "length": 2400, "type": "updraft" }],
  "finishAt": null,
  "afterEnd": "procedural"
}
```

- `mode`: `endless` (classic random spawners), `procedural` (generator), `custom` (segments).
- `seed`: `null` = new seed each run. Text seeds are hashed. Every mode is seeded, so a fixed seed makes even endless runs repeat.
- `at`: world distance in px (the same unit as `LevelSystem.distance`). A segment is spawned once `distance + spawnX >= at`, at screen x `at - distance`, so authored spacing is exact at any speed.
- Placements: `{ type, dx, dy?, width?, height?, itemId? }`, same as patterns.json. `hazard` is rolled from the current stage's `hazards` table.
- Keep the first segment at or beyond about 2200: earlier segments spawn during the safe-start runway (`Config.SAFE_START`).
- `weather`: fronts `{ at, length, type }` by world distance. Types (`Weather.js`): `breeze`, `updraft`, `snow` (lighter gravity), `rain`, `storm` (heavier; storm adds lightning), `fog` (hides the right of the screen). A procedural level rolls its own fronts from each stage's `weather` pool in `stages.json`, at `generator.weatherChance`. Authored fronts win: a rolled front that would overlap one is dropped, and the generator checks its segments in the resulting weather.
- `finishAt`: a distance at which the level is beaten (`null` = no finish line). Campaign levels set it; the Level Studio has no control for it yet.

## Playability: how levels are kept beatable

`Playability.js` is a small model of the real game: it steps the player's
physics and the collision rules frame by frame (same order as `Player.update`
and `CollisionSystem.resolve`) and tracks **every** state the player could be
in, pressing jump or not on each frame. A level is playable when at least one
state survives to the end.

- It is deliberately stricter than the game: hazards are widened by 0.05 s of travel on each side and raised by 6 px, a generic `hazard` is treated as the worst hazard that stage can roll, and coyote time, jump buffering, extra lives and power-ups are ignored. A level that passes has room for a human.
- It models speed exactly as `LevelSystem` does (level-ups, the eased ramp, the difficulty presets), stage gravity and bounciness, weather, platforms, crumbling platforms and jump pads.
- `Playability.test.js` pins its constants to `Config` and to the entity classes, so a physics change that is not mirrored in the solver fails a test.
- **The generator** keeps one solver per difficulty preset and tests each candidate segment on a clone. A rejected candidate is re-rolled (up to 8 tries: more room, then a plain single hazard, then a pickup-only rest), so a generated level is playable at easy, normal and hard by construction. `generator.rejected` counts re-rolls. Cost: about 1 ms per segment.
- **Stage pattern pools** (`eligiblePatterns` in `stages.json`) only list patterns the solver passes at the first and last level of that stage at every preset. `Campaign.test.js` enforces it, which also protects classic endless mode, where patterns are not checked at run time.
- **Not modelled**: Level Studio stage-1 overrides (bouncy surface, low-gravity sky), bonus rooms (they only remove hazards), and classic endless mode's random single hazards.
- Seeds from before this change generate different levels now (the generator composes more layers and re-rolls unfair segments). Baked and hand-authored levels are unchanged.

To check a layout by hand: `qaLayout(layout, { patterns, stages })` or, for a campaign level, `qaCampaignLevel(level, { patterns, stages })` from `LevelQA.js` (both run in Node).

## Campaign: ten levels to beat

`play.html?level=N` plays curated level N (`CAMPAIGN_LEVELS` in `Campaign.js`).
Each level pins a stage by name (its look, hazards, gravity), a speed range
`[start, end]` eased over the level's length, and a `track` of `[gap, piece]`
steps, where a piece is a pattern name, a list of placements, or
`front(type, length)` to start weather there. The first piece goes at
`campaignStart(level)`: 1600 px, or further for a fast level, so nothing arrives
during the safe-start countdown at any difficulty. `buildCampaignLayout()` turns
that into a normal custom layout with a `finishAt`.

- In campaign mode `LevelSystem` does no level-ups or stage changes; speed comes from `fixedSpeedAt()` (the same function the QA uses) times the difficulty preset.
- Reaching `finishAt` emits `LEVEL_FINISHED`; `Game.levelComplete()` switches to the `LEVEL_COMPLETE` state, saves progress (`CampaignProgress`, storage key `campaign_progress`) and shows the next level. Level N+1 unlocks when level N is beaten; a locked `?level=` falls back to the endless run.
- The start screen lists the levels (`LevelHud`); `play.html` with no parameter is the endless/profile run as before.
- **Every campaign level must pass `qaCampaignLevel()` at easy, normal and hard.** `Campaign.test.js` fails otherwise, so an impossible level cannot be merged. Weather is load-bearing: levels 6 and 8 have walls that can only be cleared inside the updraft they stand in (with the weather removed the solver finds no way through, at any difficulty), and a test proves that for level 6.

To edit or add a level: change its `track`, then run `npm run test:unit`. If QA reports `blockedAt`, widen the gap before that distance or lower the obstacle.

## Bonus rooms and destruction

- **Bonus room**: touching a `bonus_portal` emits `BONUS_PORTAL_ENTERED`; `LevelSystem.enterBonusRoom()` sets `level.bonus = { until }` and `hazardFreeUntil` (`Config.BONUS_ROOM`). `BonusSpawner` clears hazards on screen and lays a wave of star bits plus one reward; `TrackSpawner` drops the hazards, destructibles and bonus layers of segments inside the room; classic hazards stand down.
- **Destruction**: a `Breakable` only emits `ENVIRONMENT_DESTROYED`; `DestructionSystem` adds points (`SCORE_BONUS`), sparks and star-bit loot (`Config.DESTRUCTION`).
- **Star bits** are the `score` item type: they float where placed (`float: true`) and never appear in random item rolls (`randomSpawn: false`).

## Runtime flow

1. `LevelSystem._startRun()` (on construction and every `reset()`) calls `createLevelRun` with the campaign level's layout or the active profile's layout, `Config.PATTERNS`, `Config.STAGES`, `DISTANCE_PER_LEVEL` and the speed progression, then emits `LEVEL_RUN_STARTED` with `getRunInfo()` (`{ mode, seed, trackActive, campaign, finishAt }`).
2. `SpawnManager` passes `level.run.streams` to spawners as `context.rng`: `hazard`, `platform`, `item`, `cloud` and `track` streams are independent, so cloud timing never changes the hazard sequence.
3. `TrackSpawner` (registered first) places due segments. Each segment's random rolls use `streams.track.fork('segment:<sequence>')`, so the same seed always builds the same level.
4. While the track has segments, `getSpawnSettings()` returns `classicHazards: false` and `classicPlatforms: false`, and the classic `HazardSpawner`/`PlatformSpawner` stand down. Items and clouds keep spawning.
5. `LevelSystem.setSeedOverride(seed)` forces the seed of later runs, for replays and tests.
6. Each frame `LevelSystem.update()` reads `run.weatherAt(distance)`; on a change it rebuilds `worldModifiers` (stage modifiers + weather) and emits `WEATHER_CHANGED`. `WeatherSystem` draws the weather over the world (`RenderSystem.overlay`) and `LevelHud` shows a banner. Fog never hides anything closer than 0.9 s of travel (`WeatherSystem.fogStart`).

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
- **New generator knob**: add it to `GENERATOR_FIELDS` (default + clamp), read it in `LevelGenerator`, and add a `data-generator-field` slider to the studio. (`breakableChance`, `starChance`, `bonusChance` and `weatherChance` have no slider yet.)
- **New placeable entity that can block or carry the player**: also teach the solver about it in `placementBoxes()` and `PlayabilityRunner._step()`, or generated levels will not account for it.
- **New weather type**: add it to `WEATHER_TYPES` (modifiers + visual), then list it in a stage's `weather` pool.
- **New pattern**: after adding it to `patterns.json`, add it to a stage's `eligiblePatterns` only if `Campaign.test.js` (stage pattern pools) passes for that stage.
