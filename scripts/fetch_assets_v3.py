#!/usr/bin/env python3
"""v3 asset pipeline. All sources are keyless and free; licences are listed in CREDITS.md.
- ambientCG (CC0) wall + asphalt PBR sets -> 2x2 atlases (albedo; roughness/AO/height packed)
- Poly Haven (CC0) sky HDRIs (2k .hdr), one per time-of-day mood
- USGS NAIP orthoimagery (public domain) for US demo towns -> <town>-naip.jpg (EPSG:4326 extent, linear in lon/lat)
- AWS Terrain Tiles / Terrarium (open data) -> <town>-terrain.json heightmap (decimetres, relative to centre)
Duncan BC is outside NAIP; its imagery (EOX Sentinel-2 cloudless, CC BY-NC-SA) is fetched at runtime, never bundled.
"""
import io, json, math, os, sys, urllib.request, zipfile
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
CACHE = os.path.join(ROOT, 'raw-v3'); os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'StompYourOwnTown/3.0 (+https://github.com/westkitty/stomp-your-own-town)'}
E = 1100  # half-extent in metres of imagery/terrain around the town centre

def get(url, name):
    p = os.path.join(CACHE, name)
    if not os.path.exists(p):
        print('GET', url, flush=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r: data = r.read()
        open(p, 'wb').write(data)
    return open(p, 'rb').read()

def ambientcg_atlas():
    sets = [('Bricks076C', 'brick'), ('WoodSiding008', 'siding'), ('Concrete034', 'concrete'), ('Plaster001', 'plaster')]
    S = 1024; alb = Image.new('RGB', (S * 2, S * 2)); pack = Image.new('RGB', (S * 2, S * 2))
    for i, (aid, _) in enumerate(sets):
        z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={aid}_1K-JPG.zip', f'{aid}_1K-JPG.zip')))
        names = z.namelist(); pick = lambda key: next((n for n in names if key in n and n.lower().endswith(('.jpg', '.png'))), None)
        col = Image.open(z.open(pick('_Color'))).convert('RGB').resize((S, S))
        rough = Image.open(z.open(pick('_Roughness'))).convert('L').resize((S, S))
        aon = pick('_AmbientOcclusion'); ao = Image.open(z.open(aon)).convert('L').resize((S, S)) if aon else Image.new('L', (S, S), 255)
        dn = pick('_Displacement'); disp = Image.open(z.open(dn)).convert('L').resize((S, S)) if dn else Image.new('L', (S, S), 128)
        x, y = (i % 2) * S, (i // 2) * S
        alb.paste(col, (x, y)); pack.paste(Image.merge('RGB', (rough, ao, disp)), (x, y))
    alb.save(os.path.join(PUB, 'assets', 'walls_albedo.jpg'), quality=86); pack.save(os.path.join(PUB, 'assets', 'walls_rah.jpg'), quality=90)
    z = zipfile.ZipFile(io.BytesIO(get('https://ambientcg.com/get?file=Asphalt031_1K-JPG.zip', 'Asphalt031_1K-JPG.zip')))
    n = next(n for n in z.namelist() if '_Color' in n); Image.open(z.open(n)).convert('RGB').save(os.path.join(PUB, 'assets', 'asphalt_albedo.jpg'), quality=86)
    print('atlas ok')

HDRIS = {'golden': 'qwantani_late_afternoon_puresky', 'day': 'kloofendal_48d_partly_cloudy_puresky', 'dusk': 'qwantani_dusk_2_puresky'}
def hdris():
    for mood, hid in HDRIS.items():
        d = get(f'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/{hid}_2k.hdr', f'{hid}_2k.hdr')
        open(os.path.join(PUB, 'assets', f'sky_{mood}.hdr'), 'wb').write(d)
    print('hdri ok')

def extent(lat, lon):
    kx = 111320 * math.cos(math.radians(lat)); kz = 110540
    return lon - E / kx, lat - E / kz, lon + E / kx, lat + E / kz

def naip(town, lat, lon, size=3072):
    w, s, e, n = extent(lat, lon)
    # fetched as a 4x4 mosaic of 768 px tiles (large single requests intermittently 502/504)
    import time
    G = 4; t = size // G; img = Image.new('RGB', (size, size))
    for gy in range(G):
        for gx in range(G):
            x0 = w + (e - w) * gx / G; x1 = w + (e - w) * (gx + 1) / G; y1 = n - (n - s) * gy / G; y0 = n - (n - s) * (gy + 1) / G
            url = ('https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'
                   f'?bbox={x0},{y0},{x1},{y1}&bboxSR=4326&imageSR=4326&size={t},{t}&format=jpg&f=image')
            tile = None
            for attempt in range(6):
                try: tile = Image.open(io.BytesIO(get(url, f'{town}-naip-g{G}-{gx}-{gy}-{t}.jpg'))).convert('RGB'); break
                except Exception as ex: print('retry', town, gx, gy, ex, flush=True); time.sleep(8 * (attempt + 1))
            if tile is None: raise SystemExit(f'NAIP tile {gx},{gy} failed for {town}')
            img.paste(tile, (gx * t, gy * t))
    img.save(os.path.join(PUB, 'towns', f'{town}-naip.jpg'), quality=82); print(town, 'naip', img.size)

def terrain(town, lat, lon, n=129, z=14):
    w, s, e, nn = extent(lat, lon)
    def tile_xy(lat_, lon_):
        t = 2 ** z; x = (lon_ + 180) / 360 * t
        y = (1 - math.log(math.tan(math.radians(lat_)) + 1 / math.cos(math.radians(lat_))) / math.pi) / 2 * t
        return x, y
    tiles = {}
    def height(lat_, lon_):
        x, y = tile_xy(lat_, lon_); tx, ty = int(x), int(y)
        if (tx, ty) not in tiles:
            tiles[(tx, ty)] = Image.open(io.BytesIO(get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png', f'terr-{z}-{tx}-{ty}.png'))).convert('RGB')
        im = tiles[(tx, ty)]; px = min(255.0, (x - tx) * 256); py = min(255.0, (y - ty) * 256)
        x0, y0 = int(px), int(py); x1, y1 = min(255, x0 + 1), min(255, y0 + 1); fx, fy = px - x0, py - y0
        def h(ix, iy): r, g, b = im.getpixel((ix, iy)); return r * 256 + g + b / 256 - 32768
        return (h(x0, y0) * (1 - fx) + h(x1, y0) * fx) * (1 - fy) + (h(x0, y1) * (1 - fx) + h(x1, y1) * fx) * fy
    h0 = max(0.0, height(lat, lon)); out = []
    for j in range(n):
        la = nn - (nn - s) * j / (n - 1)  # row 0 = north (z = -E)
        for i in range(n):
            lo = w + (e - w) * i / (n - 1); out.append(round((max(0.0, height(la, lo)) - h0) * 10))  # clamp bathymetry to sea level
    json.dump({'E': E, 'n': n, 'h': out, 'h0': round(h0, 1), 'src': 'AWS Terrain Tiles (Terrarium) z%d' % z}, open(os.path.join(PUB, 'towns', f'{town}-terrain.json'), 'w'), separators=(',', ':'))
    print(town, 'terrain range m', min(out) / 10, max(out) / 10)

if __name__ == '__main__':
    what = sys.argv[1:] or ['atlas', 'hdri', 'towns']
    if 'atlas' in what: ambientcg_atlas()
    if 'hdri' in what: hdris()
    if 'towns' in what:
        for town in (os.environ.get('TOWNS') or 'niles,duncan,chicago,santamonica').split(','):
            c = json.load(open(os.path.join(PUB, 'towns', f'{town}.json')))
            terrain(town, c['lat'], c['lon'])
            if town != 'duncan': naip(town, c['lat'], c['lon'])
