# Stomp Your Own Town: performance note

Measured on 2026-12-05 with Playwright 1.65 driving headless Chromium on the build box at 1280×720.

**Important:** the box has no GPU. Every frame was drawn by **SwiftShader, a software (CPU) WebGL renderer** (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))`). These numbers are a worst-case floor. A MacBook Air M1 or a Galaxy Tab S9 Ultra renders on a real GPU and should run much faster. Real-device frame rates are **not yet measured**.

| Town | Buildings (real OSM) | Triangles | Page load | Tap to playable | FPS idle | FPS during rampage | Destroyed in 20 s test | Headlines naming real streets | Console errors |
|---|---|---|---|---|---|---|---|---|---|
| Niles, Michigan | 451 | 8,277 | 118 ms | 323 ms | 26 | 24 (min 20) | 8 | 11 | 0 |
| Duncan, British Columbia | 562 | 13,049 | 54 ms | 199 ms | 30.7 | 23.1 (min 20) | 14 | 11 | 0 |
| Chicago Loop, Illinois | 482 | 24,730 | 57 ms | 221 ms | 30 | 24.2 (min 20) | 18 | 22 | 0 |
| Santa Monica, California | 185 | 7,544 | 51 ms | 199 ms | 37.9 | 23.8 (min 20) | 21 | 6 | 0 |

How each column was measured:
- **Page load:** `page.goto` to the `load` event, from the local preview server.
- **Tap to playable:** from clicking the quick-pick button to the first rendered frame (`__stomp.ready`). This covers the JSON fetch, extrusion, and scene build. Demo towns ship pre-baked, so no Overpass round trip is involved.
- **FPS:** the in-game counter, sampled every 0.5 s. "Idle" is 4 s looking at the intact town. "Rampage" is 20 s of scripted walking, stomps, tail swipes and roars, with physics debris live.
- The game's adaptive resolution dropped the pixel ratio to 0.75 on the software renderer, which is the designed behaviour on slow hardware. On a real GPU it stays at the device ratio, capped at 1.5.
- **Live search:** "Dowagiac, Michigan" was typed in the start screen and went through Nominatim, then Overpass. It was playable in about 25 s. The box can't reach overpass-api.de, so the game fell through to the mail.ru mirror. A second search for the same town loaded from the IndexedDB cache in 0.13 s.

Built-in caps that keep it at 30 fps or better on modest hardware:
- At most 1,600 buildings, closest to the centre first, within a 600 m radius.
- All buildings are one merged mesh, so one draw call.
- Trees and cars are instanced.
- Debris is capped at 420 live physics bodies. Bodies are frozen into a static instanced rubble mesh (14,000 max, one draw call) once they sleep or after 5 s.
- No shadow maps.
- Dust uses one points draw call.
- Pixel ratio is capped at 1.5, with adaptive downscaling below 32 fps.

Gameplay video: `stomp-your-own-town-niles-gameplay.mp4`, 40 s, 1280×720, H.264, 30 fps, silent. It was recorded in the game's deterministic capture mode (`?capture=1`), which advances exactly 1/30 s per frame while Playwright takes a screenshot of each frame. Software rendering is slow, so this produces true-speed footage. The input script walks toward the nearest building and uses stomp, tail swipe and roar on a timer.
