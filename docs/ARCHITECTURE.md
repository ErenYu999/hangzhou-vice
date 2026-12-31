# 杭城风云 VI：西湖霓虹 (Hangzhou Vice VI) v2.0 — Technical Architecture Blueprint

> **Version:** 2.0 Architecture Reference  
> **Runtime Stack:** TypeScript (ESM) · Three.js (`WebGL2`, ACES Filmic) · Vite · Web Audio API · Electron + `steamworks.js` · Node 22 Native QA Suites

---

## 1. System Overview

**杭城风云 VI：西湖霓虹 (Hangzhou Vice VI)** is an open-world 3D action-driving game set across a 1,040 m × 1,040 m stylized recreation of Hangzhou, Zhejiang — spanning West Lake, Hubin In77, Hefang Ancient Street, Qianjiang New City CBD, Binjiang Hi-Tech Park, and the Qiantang Riverfront / Olympic Big Lotus Stadium.

The codebase is organized around a single deterministic orchestrator (`HangzhouViceGame` in `src/Game.ts`) that bridges a Web/Electron shell to four cleanly decoupled layers: **Rendering**, **Simulation**, **Audio**, and **UI / Platform**. All procedural geometry, textures, shaders, and audio are generated locally with zero external runtime asset dependencies, ensuring instant startup in browsers and deterministic packaging for Steam desktop builds.

### High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph Shell["Web / Electron Runtime Shell"]
        WebHost["Browser / Vite Bundle (index.html, src/main.ts)"]
        ElectronHost["Electron Main & Preload (electron/main.cjs, preload.cjs)"]
    end

    Game["HangzhouViceGame Orchestrator (src/Game.ts)"]

    WebHost --> Game
    ElectronHost -->|"contextBridge: window.steamAPI"| Game

    subgraph Rendering["Rendering & Visual Pipeline"]
        Sky["SkyAndWeather (Shader Sky, Clouds, Rain, Lighting)"]
        World["HangzhouWorld (Terrain, Roads, Districts, Colliders)"]
        Landmarks["Landmarks (Leifeng, Golden Globe, Big Lotus, etc.)"]
        CityDetails["CityDetails (Traffic Signals, Props, Signage)"]
        Water["WaterShader (West Lake & Qiantang GLSL Reflections)"]
        PostFX["PostFX (Adaptive UnrealBloom & Tone Mapping)"]
        CamRig["CameraRig (Chase, Hood, Cinematic, Orbit, Speed FOV)"]
        Particles["ParticleSystem (Zero-GC InstancedMesh Pools & EMP)"]
        Skids["SkidMarkManager (Pooled Drift Tire Decals)"]
    end

    subgraph Simulation["Simulation & Gameplay Systems"]
        Player["Player (On-Foot Locomotion, Health, Stamina, EMP)"]
        Vehicle["Vehicle & VehicleFactory (6 Specs: EV, Taxi, Scooter, Patrol, SUV, Boat)"]
        Traffic["TrafficAndNPCs (Road-Graph AI & Pedestrians)"]
        Police["PoliceAndChaos (5-Star Wanted, Patrol Pursuit, Heat Escape)"]
        Missions["Missions (6 Story Chapters & Taxi/Express Gigs)"]
        SideAct["SideActivities (5 Neon Speed Traps, Stunts, Collectibles)"]
        DynEvents["DynamicEvents (Emergent Races & Street Encounters)"]
        Extras["CheatsAndExtras & HangzhouLore (Cheats, Drift Combo, Codex)"]
    end

    subgraph Audio["Procedural Audio Engine"]
        AudioEng["AudioEngine (EV/ICE/Boat Synth, 4-Station Hangzhou FM, SFX)"]
        Ambient["AmbientAudio (Spatial West Lake, CBD, & Rain Soundscapes)"]
    end

    subgraph UIPlatform["UI & Platform Layer"]
        HUD["HUD & Portraits (Bilingual Telemetry, Dialogs, SVG Portraits)"]
        Minimap["Minimap (Live Radar, Landmarks, Waypoints, Actors)"]
        Phone["HangzhouPhone (In-Game Smartphone: Missions, Fast Travel, Codex)"]
        Photo["PhotoMode (5 Bilingual Filters, Free Orbit, PNG Export)"]
        Steam["SteamBridge (Achievements, Cloud Save, Rich Presence, Gamepad)"]
    end

    Game --> Rendering
    Game --> Simulation
    Game --> Audio
    Game --> UIPlatform

    World --> Landmarks
    World --> CityDetails
    World --> Water
    Vehicle --> Particles
    Vehicle --> Skids
    Traffic --> Police
    HUD --> Minimap
    HUD --> Phone
```

### Core Directory Layout

| Directory | Responsibility | Key Modules |
| --- | --- | --- |
| `src/` | Entry point, main orchestrator, types, localization | `main.ts`, `Game.ts`, `types.ts`, `i18n.ts` |
| `src/world/` | Spatial blueprint, procedural city, landmarks, sky, shaders, lore | `hangzhouData.ts`, `HangzhouWorld.ts`, `Landmarks.ts`, `CityDetails.ts`, `WaterShader.ts`, `SkyAndWeather.ts`, `textures.ts`, `HangzhouLore.ts` |
| `src/engine/` | Rendering helpers, camera rig, pooled FX, post-processing | `ParticleSystem.ts`, `CameraRig.ts`, `PostFX.ts`, `SkidMarkManager.ts` |
| `src/entities/` | Controllable entities, vehicle physics, traffic & pedestrian AI | `Player.ts`, `Vehicle.ts`, `VehicleFactory.ts`, `TrafficAndNPCs.ts` |
| `src/gameplay/` | Campaign missions, police heat, side activities, photo mode, cheats | `Missions.ts`, `SideActivities.ts`, `PoliceAndChaos.ts`, `DynamicEvents.ts`, `PhotoMode.ts`, `CheatsAndExtras.ts` |
| `src/audio/` | Procedural Web Audio synthesis, FM radio, spatial ambience | `AudioEngine.ts`, `AmbientAudio.ts` |
| `src/ui/` | HUD overlay, radar minimap, character portraits, in-game phone | `HUD.ts`, `Minimap.ts`, `Portraits.ts`, `HangzhouPhone.ts` |
| `src/platform/` | Steamworks IPC client, cloud save sanitization, W3C Gamepad | `steamBridge.ts` |
| `electron/` | Desktop host window, Steamworks native binding, preload bridge | `main.cjs`, `preload.cjs` |
| `tests/` | Zero-dependency Node 22 native TypeScript QA suites | `gameplayLogic.test.ts`, `wave3Systems.test.ts` |

---

## 2. Coordinate System & Hangzhou District Spatial Map

### World Coordinate Conventions (`src/world/hangzhouData.ts`)

- **Handedness & Scale:** Right-handed **Y-up** coordinate space where `1.0 unit = 1.0 meter`.
- **World Bounds:** `x ∈ [-520, +520]`, `z ∈ [-520, +520]` (`WORLD_HALF_SIZE = 520`). Active collision clamping keeps entities safely inside `[-510, +510]`.
- **Cardinal Axes:**
  - `+X` = **East** (Hubin → Qianjiang New City CBD → Qiantang River → Olympic Big Lotus)
  - `-X` = **West** (West Lake → Su Causeway → Yanggong Causeway)
  - `-Z` = **North** (Beishan St → Broken Bridge / Bai Causeway → Qianjiang North Bridge)
  - `+Z` = **South** (Nanshan Rd → Hefang Ancient Street → Leifeng Pagoda → Jiangnan Blvd / Binjiang)
- **Elevation & Hydrography:**
  - Nominal urban road elevation: `Y = 0.0 m`.
  - Navigable water plane (`WATER_LEVEL`): `Y = -0.35 m`.
  - Sculpted natural terrain & bridge arches evaluated deterministically by `getTerrainHeightAt(x, z)`:
    - **Sunset Hill (Leifeng Pagoda):** Smoothstep hill centered at `(-128, 215)`, radius `62 m`, peak `+11.5 m`.
    - **Solitary Hill Island (孤山):** Elliptical rise centered at `(-175, -135)` (`rx = 48 m`, `rz = 28 m`), peak `+3.2 m`.
    - **Broken Bridge (断桥):** Crowned cosine arch centered at `x = -58, z = -135`, peak `+2.75 m`.
    - **Su Causeway (苏堤):** Crowned embankment along `x = -245`, `Y = +0.40 m`.
    - **Qiantang River Bridges:** Twin arches spanning `x ∈ [348, 456]` at `z = -165` (North Bridge) and `z = +185` (Qiantang Bridge), peaking at `+4.60 m` over `x = 403`.
    - **Stunt Ramps:** 6 oriented linear inclines (`STUNT_RAMPS`) adding `+3.6 m` to `+4.5 m` launch elevation.
- **Navigable Water Query (`isWaterAt(x, z)`):**
  - **West Lake Basin:** Ellipse centered at `(-188, -32)` with radii `rx = 165 m, rz = 158 m`, carving out Solitary Hill Island, Broken Bridge (`z ≈ -135`), Su Causeway (`x ≈ -245`), and Hubin Wooden Pier (`x ∈ (-24, 0), z ∈ (-46, -18)`).
  - **Qiantang River Basin:** Channel `x ∈ (368, 438), z ∈ (-460, 460)`, bridged at `z = -165` and `z = +185`.

### Hangzhou District Spatial Map

District membership is resolved in O(1) time by `getDistrictAt(x, z)`:

| District ID | Bilingual Name | Spatial Bounds `(x, z)` | Key Arterials & Bridges | Iconic Landmarks | Garages / Speed Traps / Ramps |
| --- | --- | --- | --- | --- | --- |
| `westlake` | 西湖景区<br>West Lake Scenic | `x < -12` and `-240 < z < 260` | Bai Causeway / Broken Bridge (`z = -135`), Su Causeway (`x = -245`), Yanggong Causeway (`x = -385`), Beishan St (`z = -225`), Nanshan Rd (`z = 160`) | Broken Bridge `(-58, -135)`, Leifeng Pagoda `(-128, 215)`, Three Pools `(-155, 20)` | Speed Trap: Beishan `(-150, -225)` · Ramp: Beishan Overlook `(-85, -225)` |
| `hubin` | 湖滨商圈<br>Hubin Downtown | `-12 ≤ x < 170` and `z < 135` (plus outer NW fallback) | Hubin Rd (`x = 0`), Yan'an Rd (`x = 82`), Jiefang Rd (`z = -80`), Qingchun Ave (`z = 30`) | Hubin Speedboat Pier `(-12, -32)`, Hubin In77 Mall `(42, -26)` | Speed Trap: Yan'an Rd `(82, -105)` · Ramp: Yan'an Neon `(82, -145)` |
| `hefang` | 河坊古街<br>Hefang Ancient Quarter | `-12 ≤ x < 170` and `z ≥ 135` | Hefang St (`z = 232`), Nanshan Rd (`z = 160`), Jiangnan Blvd (`z = 315`), Yan'an Rd (`x = 82`) | Hefang Ancient Street Archway `(82, 232)` | Garage: Hefang Pay & Spray `(126, 196)` |
| `qianjiang` | 钱江新城 CBD<br>Qianjiang New City | `170 ≤ x ≤ 362` and `z < 155` | Zhonghe Ave (`x = 172`), Fuchun Rd (`x = 262`), Riverfront Blvd (`x = 352`), Jiefang Rd (`z = -80`), Qingchun Ave (`z = 30`) | InterContinental Golden Globe `(295, -22)`, Hangzhou Grand Theatre `(295, 86)`, Civic Center `(222, -130)` | Garage: Qianjiang Tuners `(215, -188)` · Speed Trap: Riverfront `(352, 90)` · Ramps: Grand Theatre `(325, 128)`, Riverfront `(352, -55)` |
| `binjiang` | 滨江高新区<br>Binjiang Hi-Tech Park | `170 ≤ x ≤ 362` and `z ≥ 155` | Zhonghe Ave (`x = 172`), Fuchun Rd (`x = 262`), Riverfront Blvd (`x = 352`), Nanshan Rd (`z = 160`), Jiangnan Blvd (`z = 315`) | Binjiang Tech Park `(256, 252)` | Speed Trap: Jiangnan Blvd `(295, 315)` · Ramp: Binjiang Leap `(220, 315)` |
| `qiantang` | 钱塘江奥体<br>Qiantang River & Olympic | `x > 362` | North Bridge (`z = -165`), Qiantang Bridge (`z = 185`), Olympic Blvd (`x = 452`) | Hangzhou Olympic Big Lotus Stadium `(478, 10)` | Speed Trap: Qiantang Bridge `(402, -165)` · Ramp: Bridge Vault `(400, 185)` |

### Global World Data Counts

- **Road Network (`ROADS`):** 17 arterial roads and bridges (8 North–South, 9 East–West including 4 bridges/causeways).
- **Landmarks (`LANDMARKS` & `LANDMARK_LORE`):** 10 iconic landmarks with 100% bilingual codex coverage (`¥500` discovery bonus each).
- **Collectibles (`COLLECTIBLES`):** 12 floating Longjing Jade boxes (`龙井秘匣`, `¥1,500` each).
- **Vehicles (`VEHICLE_SPECS`):** 6 playable archetypes (`weichi_gt`, `taxi`, `escooter`, `patrol`, `suv`, `speedboat`).
- **Story Campaign (`STORY_MISSIONS`):** 6 sequential chapters spanning land driving, stealth/hacking, West Lake speedboat runs, high-speed chases, and CBD races.

---

## 3. Frame-Loop Execution Order & Performance Budget

### Per-Frame Execution Pipeline (`HangzhouViceGame.loop`)

Each `requestAnimationFrame` callback executes deterministically in the following order:

1. **Clock & Telemetry Update:** Compute `rawDt`, clamp simulation step to `dt ∈ [0.001, 0.05] s` (prevents physics tunneling on tab-switch spikes), accumulate `elapsed`, and update exponential-moving-average `fpsSmooth` (`0.92 / 0.08`).
2. **State Early-Out Gates:**
   - **Title Screen (`!started`):** Advance orbital camera over West Lake & Qianjiang skyline, tick `SkyAndWeather` + `HangzhouWorld`, render, and return.
   - **Photo Mode (`photoMode.active`):** Freeze simulation physics, update free-orbit camera & FOV (`PhotoModeController.updateCamera`), render with CSS/PostFX filter, and return.
   - **Gamepad Poll & Pause Gate:** Always poll `SteamBridge.pollGamepad()` first so the controller Start button can toggle pause cleanly. When `paused`, mute dynamic engine/siren audio, render the frozen frame, and return.
3. **Player & Vehicle Physics Step:**
   - Merge keyboard + analog gamepad throttle/brake/steer inputs.
   - Step active `Vehicle.update(...)` (arcade drift physics, terrain/ramp elevation projection, 2-pass circle-vs-AABB world collision, stunt jump detection, skid-mark emission, particle emission) or `Player.update(...)` when on foot.
   - Evaluate `DriftComboTracker` (1× to 5× multiplier, `1.65 s` banking grace period, crash reset) and impact audio/gamepad haptics.
4. **World, Atmosphere & FX Step:**
   - `SkyAndWeather.update(dt, px, pz)` — sky dome uniforms, sun/moon shadow frustum follow, rain volume repositioning.
   - `HangzhouWorld.update(dt, elapsed, nightFactor)` — `WaterShader` wave/reflection uniforms, Qianjiang LED facade light show, West Lake cruise boats, animated collectibles & garage rings, `CityDetails` traffic signal cycles.
   - `ParticleSystem.update(dt)` & `SkidMarkManager.update(dt)` — zero-GC pooled instance transforms and fade-outs.
5. **Gameplay & AI Step:**
   - `SideActivityManager.update(...)` — 5 speed-trap radar gates, strobe flashes, record payouts.
   - `TrafficAndNPCs.update(...)` + `PoliceAndChaos.update(...)` — 16 road-graph traffic vehicles, pedestrian patrols/fleeing, up to 5 police patrol interceptors, 5-star escalation & 14 s escape countdown, busted/wasted safehouse respawn.
   - `DynamicEvents.update(...)` — emergent world encounters & street challenges.
   - Collectible proximity scan (`< 4.5 m`), `DiscoveryTracker.update(...)` landmark lore triggers, and `MissionManager.update(...)` checkpoints, timers, hack holds, and taxi fares.
6. **Audio Synthesis Step:**
   - `AudioEngine` continuous engine pitch/filter modulation, drift tire noise, rain bed, police siren LFO, and FM radio step sequencer.
   - `AmbientAudio` district-aware spatial ambient crossfade.
7. **Camera Rig Step:**
   - `CameraRig.update(dt, ...)` — exponential damping (`1 - exp(-dt * k)`), mode-specific offsets (Chase / Close / Hood / Cinematic), auto-alignment behind moving vehicles after `manualCameraTimer` expires, and dynamic speed-driven FOV surge (`62° → 76°`).
8. **UI, Platform & Autosave Step:**
   - Refresh `HUD`, `Minimap` (actor blips, mission beacon, landmark icons), and `HangzhouPhone` state.
   - Throttled Steam Rich Presence updates (`≥ 4 s` cooldown) on district transitions and periodic `30 s` background autosave.
9. **Render & Adaptive PostFX Pass:**
   - Execute `PostFX.render(dt)` (or direct `WebGLRenderer.render(scene, camera)` in `fast` mode) with ACES Filmic tone mapping.

### 60 FPS Frame Budget Breakdown (`16.67 ms` Target)

| Stage | Subsystem(s) | Target Budget | Primary Optimization Mechanism |
| --- | --- | --- | --- |
| **Input & Simulation** | `Player`, `Vehicle`, `TrafficAndNPCs`, `PoliceAndChaos`, `Missions`, `SideActivities`, `DynamicEvents` | `≤ 2.2 ms` | 2D broad-phase AABB rejection + 2-pass relaxation; fixed 16 traffic + ≤ 5 patrol caps; O(1) district/water math |
| **World & FX CPU Update** | `HangzhouWorld`, `SkyAndWeather`, `CityDetails`, `ParticleSystem`, `SkidMarkManager`, `CameraRig` | `≤ 1.5 ms` | Static matrix freezing (`matrixAutoUpdate = false`); zero-GC scratch math objects; ring-buffered pools |
| **Audio & UI / HUD** | `AudioEngine`, `AmbientAudio`, `HUD`, `Minimap`, `HangzhouPhone` | `≤ 1.3 ms` | Native Web Audio thread scheduling; dirty-checked DOM updates; lightweight 2D canvas minimap |
| **Shadow Pass (GPU)** | Directional Sun/Moon `PCFSoftShadowMap` | `≤ 2.5 ms` | Tight player-centered shadow camera frustum; disabled entirely in `fast` preset |
| **Main Geometry & Shaders (GPU)** | Opaque City, `Landmarks`, `WaterShader`, Instanced Foliage/Props, Vehicles | `≤ 6.0 ms` | `InstancedMesh` batching for trees, lamps, props, particles; shared materials & procedural canvas textures |
| **Adaptive PostFX & Composite** | `PostFX` (UnrealBloom), Tone Mapping, Present | `≤ 2.5 ms` | Half-resolution bloom mip chain on `balanced`; full bypass on `fast`; DPR clamped to `≤ 2.0` |
| **Headroom** | Browser compositor / Electron IPC / GC safety margin | `≥ 0.67 ms` | Zero per-frame heap allocations in hot loops |

### Key Rendering Optimization Pillars

1. **InstancedMesh Pooling & Zero-GC Hot Loops:**
   - `ParticleSystem` allocates two fixed `THREE.InstancedMesh` buffers (`NORMAL_POOL_SIZE = 140` for drift smoke/wakes, `ADDITIVE_POOL_SIZE = 140` for nitro flames/sparks) plus `4` pooled EMP shockwave rings, using `THREE.DynamicDrawUsage` and pre-allocated scratch `Matrix4`/`Vector3`/`Quaternion`/`Euler`/`Color` instances so emitting/updating particles allocates **zero heap objects per frame**.
   - `HangzhouWorld` and `CityDetails` batch hundreds of willow trees, urban street trees, streetlamps, bollards, and neon fixtures into `InstancedMesh` draw calls.
   - `SkidMarkManager` writes drift quads into a fixed-capacity ring buffer (`BufferAttribute` range upload) to avoid creating or disposing geometries during long drifts.
2. **Static Matrix Freezing:**
   - At the end of `HangzhouWorld` construction, `optimizeStaticMatrices()` traverses the static city hierarchy, computes `obj.updateMatrix()` once, and sets `obj.matrixAutoUpdate = false` (skipping subtrees flagged `userData.isDynamic = true` such as animated landmarks, collectibles, garage rings, and West Lake pleasure boats). This eliminates thousands of redundant Three.js matrix recalculations every frame.
3. **Adaptive PostFX Bloom & Quality Presets:**
   - Players (or low-FPS adaptive scaling) can switch between three presets exposed in the settings menu:

| Quality Preset | Pixel Ratio (`DPR`) | Shadow Map | PostFX Bloom Pipeline | Weather / Particle Density |
| --- | --- | --- | --- | --- |
| **`high`** | `min(devicePixelRatio, 2.0)` | Enabled (`PCFSoftShadowMap`, 2048²) | Full-resolution UnrealBloom pass + ACES Filmic | 100% rain streaks & full city detail |
| **`balanced`** *(Default)* | `min(devicePixelRatio, 1.5)` | Enabled (`PCFSoftShadowMap`, 1024²) | Half-resolution bloom pass with moderate threshold | 70% rain density, optimal Steam Deck / laptop balance |
| **`fast`** | `1.0` | Disabled | PostFX bloom bypassed → direct `WebGLRenderer.render()` | 40% rain density, maximum battery / integrated GPU FPS |

---

## 4. Steamworks & Electron IPC Security Boundary

Desktop builds wrap the Vite web bundle inside Electron (`electron/main.cjs`) with optional native `steamworks.js` integration. To keep the Chromium renderer strictly sandboxed while still providing Steam Achievements, Steam Cloud saves, Steam Overlay, and Rich Presence, the runtime enforces a **zero-Node-in-Renderer** IPC boundary.

### Process & IPC Security Boundary Diagram

```mermaid
flowchart LR
    subgraph Renderer["Renderer Process (Untrusted Web Context)"]
        direction TB
        GameLoop["HangzhouViceGame (src/Game.ts)"]
        Bridge["SteamBridge (src/platform/steamBridge.ts)"]
        LocalStore["Browser localStorage (Fallback Cache)"]
        GamepadAPI["navigator.getGamepads (W3C Gamepad + Dual-Rumble)"]
        GameLoop --> Bridge
        Bridge --> LocalStore
        Bridge --> GamepadAPI
    end

    subgraph Preload["Isolated Preload Context (electron/preload.cjs)"]
        CB["contextBridge.exposeInMainWorld('steamAPI', ...)"]
        Whitelist["5 Whitelisted Async Invoke Channels Only"]
        CB --> Whitelist
    end

    subgraph Main["Electron Main Process (Privileged Node.js Context)"]
        direction TB
        IPC["ipcMain.handle(...) Validators"]
        SteamNative["steamworks.js Native C++ SDK (AppID / Overlay)"]
        UserDataFS["Local userData FS (hangzhou_vice_save.json)"]
        IPC --> SteamNative
        IPC -->|"Fallback if Steam offline"| UserDataFS
    end

    Bridge -->|"window.steamAPI (Structured Clone Only)"| CB
    Whitelist -->|"ipcRenderer.invoke()"| IPC
```

### Security & Resilience Guarantees

1. **Strict Chromium Isolation (`electron/main.cjs`):**
   - `contextIsolation: true` and `nodeIntegration: false` prevent any script inside the renderer from accessing `require`, `process`, `fs`, or Electron internals directly.
   - `backgroundThrottling: false` preserves consistent frame timing and audio clock continuity during window focus changes or Steam Overlay activation.
   - Steam Overlay WebGL2 compatibility switches (`in-process-gpu`, `disable-direct-composition`, `enable-webgl`, `ignore-gpu-blocklist`) are configured strictly in the main process prior to `app.whenReady()`.
2. **Minimal Whitelisted IPC Surface (`electron/preload.cjs`):**
   - `contextBridge` exposes only five narrow, promise-based RPC methods on `window.steamAPI`:
     - `getInfo()` → `ipcRenderer.invoke('steam:info')`
     - `unlockAchievement(id)` → `ipcRenderer.invoke('steam:unlockAchievement', id)`
     - `setRichPresence(key, value)` → `ipcRenderer.invoke('steam:setRichPresence', key, value)`
     - `cloudWrite(jsonText)` → `ipcRenderer.invoke('steam:cloudWrite', jsonText)`
     - `cloudRead()` → `ipcRenderer.invoke('steam:cloudRead')`
   - No raw `ipcRenderer`, arbitrary file paths, or shell commands are ever exposed to the renderer.
3. **Graceful 3-Tier Persistence & Schema Sanitization (`src/platform/steamBridge.ts`):**
   - **Write Path:** Persists simultaneously to `localStorage` (`hangzhou_vice_save_v1`) and asynchronously to `window.steamAPI.cloudWrite(json)` (which writes to Steam Cloud first, falling back to Electron `app.getPath('userData')/hangzhou_vice_save.json`).
   - **Read Path:** Prefers Steam Cloud / Electron `userData`, gracefully falling back to `localStorage`, and finally `DEFAULT_SAVE_DATA`.
   - **Input Validation:** Every loaded JSON payload passes through `mergeSaveData()`, which validates finite numeric bounds, deduplicates arrays, filters achievements against `VALID_ACHIEVEMENTS`, and coerces unknown language/weather enums to safe defaults.
4. **Pure Web Compatibility:**
   - When running in a standard browser where `window.steamAPI` is `undefined`, `SteamBridge` degrades seamlessly with zero errors, keeping full W3C Gamepad + dual-rumble support and `localStorage` persistence active.

---

## 5. Automated QA & Verification Architecture

Pure simulation, spatial data, localization, and Wave-3 subsystem contracts are validated natively on **Node 22+** with built-in TypeScript type-stripping and zero external test runner overhead:

- `node tests/gameplayLogic.test.ts` — Verifies the 6 story chapters, cheat code detector, drift combo tracker, 10-landmark discovery lore codex, and 100% `zh`/`en` i18n key parity.
- `node tests/wave3Systems.test.ts` — Verifies all 5 Hangzhou speed traps (spatial bounds, dry land/bridge placement, speed targets, rewards, runtime trigger/cooldown/payout math), `PhotoModeController` filters & bilingual labels, `CameraRig` mode labels & framing math, `Portraits` SVG markup validity for all main characters, `CityDetails` road intersection geometry, and `WATER_LEVEL` hydrographic consistency.

Both suites install a lightweight `node:module` `registerHooks` resolver so extensionless TypeScript imports inside `src/` execute directly under Node ESM without a separate build step.
