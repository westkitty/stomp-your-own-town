# Stomp Your Own Town: performance note (v3 photoreal)

Measured on 2026-12-06 with Playwright 1.65 driving headless Chromium at 1280×720 and pixel ratio 1, on the build box, using the same wall-clock method as v2 (`tests/fps.mjs`: 5 s idle, then 12 s of scripted rampage, `adaptive=0`). Single runs on a shared box; expect at least ±20% noise.

**No GPU.** Every frame was drawn by **SwiftShader, a software (CPU) WebGL renderer**. v3's Medium, High and Ultra add real-imagery ground, displaced terrain, PBR facades with interior-mapped windows, HDRI lighting, VSM shadows, millions of 3D tree triangles (High/Ultra) and a heavier post stack (Ultra: GTAO, depth of field, lens and grain). On a CPU rasteriser those presets run at well under 6 fps, and the Ultra runs often finished only one or two frames in a 5 to 12 s window. **Frame rates on real GPUs are not measured; whether High/Ultra hold 30-60 fps on real hardware is unverified.** On SwiftShader, Auto still picks **Low**, and Low is unchanged from v2 (no imagery, terrain, HDRI, trees or new post), which is why it stays at v1/v2 speed.

## Results (fps, average, worst 1-second window in brackets)

| Town | Preset | Idle | Rampage | Console errors |
|---|---|---|---|---|
| Niles, MI | **Low** | 26.3 (19) | 10.2 (4.3) | 0 |
| Niles, MI | Medium | 3 (2.7) | 3.3 (2.7) | 0 |
| Niles, MI | High | 5.7 (0.4) | 0.6 (0.3) | 0 |
| Niles, MI | Ultra | <0.3 (1 frame) | 1.8 (0.3) | 0 |
| Duncan, BC | **Low** | 39.3 (39) | 12.2 (3.8) | 0 |
| Duncan, BC | Medium | 2.4 (2.2) | 2.6 (1.2) | 0 |
| Duncan, BC | High | 1.3 (0.7) | 0.4 (0.4) | 0 |
| Duncan, BC | Ultra | <0.3 (1 frame) | <0.3 (2 frames) | 0 |
| Chicago Loop | **Low** | 23.9 (22) | 11.6 (7) | 0 |
| Chicago Loop | Medium | 1.1 (0.8) | 1.7 (1) | 0 |
| Chicago Loop | High | 5.6 (0.4) | 0.5 (0.2) | 0 |
| Chicago Loop | Ultra | <0.3 (1 frame) | <0.3 (1 frame) | 0 |

**Low against v2 Low** (v2 table below), idle / rampage: Niles 26.3 / 10.2 vs 21.2 / 9.8; Duncan 39.3 / 12.2 vs 19.1 / 11.0; Chicago 23.9 / 11.6 vs 26.8 / 13.9. That is parity within run-to-run noise.

## What each preset turns on in v3
| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Ground | v1 flat | real aerial imagery + real terrain | same | same |
| Facades | Lambert (v1 look) | ambientCG PBR + bump | + interior-mapped windows | same |
| Sky / lighting | flat colour | Preetham sky + PMREM | Poly Haven HDRI, sun from HDRI | same |
| Shadows | none | PCF soft | VSM soft | VSM, 4K |
| Trees | v1 trees (300) | v2 trees (600) | ez-tree 3D trees (900) | 3D trees (1400) |
| Dragon | v2 | v3 sculpted hide | same | same |
| Smoke/fire | v1/v2 sprites | noise-shaded lit smoke and fire, lingering dust | + heat haze | same |
| Post | none | ACES, FXAA, grade | + bloom | + GTAO, depth of field, lens dirt, chromatic aberration, film grain |

Motion blur was in the brief but is **not implemented**.

## Other checks (v3)
- `tests/moves.mjs` on High: every move (jump, double jump, stomp, tail, roar, held fire breath, slam, flight, climb, airborne breath, dive-bomb) registered on Niles, Duncan and Chicago, with 0 console errors.
- `tests/fps.mjs`: 0 console errors on all 12 town×preset runs.
- `stomp-photoreal-v3.mp4` was rendered **offline** in deterministic capture mode (exactly 1/30 s per frame), Ultra, so it plays at true game speed even though each frame took seconds to draw in software. It is not a real-time recording.

---

# Previous: performance note (v2)

Measured on 2026-12-06 with Playwright 1.65 driving headless Chromium at 1280×720 and pixel ratio 1, on the build box.

**No GPU.** Every frame below was drawn by **SwiftShader, a software (CPU) WebGL renderer** (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))`). These numbers are a worst-case floor and say little about a real GPU. Medium, High and Ultra are designed for real GPUs (shadow maps, image-based lighting, bloom, GTAO), and on a CPU rasteriser they run at 1–7 fps. **Real-device frame rates are not measured.** On SwiftShader, Auto picks **Low** by design.

## How FPS is measured
`tests/fps.mjs` counts browser animation frames against wall-clock time (a `requestAnimationFrame` counter injected before the page loads), so it doesn't depend on the game's own counter. Each run is 5 s idle looking at the intact town, then 12 s of scripted rampage: walk to the nearest building, then stomp, tail, roar, slam and fire breath. Adaptive quality is off (`adaptive=0`), so each preset is measured as-is. These are single runs on a shared box, so expect about ±20% noise.

**Correction to the v1 note:** the v1 note reported 23–38 fps. Those figures came from the in-game counter, which added up per-frame time clamped to 50 ms, so it over-reported on slow frames. v2 fixes that counter, which also drives Auto's step-down. The "v1" rows below re-measure the live v1 site with the same wall-clock method.

## Results (fps, average, with the worst 1-second window in brackets)

| Town | Preset | Idle | Rampage | Console errors |
|---|---|---|---|---|
| Niles, MI | v1 (live site) | 24.2 (17.0) | 14.7 (10.0) | 0 |
| Niles, MI | **Low** | 21.2 (14.1) | 9.8 (6.1) | 0 |
| Niles, MI | Medium | 1.6 (0.9) | 2.4 (0.7) | 0 |
| Niles, MI | High | 1.4 (1.2) | 1.9 (0.8) | 0 |
| Niles, MI | Ultra | 0.5 (0.5) | 0.6 (0.5) | 0 |
| Duncan, BC | v1 (live site) | 23.5 (16.7) | 12.5 (9.0) | 0 |
| Duncan, BC | **Low** | 19.1 (12.2) | 11.0 (6.3) | 0 |
| Duncan, BC | Medium | 6.4 (0.8) | 2.2 (0.8) | 0 |
| Duncan, BC | High | 1.3 (1.0) | 1.6 (0.8) | 0 |
| Duncan, BC | Ultra | 0.9 (0.7) | 0.7 (0.6) | 0 |
| Chicago Loop | v1 (live site) | 21.8 (10.5) | 11.1 (5.4) | 0 |
| Chicago Loop | **Low** | 26.8 (19.4) | 13.9 (8.2) | 0 |
| Chicago Loop | Medium | 6.8 (1.0) | 1.7 (0.9) | 0 |
| Chicago Loop | High | 6.2 (1.2) | 1.1 (0.8) | 0 |
| Chicago Loop | Ultra | 5.2 (0.5) | 0.6 (0.5) | 0 |

Low against v1, rampage average: Niles −33%, Duncan −12%, Chicago +25%. Taken together that is roughly v1 parity within run-to-run noise, but Niles was slower in this run. Low keeps v1's Lambert materials, no shadows, no post-processing and no sky, and adds fewer particles, at most 300 trees, and burning buildings.

## Presets
| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Pixel ratio cap | 1.0 | 1.25 | 1.5 | 2.0 |
| Materials | Lambert (v1 look) | PBR, procedural facades, lit windows | same | same |
| Sky + IBL | flat colour | Preetham sky + PMREM | same | same |
| Shadows | none | 1024 | 2048 | 4096 |
| Post | none | ACES, FXAA, grade, vignette, dust haze | + bloom | + bloom + GTAO |
| Particles | 45% | 75% | 100% | 130% |
| Trees / street lamps | 300 / 0 | 600 / 120 | 900 / 220 | 1400 / 320 |

Auto picks the preset from the WebGL renderer string:
- SwiftShader or software → Low
- Recent mobile GPUs → Medium; other touch devices → Low
- Old Intel HD → Medium
- RTX, RX 6000+, Apple M2 Pro and up → Ultra
- Anything else → High

After that, Auto steps down one preset if the frame rate averages under 28 fps for 3 s.

## Other checks
- `tests/moves.mjs` triggers jump, double jump, stomp, tail, roar, held fire breath, ground slam, flight toggle, climb, airborne breath, descend and dive-bomb on Niles, Duncan and Chicago (High preset). Every move registered on all three towns, with 0 console errors.
- `tests/shots.mjs` captures deterministic before and after screenshots with the same camera and the same scripted stomps.
- Gameplay video `stomp-graphics-v2.mp4`: 40 s, 1280×720, H.264, 30 fps, silent, High preset, golden hour then dusk. It was recorded in deterministic capture mode (`?capture=1`, exactly 1/30 s per frame), so it plays at true game speed even though the box renders each frame in software.
