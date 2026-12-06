# Stomp Your Own Town: performance note (v2)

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
