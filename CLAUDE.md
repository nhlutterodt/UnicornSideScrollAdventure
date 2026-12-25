# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Unicorn Magic Run is a vanilla HTML5 Canvas + ES module side-scrolling runner. No build step, no bundler, no TypeScript, no framework. `package.json` declares `"type": "module"` — every `.js` file in the project is a native ES module, including the Node scripts under `scripts/`.

The repo is actually a small family of pages that share the same core/systems/config layers, not just one game:

| Page | Bootstrap | Purpose |
|---|---|---|
| `index.html` | `js/main.js` | The game |
| `customize.html` | `js/customize-main.js` | Outfit customization with named profile management (save/load/delete/reset) |
| `level-customize.html` | `js/level-customize.js` | "Level Studio": stage-1 environment overrides plus level design (endless/procedural/custom layouts, seed, segment editor), with named profile management |
| `item-lab.html`, `items-test.html` | `js/item-lab-main.js`, `js/items-test-main.js` | Item authoring/testing |
| `particle-test.html`, `powers-test.html`, `audio-test.html` | matching `*-main.js` | Isolated sandboxes |
| `settings.html` | `js/settings-main.js` | Settings page |

A change to `Config.js`, `Storage.js`, or the asset pipeline can affect every page above, not just the main game.

## Commands

```bash
# No build step - open index.html directly, or serve statically:
python -m http.server 8081     # same server CI uses

# Standards/lint checkers (chained, stop at first failure)
npm test                        # standards + patterns + import/export + identifiers + escape-sequence + file-size (<=700 lines)
npm run test:standards          # inline CSS/JS, raw localStorage, console.*, empty catch blocks
npm run test:imports            # import/export name + case mismatches
npm run test:identifiers        # imported-name vs used-name case mismatches
npm run test:escape             # literal \n/\t/\r left in code instead of real characters
npm run test:console            # console.* usage (not part of `npm test` or CI - run manually)

# Jest unit tests
npm run test:unit                                  # all unit tests
node --experimental-vm-modules node_modules/jest/bin/jest.js js/systems/InputBuffer.test.js   # single file
node --experimental-vm-modules node_modules/jest/bin/jest.js -t "test name"                   # single test by name

# Playwright (specs in tests/; starts its own static server on :8081)
npm run test:integration
npm run test:regression
```

Full reference, including which checks currently pass/fail and the CI pipeline: [docs/testing_and_ci.md](docs/testing_and_ci.md).

## Architecture

### `Game.js` is the orchestrator, not the game loop

`js/Game.js` wires together ~17 modules in its constructor (core: `StateController`, `InputManager`, `GameLoop`; systems: `ParticleSystem`, `EffectSystem`, `FeedbackSystem`, `AbilityManager`, `LevelSystem`, `ScoreManager`, `ViewportManager`, `SpawnManager`, `UIManager`, `RenderSystem`, `GameInputHandler`, `ThemeManager`, `EnvironmentInitializer`, `LogOverlay`; factory: `PlayerFactory`). `GameLoop` runs continuously via `requestAnimationFrame` for the page's lifetime; `Game.update(dt)` gates most logic behind `state.current === 'PLAYING'`, but rendering always runs.

Two dt values exist per frame, and mixing them up is the easiest way to introduce a subtle bug: `gameplayDt = feedback.getGameplayDt(dt)` (returns `0` during a hit-stop freeze) drives level/spawner/entities/collision, while `ParticleSystem.update()` always gets the **raw, unscaled `dt`** so particles keep animating during a freeze-frame. `feedback.update(dt)` itself runs unconditionally, before the `PLAYING` gate, so a death-impact shake keeps decaying visually even as the state flips to `GAMEOVER` mid-frame.

### Entity-Registry pattern

Every game object extends `Entity` (`js/core/Entity.js`) and **auto-registers** in the singleton `engineRegistry` (`js/core/Registry.js`) inside the base constructor — there is no separate registration step. `destroy()` unregisters. `Registry.getByType(type)` / `getEntitiesByLayers(mask)` back collision-candidate lookups and the shared per-frame `context` object.

Collision uses bitflag layers/masks (`js/utils/PhysicsUtils.js`, `CollisionLayers`), checked as `(a.collisionMask & b.collisionLayer) !== 0`. An entity can occupy multiple layers at once.

### Event bus, not direct calls

`js/systems/EventManager.js` exports a singleton `eventManager` used pervasively for cross-system signaling instead of direct method calls: `ITEM_PICKED_UP`, `SCORE_CHANGED`, `HIGH_SCORE_CHANGED`, `STAGE_CHANGED`, `LEVEL_UP`, `ABILITY_APPLIED`, `VIEWPORT_RESIZED`, `LIFE_CHANGED`, `CONFIG_LOADED`, `SAFE_START_TICK`, `SAFE_START_END`, `SCORE_BONUS`, `ENVIRONMENT_DESTROYED`, `BONUS_PORTAL_ENTERED`, `BONUS_ROOM_STARTED`/`BONUS_ROOM_ENDED`, `WEATHER_CHANGED`, `LEVEL_FINISHED`. When tracing "what happens when X," search for an `eventManager.on(...)` subscription before assuming a direct call exists. Notably, `Item`/`Player` never call `AbilityManager` directly on pickup — they emit `ITEM_PICKED_UP` and `AbilityManager.init()` subscribes to it.

### Power-ups and pickups - extension points

- **New pickup type**: `AbilityManager.registerItemHandler(type, fn)` (`js/systems/AbilityManager.js`); also add the type to `Config.ITEM_TYPES` so the load-time validator accepts it.
- **New ability behavior**: `registerAbilityEffect(name, fn)` in `js/systems/AbilityEffects.js`, then set `"effect": "<name>"` on the ability in `abilities.json`.
- **Timed world effects** (e.g. the Time Clock's slow motion) run on `AbilityManager.timedEffects` (`js/systems/TimedEffects.js`), ticked with gameplay dt (unscaled by the loop's time scale), so they freeze during hit-stop/game over and are cleared on restart. Don't use `setTimeout` for gameplay timers.
- **Physics power-ups stack**: each source (item id) runs its own timer in `player.physicsModifiers` (`js/systems/PhysicsModifiers.js`); `player.physicsMod` is the product of all active ones, and picking up an active one refreshes it. Player-side timers (physics, invincibility) count world time, so they also slow during the Time Clock's slow motion.
- **Active-effects HUD**: `AbilityManager.getActiveEffects(player)` lists every running timed power-up (item invincibility, physics modifiers, world effects); `Game.update` passes it to `UIManager.updateActiveEffects()` each frame, which renders the `#activeEffects` chips in `play.html` (icon, seconds left, draining bar via the `--effect-progress` CSS variable). Give new timed effects an `icon`/`name` so they show up there.
- `items.json`/`abilities.json` are validated at load by `js/config/contentValidator.js` (unknown types, dangling `abilityId`, missing `modifier`, duplicate ids are dropped), which also copies an ability's name/icon/color onto its item.

### Manager pattern - logic lives in systems, not entities

Entities (`js/entities/`) are close to pure state containers. Business logic belongs in a system class under `js/systems/`, not in `Player.js`/`Game.js` (`AbilityManager` applying item effects instead of a switch statement in `Player` is the canonical example). Adding `if (item.type === x)` blocks to an entity is the anti-pattern to avoid. Likewise, the abilities a player holds (pickup/refresh, selection cycling, cooldowns, depletion, firing effects) live in `js/systems/AbilityInventory.js`; `Player` owns one as `player.abilityInventory` and only keeps thin delegating methods (`addAbility`, `useAbility`, `cycleAbility`, `abilities`, `currentAbilityIndex`, `currentAbility`).

### Data-driven configuration, with a real gap

`js/Config.js` is the single `Config` entry point every page imports; it assembles focused modules under `js/config/`: `gameplay.js` (physics, progression, spawning, item/hazard tables), `engine.js` (feedback, particle/collision budgets, debug), `controls.js` (`Config.CONTROLS`), `content.js` (JSON paths + `FALLBACK`), `ConfigLoader.js` (async JSON loading behind `Config.loadExternalConfig()`, called once from `main.js` before `new Game()`) and `patternValidator.js`. Content lives in `js/config/{stages,items,abilities,patterns,effects}.json`, loaded with hardcoded `Config.FALLBACK` data used on fetch failure. **Stages have no per-field validation** (items, abilities and patterns do) — for stages, `fetchConfig()` in `js/config/ConfigLoader.js` only checks that the top-level key exists and is non-empty, so a stage missing `name` loads silently and fails wherever that field is later read. Schemas: [docs/config_json_schemas.md](docs/config_json_schemas.md).

### Input forgiveness (`js/systems/InputBuffer.js`)

`Player.jump()` goes through a small generic dt-driven timer-buffer, not a bare `isGrounded` check: coyote time (a grace window armed on *any* `isGrounded: true → false` transition, not just jumping) and jump buffering (a jump pressed while airborne queues and fires on next landing). Windows are `Config.INPUT_TIMING.JUMP_COYOTE_MS`/`JUMP_BUFFER_MS`.

### Profile system (`js/ProfileSchemas.js`)

Both the character customizer and level studio use a shared profile system with versioned, validated profiles. See `js/ProfileSchemas.js` for schema definitions, validation functions (`validateCharacterData`, `validateLevelData`), and profile wrapper utilities (`createProfile`, `unwrapProfileData`, `migrateCharacterProfile`).

**Storage keys**: `characterProfiles`, `activeCharacterProfile`, `levelProfiles`, `activeLevelProfile`, defined once as `CHARACTER_PROFILE_KEYS` / `LEVEL_PROFILE_KEYS` in `js/ProfileSchemas.js`. Legacy keys `current_outfit` and `levelConfig` are still consumed as fallbacks.

**Editor pages**: `js/profiles/` holds the shared workflow - `ProfileStore` (storage/normalization, no DOM), `ProfilePanel` (the name/dropdown/buttons widget) and `ProfileController` (save/save-as/load/delete/reset wiring). `Customizer.js` and `level-customize.js` only implement their editor (`getData`/`applyData`); the Level Studio SVG preview is `js/level-studio/LevelPreview.js`.

**Consumption**: the game reads profiles only through `loadActiveProfileData()` (`js/profiles/ProfileStore.js`), which returns the validated `data` inside the active profile (active id, then `default`, then any profile) and returns `null` for missing or corrupt storage. `PlayerFactory._loadActiveOutfit()` and `LevelSystem._loadActiveLevelConfig()` both call it, on every new run. Never hand a stored profile object to the runtime directly: it is a `{ schemaVersion, id, name, updatedAt, data }` envelope, not the data.

**Editor rules**: profile ids are the names the user types, so `validateProfileName()` rejects empty, over-long and reserved (`__proto__`, `constructor`, `prototype`) names. "Reset to Default" rewrites the `default` profile with the schema defaults (edits auto-save into the active profile, so switching alone would not restore them). `ProfileStore.persist()` returns `false` when storage refuses the write; show that to the user instead of a "Saved" flash.

### Level design: procedural and custom levels (`js/level/`)

Levels are built in **layers** (terrain, hazards, destructibles, pickups, bonus portals, plus weather fronts) and every generated or curated level is checked by a **playability solver** (`js/level/Playability.js`): the procedural generator re-rolls any segment the solver cannot get through at easy, normal and hard, and `js/level/Campaign.test.js` fails if one of the ten campaign levels (`js/level/Campaign.js`, `play.html?level=N`) or a stage's pattern pool is not beatable. The solver mirrors `Player.update`/`CollisionSystem` and `LevelSystem`'s speed model; `Playability.test.js` pins its constants to `Config` and the entity classes, so change physics there too.

A level profile's `data.layout` (schema v2) picks `endless`, `procedural` (seeded generator) or `custom` (authored segments). All three share one runtime format, segments `{ at, chunk }` / `{ at, entities }` placed by world distance, and one placement format shared with `patterns.json` (`js/level/LevelEntities.js`). `LevelSystem._startRun()` builds `level.run` (seed, per-spawner random streams, track) via `createLevelRun`; `TrackSpawner` plays the track and the classic hazard/platform spawners stand down while it is active. Spawners draw randomness from `context.rng` streams, not `Math.random`, so a seed reproduces a run. Level Studio authoring lives in `js/level-studio/LayoutEditor.js`. Full reference: [docs/level_design.md](docs/level_design.md).

### Known gotchas

- **Damage is by collision layer, not entity type**: `Player.onCollision` hurts on any `OBSTACLE`-layer entity that is not `isFlung`. (It used to check `entityType === 'obstacle'`, so ice spikes, lava geysers and neon barriers were harmless.) An entity with a `smash(cause)` method is destructible.
- **Game states** are `START`, `PLAYING`, `GAMEOVER` and `LEVEL_COMPLETE` (a level with a finish line was beaten). New overlays need a `data-state` rule in `css/game.css` and a control pack in `Config.CONTROLS.packs`.
- **`LogOverlay`** is always instantiated by `Game.js` and defaults to visible regardless of `Config.DEBUG`, rendering at `z-index: 9999`, bottom-right, 500px wide - wide enough to cover most of a narrow/mobile viewport. New bottom-of-screen UI needs a higher `z-index` or it will silently become unclickable.
- **Playwright specs live in `tests/`** (`*.integration.spec.js`, `*.regression.spec.js`). Jest ignores them by file name; do not name a unit test that way.
- **`logger.error()` logs through `console.error`**, so a Playwright test that asserts "no console errors" will fail on any handled failure (e.g. corrupt storage). Assert on `pageerror` when a test deliberately feeds bad data.
- Single entry point per HTML page is enforced by convention: never add a second `<script>` tag for a library. UMD libraries (e.g. Howler.js) get an ESM wrapper that dynamically injects the script (`js/libs/howler-wrapper.js`).
- **`npm test` now passes cleanly** — the two pre-existing baseline failures (empty catch blocks in `powers-test-main.js` and `AudioSystem.js`) have been fixed.

## Where to look for more detail

- [docs/architecture.md](docs/architecture.md) - full system-by-system reference (state management, rendering/viewport scaling, spawning, impact feedback, safe start/difficulty ramp)
- [docs/level_design.md](docs/level_design.md) - procedural/custom level layouts, generator, track runtime, Level Studio authoring
- [docs/config_json_schemas.md](docs/config_json_schemas.md) - JSON config schemas and the plain-JS `Config.js` constants
- [docs/item_system_architecture.md](docs/item_system_architecture.md) - Item/AbilityManager decoupling in detail
- [docs/testing_and_ci.md](docs/testing_and_ci.md) - test layers, CI pipeline, current known gaps
- [docs/coding_standards.md](docs/coding_standards.md) - the style rules the standards checkers enforce
- [docs/ai_quality_protocol.md](docs/ai_quality_protocol.md) - deterministic pre-completion checklist (a11y, CSS compatibility, Howler.js usage rules)
