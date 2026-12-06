# Credits and licences

| What | Source | Licence | How it is used |
|---|---|---|---|
| Buildings, roads, water, trees, lamps | © OpenStreetMap contributors, via Overpass API | ODbL 1.0 | Fetched live; demo towns baked in `public/towns/*.json`. Attribution always on screen. |
| Geocoding | Nominatim (OSM Foundation) | Usage policy (≤1 req/s) | Live searches only |
| US aerial imagery | USDA Farm Service Agency NAIP, USGS The National Map `USGSNAIPImagery` ImageServer | Public domain (US Government work) | Baked for Niles, Chicago and Santa Monica (`public/towns/*-naip.jpg`); fetched live for US searches |
| Non-US satellite imagery | Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024) | CC BY-NC-SA 4.0 | Fetched live at runtime only (Duncan and non-US searches); never bundled or redistributed; non-commercial game |
| Elevation | Terrain Tiles on AWS (Mapzen/Tilezen Terrarium); sources include USGS 3DEP, SRTM, GMTED2010, ETOPO1, Canada CDEM and others | Open data, attribution required (see registry.opendata.aws/terrain-tiles) | Baked heightmaps for the demo towns (`public/towns/*-terrain.json`); decoded live for searches |
| HDRI skies | Poly Haven: `qwantani_late_afternoon_puresky`, `kloofendal_48d_partly_cloudy_puresky`, `qwantani_dusk_2_puresky` by Greg Zaal (photography) and Jarod Guest (processing) | CC0 | `public/assets/sky_*.hdr` (2K) |
| Facade PBR | ambientCG: Bricks076C, WoodSiding008, Concrete034, Plaster001 | CC0 | Packed into `public/assets/walls_albedo.jpg` and `walls_rah.jpg` by `scripts/fetch_assets_v3.py` |
| Asphalt | ambientCG Asphalt031 | CC0 | `public/assets/asphalt_albedo.jpg` |
| 3D trees | [ez-tree](https://github.com/dgreenheck/ez-tree) v1.1.0 by Daniel Greenheck | MIT | Lazy-loaded on High/Ultra. Bark textures in the package come from Poly Haven and TextureCan (CC0, per the package README). The leaf textures ship under the package's MIT licence; their original source is not stated (unverified). |
| Engine | three.js, cannon-es | MIT | |
| Dragon GRUMBLOR, effects, scale and vein textures, lens dirt | Original procedural code in this repo | MIT | No model files |
