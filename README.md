# Stomp Your Own Town

Type any real town. The game pulls its actual buildings, roads and water from **OpenStreetMap**, turns them into a 3D city, and lets **GRUMBLOR, the Municipal Dragon** (an original, procedurally built winged dragon) stomp, fly, dive-bomb and breathe fire on it. A news ticker names the real streets as they're hit, and at the end you get an insurance claim that totals the damage in silly units.

**Play:** https://westkitty.github.io/stomp-your-own-town/

![Grumblor over the real terrain and aerial imagery of Niles, Michigan (v3 Ultra)](docs/v3-hero.png)

## How it works
- **Geocoding:** Nominatim. All calls are serialised at most 1 per second and cached in `localStorage`. Browsers identify the app with the page Referer, since they can't set a User-Agent. The bake script sends a custom `StompYourOwnTown/1.0` User-Agent.
- **Map data:** one Overpass query fetches buildings, roads, water and coastline within 600 m. If a server fails, the game tries the next one: overpass-api.de, then private.coffee, then mail.ru, then kumi. The processed city is cached in IndexedDB.
- **City:** buildings are extruded with three.js from `height`, `building:height` or `building:levels`. Where those are missing, the default comes from the building type. All buildings share one merged mesh. Roads are ribbons sized by highway class. Water polygons and rivers are drawn, and the sea comes from OSM coastline direction. Trees and cars are procedural and instanced, and the cars drive the real roads.
- **Destruction:** each building gets an oriented box fracture plan when the city loads. Hits lop off the top floors, and when a building runs out of HP it collapses into chunks. cannon-es simulates the chunks. Once they settle, they freeze into a static instanced rubble mesh. There are also dust particles, craters, shockwave rings and camera shake.
- **Dragon:** GRUMBLOR is built in code (no model files): four legs, a segmented neck, horned head with an opening jaw and glowing eyes, an 11-segment tail with glowing spines, and membrane wings that fold on the back when walking and flap in flight. Small buildings get trampled just by walking.
- **Graphics (v2):** Low / Medium / High / Ultra presets plus Auto (picks from the GPU name; steps down if the frame rate stays under 28 fps). Low is the original v1 renderer. Medium and up add a Preetham sun-and-sky with PMREM image-based lighting, soft shadow maps, ACES tone mapping, fog, procedural building facades (windows, storefronts, cornices) whose windows light up at dusk, pitched roofs from `roof:shape`/`roof:colour`, textured grass/asphalt/sidewalks, lane markings, reflective animated water, OSM parks/forests/trees and street lamps. High adds bloom; Ultra adds GTAO ambient occlusion and 4K shadows. Time of day: golden hour, midday or dusk.
- **Photoreal (v3):** the town sits on **real ground**. Elevation comes from AWS Terrain Tiles (Terrarium), so hills and riverbanks are real; buildings, roads, trees, cars, lamps, physics, decals and the dragon all follow it. Medium and up drape **real aerial imagery** under the town: USDA NAIP orthophotos for US towns (public domain, baked for the demo towns, fetched live for searches) or Sentinel-2 cloudless for elsewhere (EOX, CC BY-NC-SA, fetched live only, never redistributed). Roads blend the photo with asphalt and lane markings, and roofs take their colour from the photo. Facades use CC0 ambientCG PBR sets (brick, wood siding, concrete, plaster) picked from OSM `building:material` or the building type, with roughness, AO and bump. High/Ultra add Poly Haven HDRI skies for lighting and reflections, with the shadow-casting sun placed where the photographed sun is; soft VSM shadows; windows with interior-mapped rooms behind reflective glass; instanced 3D trees (ez-tree), placed from OSM and from tree canopy detected in the imagery; noise-shaded, sun-lit smoke and fire; settling dust that drifts on the wind; and heat haze over fires. Ultra adds depth of field, lens dirt, slight chromatic aberration and film grain. GRUMBLOR gets a continuous sculpted hide swept along the animated skeleton, with a scale normal map, iridescent sheen, belly plates and veined wing membranes that glow when back-lit. If any of these sources fails to load, the game falls back to the v2 procedural ground and sky.
- **Destruction effects:** cannon-es debris coloured from each building's walls, roof and glass; dust, smoke, fire, sparks and embers (GPU point sprites); buildings that keep burning; scorch and crater decals; shockwave rings; camera shake; screen-space dust haze.

## Controls
| Move | Keyboard | Gamepad (standard) | Touch |
|---|---|---|---|
| Move | WASD / arrows | Left stick | Left joystick |
| Jump, then double jump | Space, Space | A, A | JUMP |
| Fly (toggle) | V | LB | FLY |
| Climb / descend in flight | hold Space / hold C | hold A / LT | ▲ UP / ▼ DOWN |
| Fire breath (stamina bar) | hold B | hold RT | hold BREATH |
| Slam (ground) / dive-bomb (in the air) | X | B | SLAM |
| Stomp | F | X | STOMP |
| Tail swipe | T | RB | TAIL |
| Roar | R | Y | ROAR |
| Camera | Q/E, drag, wheel | Right stick | Drag, pinch |
| Controls card | H or ? | | ? button |

Slams from higher up make a bigger shockwave. Fire breath sets buildings, trees and cars alight and drains the stamina bar; it locks for a second if you empty it. Graphics and time of day are on the start screen and behind the ⚙ button. URL options: `?quality=low|medium|high|ultra`, `?mood=golden|day|dusk`, `?tone=aces|agx`, `?exp=<exposure multiplier>`.
- **Demo towns** are pre-baked in `public/towns/`, so they load instantly: Niles MI, Duncan BC, Chicago Loop and Santa Monica. Re-bake them with `npm run bake`.

## Develop
```
npm install
npm run dev        # local dev server
npm run build      # static site in dist/
node tests/play.mjs niles duncan chicago   # Playwright smoke + perf (needs `npm run preview`)
node tests/moves.mjs niles duncan chicago  # triggers every dragon move, checks 0 console errors
node tests/fps.mjs niles duncan chicago    # FPS per graphics preset
SECONDS=40 node tests/capture2.mjs         # deterministic v2 gameplay frame capture
```

Performance numbers: see [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Attribution
Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL. Geocoding by Nominatim, and data via the Overpass API. These are free community services, so please be gentle with them. Code is MIT licensed. Full asset credits, with licences: [CREDITS.md](CREDITS.md). In short:
- Aerial imagery (US): USDA FSA NAIP via USGS The National Map, public domain.
- Satellite imagery (outside the US, live only): Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0.
- Elevation: Terrain Tiles on AWS (Mapzen/Tilezen Terrarium; USGS 3DEP, SRTM, GMTED2010, ETOPO1 and others).
- HDRI skies: Poly Haven, CC0 (Greg Zaal, Jarod Guest).
- Facade and asphalt textures: ambientCG, CC0.
- 3D trees: ez-tree by Daniel Greenheck, MIT (bark from Poly Haven and TextureCan, CC0).
- The dragon, effects, scales and wing veins are original procedural work.
