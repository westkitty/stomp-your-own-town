# Stomp Your Own Town

Type any real town. The game pulls its actual buildings, roads and water from **OpenStreetMap**, turns them into a 3D city, and lets **GRUMBLOR, the Municipal Menace** (an original, chunky low-poly kaiju) flatten it. A news ticker names the real streets as they're hit, and at the end you get an insurance claim that totals the damage in silly units.

**Play:** https://westkitty.github.io/stomp-your-own-town/

![Niles, Michigan, after Grumblor](docs/niles-aftermath.png)

## How it works
- **Geocoding:** Nominatim. All calls are serialised at most 1 per second and cached in `localStorage`. Browsers identify the app with the page Referer, since they can't set a User-Agent. The bake script sends a custom `StompYourOwnTown/1.0` User-Agent.
- **Map data:** one Overpass query fetches buildings, roads, water and coastline within 600 m. If a server fails, the game tries the next one: overpass-api.de, then private.coffee, then mail.ru, then kumi. The processed city is cached in IndexedDB.
- **City:** buildings are extruded with three.js from `height`, `building:height` or `building:levels`. Where those are missing, the default comes from the building type. All buildings share one merged mesh. Roads are ribbons sized by highway class. Water polygons and rivers are drawn, and the sea comes from OSM coastline direction. Trees and cars are procedural and instanced, and the cars drive the real roads.
- **Destruction:** each building gets an oriented box fracture plan when the city loads. Hits lop off the top floors, and when a building runs out of HP it collapses into chunks. cannon-es simulates the chunks. Once they settle, they freeze into a static instanced rubble mesh. There are also dust particles, craters, shockwave rings and camera shake.
- **Monster:** stomp (Space / STOMP), tail swipe (F / TAIL), roar (R / ROAR). Move with WASD or arrow keys, or the touch joystick on the left. Turn the camera with Q/E or by dragging, and zoom with the wheel or a pinch. Small buildings get trampled just by walking.
- **Demo towns** are pre-baked in `public/towns/`, so they load instantly: Niles MI, Duncan BC, Chicago Loop and Santa Monica. Re-bake them with `npm run bake`.

## Develop
```
npm install
npm run dev        # local dev server
npm run build      # static site in dist/
node tests/play.mjs niles duncan chicago   # Playwright smoke + perf (needs `npm run preview`)
SECONDS=40 node tests/capture.mjs          # deterministic gameplay frame capture
```

Performance numbers: see [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Attribution
Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL. Geocoding by Nominatim, and data via the Overpass API. These are free community services, so please be gentle with them. Code is MIT licensed. The monster is original.
