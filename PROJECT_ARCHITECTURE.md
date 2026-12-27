# Project Architecture & 3D World Map — `SUDHANSHU` Interactive 3D World

This document is the single-source reference for every file, 3D model, coordinate zone, shader, animation, interaction, UI control, and performance optimization in this Three.js (`v0.170.0`) project.

---

## 1. File Map (11 Core Files)

| File | Role | Key Exports / Responsibilities |
| :--- | :--- | :--- |
| [index.html](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/index.html) | App Shell & HUD | Loads the Vite entry point and performance controls, `#canvas-container`, `#loading-overlay`, `#day-night-btn` (`🌙 Night`), `#exit-building-btn` (`← Exit Building`), `#return-sky-btn` (`↑ Back to Sky`), `#proximity-prompt`, and `js/main.js`. |
| [style.css](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/style.css) | Fullscreen Canvas & Glassmorphic HUD | Full-viewport layout and frosted-glass pill buttons (`day-night-btn`, `exit-building-btn`, `return-sky-btn`, `proximity-prompt`) with `.visible` transitions. |
| [js/main.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/main.js) | Entrypoint, Walking Physics, Raycasting & Camera State Machine | Builds `SUDHANSHU` jelly letters, runs the `requestAnimationFrame` loop, smooth `nightMix` transition (`N` key / button), **WASD / Arrow-key ground walking** with terrain/stairs/ADA ramp/lobby height physics + AABB/water collisions + proximity triggers (`E` key), double-click/tap raycasting, and `beforeunload` disposal. |
| [js/sceneSetup.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/sceneSetup.js) | Renderer, Lighting & World Orchestration | `createStudioScene`, `frameWordForViewport`; `WebGLRenderer` (ACESFilmic, `PCFSoftShadowMap`, pixel ratio capped at `1.5`), `RoomEnvironment` PMREM reflections, `hemiLight`, `keyLight` (`768x768` shadow), `coastSunLight` (`1536x1536` shadow), `fillLight`, `rimLight`, `underGlow`, and Day ↔ Night atmosphere lerping. |
| [js/jellyGeometry.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/jellyGeometry.js) | 3D Typography Mesh Builder | `buildJellyWordGeometries('SUDHANSHU')`: loads `helvetiker_bold.typeface.json`, builds beveled `TextGeometry` per letter, welds vertices, and runs watertight adaptive edge-split subdivision (`subdivideLargeEdges`) for smooth GPU vertex waves. |
| [js/jellyMaterial.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/jellyMaterial.js) | Translucent Jelly Shader | `createJellyLetterMaterial`: cyan/blue `MeshPhysicalMaterial` (`transmission: 0.76`, `ior: 1.42`, `clearcoat: 1.0`, `iridescence: 0.2`) extended via `onBeforeCompile` with 6-mode dispersive capillary-gravity wave GLSL (`evalCapillaryWave`), squash/bend/twist, and surface wobble. |
| [js/jellyPhysics.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/jellyPhysics.js) | Coupled Spring-Mass Physics | `JellyPhysicsSystem`: 2-substep damped spring-mass solver (`squash`, `posY`, `bendX`, `bendZ`, `twist`, `wobbleEnergy`), neighbor wave coupling with pre-allocated `_coupleSquash`/`_couplePosY` buffers (zero per-frame GC), and 4-slot ring buffer for overlapping capillary waves. |
| [js/skyScene.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/skyScene.js) | 3D Sky, Sun, Moon, Stars & Clouds | `createSkyEnvironment`: Day/Dusk/Night shader sky dome, twinkling stars, constellations, 3D Sun, detailed 3D Crescent Moon (`evalLunarRelief`, craters, ejecta rays, Lommel-Seeliger photometry, Earthshine), and drifting 3D puffy clouds. |
| [js/oceanSurface.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/oceanSurface.js) | Curved Earth Ocean & Swash Zone | `createOceanSurface`: `140x140` spherical-Earth ocean (`EARTH_RADIUS = 240`, `SEA_LEVEL = -15.5`) with 4 dispersive swells, shoaling cnoidal nearshore wave ridges, translucent shallow water, asymmetric swash-zone run-up/backwash, lacy foam, and Day/Night glitter path. |
| [js/islandSurface.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/islandSurface.js) | Island Terrain, Coastline, Village & Flora | `createIslandSurface`, `evalIslandElevation`, `evalEarthCurvatureY`: procedural Fourier coastline, river, sandy beaches with wet-sand swash memory, planed plateaus (`TOWN_CENTER`, `CITY_CENTER`), winding dirt road, cobblestone plaza, boulders, pebbles, 9,000 swaying grass tufts, wildflowers, shrubs, oak/birch trees, cottages, well, bridge, lanterns, and wooden fences. |
| [js/modernCity.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/modernCity.js) | Hero Civic Building, Entry Path, Parking & City District | `createModernCityDistrict`: 3-bay 4/5-story Hero Civic Building with open 3D Grand Lobby interior, rotating revolving door, filigree canopy, ADA ramp + stairs, stone planters, courtyard props, waving Indian National Flag, security guard booth + boom barriers, stone-pier iron fence, **West Parking Area** (`4` wheel-stop bays + `"P"` sign), 4-lane boulevard, neon towers, telecom mast, static mesh batching, and `TrafficSystem` integration. |
| [js/trafficSystem.js](file:///f:/CU_Sudhanshu_File/SCSchool/Job%20Ready/Project/jelly-typography/js/trafficSystem.js) | Intelligent Traffic, Gate & Intersection Engine | `TrafficSystem`, `SecurityGateController`, `IntersectionManager`, `VehicleState`, `GateState`: event-driven boom-barrier queuing & clearance interlocks, `AVE_X × CROSS_Z` conflict-zone reservations, lane-indexed headway spacing, kinematic acceleration/braking, and smooth `CatmullRomCurve3` visitor parking & exit steering. |

---

## 2. Spatial World Map & Coordinate Zones

All island terrain sits on a curved Earth surface defined by:
- `SEA_LEVEL = -15.5`, `EARTH_RADIUS = 240.0` (`evalEarthCurvatureY(wx, wz) = SEA_LEVEL - (wx² + wz²) / 480`).
- **Sky Typography Zone (`y ≈ 0, z = 0`)**: `SUDHANSHU` 3D jelly letters float high in the sky above the island.

| World Zone | Center / Bounds (`x, z`) | Key Models & Features |
| :--- | :--- | :--- |
| **Main Island** | `ISLAND_CENTER = (-3, -14)`, `ISLAND_BASE_RADIUS = 33.0` | Fourier-modulated sandy bays & rocky headlands, winding river, wet-sand swash shoreline, grass meadows, boulders, pebbles, oak & birch forests. |
| **Offshore Islets** | `ISLET_1 = (38.0, -23.0, r=6.2)`, `ISLET_2 = (43.0, -12.5, r=3.5)` | Two small vegetated offshore islands east of the main coastline. |
| **Western Coastal Village** | `TOWN_CENTER = (-11.5, -8.5)` (`TOWN_HEIGHT = 3.15`) | Planed plateau with cobblestone square, timber-framed cottages (warm night windows), watchtower, stone well, market stalls, wooden bridge over the river, winding dirt road with wooden fences & cottage lanterns. |
| **Hero Civic Building & Entry Path** | `HERO_X = 4.65`, `HERO_Z = -17.3`, `ENTRY_X = 4.65` | Symmetric 3-bay 4/5-story corporate/civic building facing South (`+Z`) onto a flagstone courtyard (`8.8` wide), 4-step concrete stairs, parallel ADA ramp with handrails, cobblestone shrub/flower planters, benches, litter bins, bike racks, **waving Indian National Flag**, **security guard booth** (`z ≈ -8.65`), **animated boom barriers**, and **stone-pier wrought-iron fences**. |
| **Grand Lobby Interior** | Inside Hero Building (`x ≈ 1.4..7.9`, `z ≈ -18.6..-15.9`, ground floor) | Open 3-bay ground floor: marble floor + granite runner, coffered LED ceiling, wood-slat feature wall + glowing emblem + framed artworks, oak/marble reception desk + dual monitors + receptionist, left elevator bank + leather sofa + coffee table, right café tables + chairs, indoor potted plants, and rotating glass revolving door. |
| **Modern City Boulevard, Parking & Skyline** | `CITY_CENTER = (7.4, -13.0)`, `AVE_X = 10.6`, `CROSS_Z = -10.3` (`CITY_HEIGHT = 3.85`) | 4-lane asphalt boulevard + cross-street + south entry driveway (`ENTRY_X`) + **West Parking Area** (`x ∈ [-4.2, -0.35], z ∈ [-16.6, -10.3]`, 4 stalls) with double yellow lines, dashed lane dividers, zebra crosswalks, sidewalks, streetlamps, neon skyline towers, and lattice telecom mast. |

---

## 3. Interaction & Camera State Machine (`js/main.js`)

Double-clicking (or double-tapping on touch) uses `Raycaster` in priority order:

1. **Jelly Letters (`letterMeshes`)** → Calls `physics.triggerCapillaryWave(letterIndex, localPoint, localNormal)` to launch dispersive capillary ripples that propagate across neighboring letters.
2. **Entry Gate (`userData.isEntryGate === true` on revolving door & security guard booth/barriers)** → Calls `startEnterBuildingTransition()`, smoothly gliding inside the Grand Lobby (`isInsideBuilding = true`), tightening `OrbitControls` (`minDistance = 0.22`, `maxDistance = 1.85`), and showing **`← Exit Building`** (`#exit-building-btn`).
3. **Hero Building / Entry Forecourt (`x ∈ [-0.2, 9.8], z ∈ [-22.5, -2.4]`)** → Calls `startLandingTransition()`, flying to the elevated 3/4 architectural view framing the entire 5-story building, entry path, and foreground security gate (`isLanded = true`, showing **`↑ Back to Sky`**).
4. **East Boulevard / Rest of Island (`elev > 0.06`)** → Lands smoothly along the 4-lane avenue (`x >= 9.8`) or along the sunlit coastline/village tangent (`isLanded = true`).

**Controls & Buttons**:
- **`🌙 Night` / `☀️ Day`** (`#day-night-btn` or **`N`** key): Smoothly interpolates `nightMix` (`0 ↔ 1`), transitioning sky dome, stars, Sun/Moon, ocean glitter, streetlamps, neon strips, cottage lanterns, vehicle headlights/taillights, and curtain-wall window lighting.
- **`← Exit Building`** (`#exit-building-btn` or **`Escape`** while inside): Glides smoothly out of the Grand Lobby back to the Hero Building & Entry Path courtyard view.
- **`↑ Back to Sky`** (`#return-sky-btn` or **`Escape`** while landed outside): Returns smoothly to `savedSkyPose` framing `SUDHANSHU`.

---

## 4. Active Animations Summary

- **Jelly Typography**: Continuous idle floating/breathing + spring-mass squash/bend/twist + 6-mode GPU capillary ripples (`jellyPhysics.js`, `jellyMaterial.js`).
- **Sky & Ocean**: Drifting 3D clouds, twinkling stars, curved Earth ocean swells, nearshore shoaling wave ridges, and synchronized wet-sand swash-zone run-up/backwash (`skyScene.js`, `oceanSurface.js`, `islandSurface.js`).
- **Island Flora**: Vertex wind sway on 9,000 grass tufts (`islandSurface.js`).
- **Modern City & Hero Complex** (`modernCity.js`):
  - Continuous rotation of the lobby revolving glass door (`doorPivot.rotation.y`).
  - Smooth periodic raise/lower easing on both incoming & outgoing boom barrier arms (`leftArmPivot`, `rightArmPivot`).
  - Continuous vertex wind-wave flutter on the Indian National Flag (`flagGeom` / `flagMesh`).
  - Looping multi-lane vehicles (buses & cars) along `AVE_X` and `CROSS_Z`.

---

## 5. Performance Architecture

- **Static Mesh Batching (`modernCity.js`)**: `~440+` static city meshes are merged per `(material, isEntryGate, castShadow, receiveShadow)` using `mergeGeometries` with `matrixAutoUpdate = false`, cutting city draw calls to `~22` while preserving dynamic animations and `isEntryGate` raycasting.
- **Pooled Lighting & Shadows**: Active `PointLight`s are pooled (`lobbyLight`, `canopyLight`, `2` `intersectionLights`, `underGlow`, and every-other cottage `lanternLights`), `castShadow` is disabled on tiny trim/pebbles/pickets/fence rails, shadow maps run at `1536x1536` (`coastSunLight`) and `768x768` (`keyLight`), and `devicePixelRatio` is capped at `1.5`.
- **Zero-GC & Lean Geometry**: `JellyPhysicsSystem` reuses pre-allocated `Float32Array` buffers, and `oceanSurface.js` uses a `140x140` mesh grid.

---


---

## Audit Enhancement Summary (`ISS-01` – `ISS-14`)

- **Spatial & Terrain (`js/islandSurface.js`)**: Repositioned `bridgeZ` (`-5.2`) with vertical handrail posts and added `parkPlaneWeight` so the West Visitor Parking Area is 100% level and the river footbridge clears the left iron gate fence.
- **Night Lighting & Materials (`js/modernCity.js`, `js/islandSurface.js`)**: Added `uNightMix` darkening & dynamic `envMapIntensity` on `civicGlass`, warm night `lampPool` shaders on courtyard flagstones and West Parking asphalt (plus 2 parking streetlamps), and `contactAO` decals under benches, bins, and vehicles.
- **Geometry & Clouds (`js/skyScene.js`, `js/islandSurface.js`)**: Merged each cloud cluster into 1 `BufferGeometry` (`13` draw calls total) and replaced the boxy boat with a sculpted hollow `ExtrudeGeometry` wooden skiff + zero-GC catenary `mooringRope`.
- **Traffic & Smoke (`js/modernCity.js`, `js/trafficSystem.js`, `js/islandSurface.js`)**: Differentiated visitor car color (`#2eb8a6`), added per-vehicle dynamic brake-light `emissiveIntensity`, and smoothed chimney smoke with `sin(t * Math.PI)`.
- **Architecture & Cleanup (`js/oceanSurface.js`, `js/islandSurface.js`, `js/modernCity.js`, `js/main.js`)**: Shared `EARTH_RADIUS`/`SEA_LEVEL`/`ISLAND_CENTER`/`ISLAND_BASE_RADIUS` from `oceanSurface.js`, hoisted shared cottage resources and completed `dispose()`, disabled `terrainMesh.castShadow` (keeping `receiveShadow`), and exported `HERO_BOUNDS` + `ELEVATOR ↑` lobby signage.

## Phase 1 development and profiling

Use Node 24 and run `npm ci`, then `npm run dev`. Run `npm test` for quality policy tests and `npm run build` for TypeScript checks and a production build. Serve `dist/` over HTTP or run `npm run preview`. Vite hashes the bundled modules, styles and font. Citizen routines and dialogue run locally with the AI integration paused.

Open **Performance** at bottom right. Auto starts at Balanced on touch or limited hardware and High otherwise. Two consecutive slow samples lower detail. Six fast samples raise it. Manual presets persist locally. Economy through Ultra use 60%, 80%, 100% and 125% of the baseline pixel ratio (capped at 1.25 before scaling), refresh shadows every 4/2/1/1 frames and use 70/100/140/140 ocean subdivisions per side.

Compare the same camera position and viewport across presets after startup. Frame intervals include browser scheduling. Draw calls and submitted triangles cover the last main render pass. JS heap depends on browser support and excludes GPU memory. Geometry and texture counts describe renderer resources. Active AI counts unpaused citizens. Validate sustained performance on physical phones before assigning device targets.

## Phase 2 player

Choose **Explore → Hero Civic Building** or double-click dry terrain to land. Sky view keeps the original orbit controls. Landing transfers control to the player until the next travel transition. Escape retains the existing building exit and sky return behavior.

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Analog stick |
| Look | Drag canvas | Swipe canvas with the other thumb |
| Sprint | Hold Shift | Toggle Run |
| Jump | Space | Jump |
| Toggle crouch | Q | Duck |
| First or third person | C | View |
| Interact | E | Use when near an interaction |

**Controls** adjusts look speed and swaps the stick and action buttons. Crouching prevents jumping and overrides sprint.

- `js/main.js` owns travel, world height and collision queries, and proximity interactions. The latter use player coordinates, so orbiting cannot activate a gate.
- `js/player/controller.js` owns the character position, velocity, jump and camera. It subdivides movement into steps of at most 1/90 second, tests axes separately, and samples the camera path against terrain and known obstacles. Jump height is visual relative to the terrain. Existing blocking boundaries still apply while airborne.
- `js/player/avatar.js` builds the articulated character at island scale. Static colored parts merge per joint. Travel distance advances the gait, and time drives idle and pose blending.
- `js/player/input.js` and `input.css` provide the touch layout and merge pointer and keyboard input. The original canvas drag handler owns look gestures.
- `test/player.test.js` exercises movement, collision, spawning, camera changes and jumping in Node.

## Phase 3 rendering

The existing scene update coordinates lighting, exposure, fog and the sky and ocean uniforms. The studio lights fade on descent. The island sun takes over and the lettering shadow map stops refreshing at ground level. The cloud layer stays in world space while the dome and celestial objects follow the camera.

`js/atmosphere.js` shares the dusk envelope, directional horizon shader and preset budgets. Reflections approximate the sky analytically in the existing ocean pass. No second scene render or fullscreen postprocessing is required. Architectural panes vary in roughness and the wet-sand mask controls gloss as well as color.

`setWorldDetail` applies presets to existing instance buffers, sky detail and ocean grids. Economy skips nebula noise. Economy and Balanced skip fine ripples and one water noise octave. High and Ultra retain full vegetation density. See [PLAY.md](PLAY.md) for setup and device checks.

## Phase 4 driving

- `modernCity.js` registers Ember and Lagoon with the existing vehicle builder and excludes them from static batching. `islandSurface.js` indexes tree trunks and boulders from the existing instance transforms.
- `trafficSystem.js` keeps drivable cars in the same headway and spawning queries as traffic. DriveCar uses signed speed, a bicycle steering model, a grip limit, grade, rolling resistance, drag and handbrake slip. Physics steps are capped at 1/120 s. Pitch and roll are damped visual approximations. Sampled footprints stop at mapped obstacles. There is no rigid-body impact or damage simulation.
- `main.js` switches control between walking and driving. Exit checks speed and searches four points around the car. Fast travel parks the active car. The existing player controller and input files handle follow distance, reversing, look gestures, steering and pedals.
- The existing player tests cover driving and the walking handoff helpers. See [PLAY.md](PLAY.md) for controls.

## Phase 5 missions

The welcome mission uses six ordered objectives in `js/worldActions.js`. The state machine checks the current location, interaction, car identity and speed. It stores the next step and permanent ownership separately in `nexora.welcome.v1`. It does not overwrite AI construction data. Checkpoints restore a known spawn and vehicle configuration instead of serializing a live scene.

The same module owns the marker, the arrival guide and Studio 217. The existing avatar rig animates Nia locally. Story dialogue has no AI service dependency. The apartment shares world collision and ground queries with the controller.

`js/main.js` connects mission events to landing, walking, driving and the E/Use action. Completion saves ownership before a seven-second suspension of the world update loop. The journal and phone use the existing player input module and stylesheet. The free-roam car remains available from Explore. The reward adds a dedicated recall action. Run `npm test` for progression, save recovery, replay, storage failure and studio access checks.

## Phase 6 · Citizens

In js/aiAgents.js, RESIDENTS supplies daily waypoints and authored dialogue. With no brain attached, the citizen system follows the solar clock, pauses walking during a meeting and resumes the current routine on departure. createRelationships handles dialogue choices and saves visits, favors, memories and trust inputs under nexora.people.v1. It derives trust from distinct actions.

js/main.js connects the clock, travel, story context and proximity controls. Story interaction takes priority. js/player/input.js presents the directory, profiles and conversations using the same buttons for mouse and touch.

## Phase 7 · Economy and effects

createEconomy in js/worldActions.js owns nexora.wallet.v1. It reconciles permanent studio and favor awards on load and completion. Distance uses the same 0.32 world units per meter as the journal. Only displacement inside the drive update counts. The player controller applies a temporary sprint multiplier from the saved coffee expiry time.

js/player/input.js owns the wallet dialog and gesture-activated Web Audio graph. The existing frame loop supplies grounded step distance and car speed. A single oscillator tracks engine pitch. Short effects stop automatically. The graph mutes when hidden and closes on disposal.

## Phases 8–11 · Checkpoints

- js/south.js and js/quay.js supply the expansion geometry, movement boundaries and interaction state. The existing controller owns transient traversal motion. js/profiles.js isolates secondary save slots.
- js/worldActions.js owns the ECHO state machine, job rules, payouts and fleet condition. The existing journal, map and wallet in js/player/input.js expose these systems.
- js/title.worker.js prepares the same high-detail meshes in a worker and transfers typed arrays once per glyph. js/main.js uses the original geometry builder as fallback.
- js/session.js loads on demand from the Room tab on the multiplayer origin. multiplayer.js serves the production build and transient loopback sessions. Room data has no authority over saved progression.
