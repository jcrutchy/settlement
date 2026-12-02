#!/usr/bin/env python3
"""Builds the real Earth as a grid of 10 km x 10 km tiles, in one of two projections (--projection):
  sinusoidal (default)  maps/earth-10km.bin.gz and maps/earth-10km.json
  mercator              maps/earth-mercator-10km.bin.gz and maps/earth-mercator-10km.json

This is an offline, run-once data tool. The game never runs it and never needs Python: it only loads the two files it writes.
Needs numpy, scipy and pillow:  pip install numpy scipy pillow
Run:  python3 tools/mkearth.py [--projection sinusoidal|mercator] [--maxlat 85.0511] [--data DIR] [--preview out.png]

Projection sinusoidal (equal-area). Every tile covers the same 100 km2 wherever it is, so deposits and yields mean the same thing
everywhere. Tile (0, 0) is lon 0, lat 0. x grows east, y grows south. Along the equator, and along the central meridian, it is true to scale.
    lat = -y * KM / R         lon = x * KM / (R * cos(lat))

Projection mercator (conformal; the familiar web-map look, with straight meridians and parallels). Tile (0, 0) is still lon 0, lat 0, and a
tile is 10 km x 10 km only at the equator: it covers 10 km x 10 km * cos(lat) of ground, so land far from the equator is stretched (Greenland
looks huge). The game does not compensate for that yet. Latitudes beyond --maxlat (default 85.0511, which makes the raster square) are cut off.
    lon = x * KM / R          lat = 2 * atan(exp(-y * KM / R)) - 90 degrees       (y and lat in radians where the formula needs it)

Sources (all public domain, fetched on first run into --data):
  Natural Earth 1:10m  land, lakes, rivers            github.com/nvkelso/natural-earth-vector
  Blue Marble (NASA)   land cover colour               } bundled in the PyPI package basemap-data
  ETOPO1 (NOAA)        hypsometric tint (uplands)      }
  shaded relief        ruggedness (hills and mountains)}
"""
import argparse, gzip, io, json, math, os, sys, urllib.request, zipfile
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, convolve

Image.MAX_IMAGE_PIXELS = None
R, KM = 6371.0088, 10.0
MAXLAT = 85.0511287798                                        # where Mercator is cut off: the latitude that makes the world square
PROJ = "sinusoidal"
W = H = OX = OY = 0


def setup(proj, maxlat=MAXLAT):  # sets the raster size for a projection: 4003 x 2002 tiles sinusoidal, 4003 x 4003 Mercator at the default cut-off
    global PROJ, W, H, OX, OY
    PROJ = proj; W = round(2 * math.pi * R / KM)
    H = round(2 * R * math.asinh(math.tan(math.radians(maxlat))) / KM) if proj == "mercator" else round(math.pi * R / KM)
    OX, OY = W // 2, H // 2


setup("sinusoidal")
SUB = 4                                                       # samples per tile edge (16 per tile)
NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
RIVER_MAX_RANK = 5                                            # Natural Earth scalerank: 1 = biggest rivers; higher ranks are too small for a 10 km tile

# Palette written to the meta file. "t": a terrain id placed as it is. "e"/"m": pseudo elevation and moisture handed to the game's own
# terrain rules, so ore beds and clay banks still appear as blobs inside hills and along shores, exactly as on generated maps.
PALETTE = [
    {"name": "ocean", "t": "ocean"}, {"name": "lake", "t": "lake"}, {"name": "river", "t": "river"},
    {"name": "ice", "t": "ice"}, {"name": "desert", "t": "desert"},
    {"name": "hills", "e": 0.8, "m": 0.3}, {"name": "plain", "e": 0.5, "m": 0.2}, {"name": "forest", "e": 0.5, "m": 0.8},
    {"name": "shore plain", "e": 0.41, "m": 0.2}, {"name": "shore forest", "e": 0.41, "m": 0.8},
]
OCEAN, LAKE, RIVER, ICE, DESERT, HILLS, PLAIN, FOREST, SPLAIN, SFOREST = range(10)

STARTS = [  # name, lon, lat: where a new game may begin (the game picks the nearest spot that meets its own start rules). Needs forest and hills nearby, so no deserts.
    ("Rhine delta", 4.9, 52.0), ("Thames valley", -1.3, 51.6), ("Loire", 0.5, 47.3), ("Rhone", 4.8, 45.0), ("Po valley", 10.5, 45.1), ("Danube bend", 19.0, 47.5),
    ("Vistula", 20.5, 52.0), ("Dnieper", 31.0, 49.5), ("Volga", 44.0, 51.5), ("Ganges", 82.0, 25.8), ("Yangtze", 112.0, 30.5), ("Yellow River", 114.5, 35.0),
    ("Mekong", 105.0, 12.0), ("Honshu", 138.0, 36.0), ("Mississippi", -90.5, 35.5), ("Ohio valley", -83.0, 39.0), ("Great Lakes", -82.0, 43.0), ("Hudson", -74.0, 42.0),
    ("Amazon", -60.0, -3.3), ("Parana", -58.5, -33.0), ("Zambezi", 28.0, -16.0), ("Murray-Darling", 144.0, -34.5), ("Canterbury plains", 172.0, -43.5),
]


def tile_ll(xk, yk):
    """Latitude, longitude (degrees) and a validity mask for points given in km east and south of tile (0, 0)'s corner, in the current projection."""
    if PROJ == "mercator":
        lon = np.degrees(xk / R); lat = np.degrees(2 * np.arctan(np.exp(-yk / R)) - math.pi / 2)
        return lat, lon, np.abs(lon) <= 180.0
    phi = yk / R; lat = -np.degrees(phi); c = np.cos(phi)
    lon = np.degrees(xk / (R * np.maximum(c, 1e-6)))
    return lat, lon, (np.abs(phi) <= math.pi / 2) & (np.abs(lon) <= 180.0)


def ll_tile(lon, lat):
    """The tile (x, y) that holds a longitude and latitude, in the current projection."""
    if PROJ == "mercator":
        return math.floor(math.radians(lon) * R / KM), math.floor(-R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / KM)
    phi = -math.radians(lat)
    return math.floor(math.radians(lon) * R * math.cos(phi) / KM), math.floor(phi * R / KM)


def fetch(data):
    os.makedirs(data, exist_ok=True)
    for n in ("ne_10m_land", "ne_10m_lakes", "ne_10m_rivers_lake_centerlines"):
        p = os.path.join(data, n + ".geojson")
        if not os.path.exists(p):
            print("downloading", n); urllib.request.urlretrieve(NE + n + ".geojson", p)
    imgs = [os.path.join(data, f) for f in ("bmng.jpg", "etopo1.jpg", "shadedrelief.jpg")]
    if not all(os.path.exists(p) for p in imgs):
        print("downloading basemap-data from PyPI (about 30 MB)")
        meta = json.load(urllib.request.urlopen("https://pypi.org/pypi/basemap-data/json"))
        url = next(u["url"] for u in meta["urls"] if u["filename"].endswith(".whl"))
        with zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(url).read())) as z:
            for n in z.namelist():
                if n.split("/")[-1] in ("bmng.jpg", "etopo1.jpg", "shadedrelief.jpg"):
                    open(os.path.join(data, n.split("/")[-1]), "wb").write(z.read(n))
    return imgs


def px(lon, lat, w, h): return ((lon + 180.0) / 360.0 * w, (90.0 - lat) / 180.0 * h)


def polys(features):
    for f in features:
        g = f["geometry"]
        if g is None: continue
        for p in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]): yield p


def mask(path, sw, sh, lines=False, keep=lambda p: True):
    img = Image.new("L", (sw, sh), 0); d = ImageDraw.Draw(img)
    feats = json.load(open(path))["features"]
    if lines:
        for f in feats:
            if not keep(f["properties"]) or f["geometry"] is None: continue
            gs = f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiLineString" else [f["geometry"]["coordinates"]]
            for ln in gs: d.line([px(a, b, sw, sh) for a, b in ln], fill=1, width=1)
    else:
        for p in polys(feats):
            d.polygon([px(a, b, sw, sh) for a, b in p[0]], fill=1)
            for hole in p[1:]: d.polygon([px(a, b, sw, sh) for a, b in hole], fill=0)
    return np.asarray(img, dtype=np.uint8)


def build(data, preview):
    bm_p, et_p, sh_p = fetch(data)
    sw, sh = 10800, 5400  # 2 arcmin
    print("rasterising land, lakes and rivers")
    land = mask(os.path.join(data, "ne_10m_land.geojson"), sw, sh)
    lake = mask(os.path.join(data, "ne_10m_lakes.geojson"), sw, sh)
    river = mask(os.path.join(data, "ne_10m_rivers_lake_centerlines.geojson"), sw, sh, lines=True,
                 keep=lambda p: p.get("featurecla") == "River" and (p.get("scalerank") or 99) <= RIVER_MAX_RANK)
    bm = np.asarray(Image.open(bm_p).convert("RGB"), dtype=np.int16)
    et = np.asarray(Image.open(et_p).convert("RGB"), dtype=np.int16)
    rl = np.asarray(Image.open(sh_p).convert("L"), dtype=np.float32)
    ew, eh, rw, rh = bm.shape[1], bm.shape[0], rl.shape[1], rl.shape[0]
    cls = np.zeros((H, W), np.uint8); hills = np.zeros((H, W), bool)
    off = (np.arange(SUB) + 0.5) / SUB - 0.5                 # sub-sample offsets within a tile, in tiles
    band = 40
    print("sampling", W * H, "tiles")
    for j0 in range(0, H, band):
        j1 = min(H, j0 + band)
        jj, ii = np.meshgrid(np.arange(j0, j1), np.arange(W), indexing="ij")
        # sub-sample positions, shape (rows, cols, SUB, SUB)
        yk = ((jj[..., None, None] - OY + 0.5 + off[:, None]) * KM)
        xk = ((ii[..., None, None] - OX + 0.5 + off[None, :]) * KM)
        yk, xk = np.broadcast_arrays(yk, xk)
        lat, lon, ok = tile_ll(xk, yk)
        n = ok.sum((2, 3)).astype(np.float32)
        lon = np.clip(lon, -179.999, 179.999); lat = np.clip(lat, -89.999, 89.999)
        def at(a, w, h): return a[np.clip(((90 - lat) / 180 * h).astype(int), 0, h - 1), np.clip(((lon + 180) / 360 * w).astype(int), 0, w - 1)]
        lnd, lak, riv = at(land, sw, sh) > 0, at(lake, sw, sh) > 0, at(river, sw, sh) > 0
        b, e = at(bm, ew, eh), at(et, ew, eh)
        r, g, bl = b[..., 0], b[..., 1], b[..., 2]; mean = (r + g + bl) / 3.0
        ice = (np.minimum(np.minimum(r, g), bl) >= 190) & (mean >= 205)
        desert = ~ice & (((r > 1.12 * g) & (mean >= 85)) | ((r > 1.4 * g) & (mean >= 65)))
        forest = ~ice & ~desert & (g >= 0.95 * r) & (mean < 38)   # farmland is lighter green (mean 45-60) than forest (20-37)
        er, eg, eb = e[..., 0], e[..., 1], e[..., 2]; emax, emin = e.max(-1), e.min(-1)
        up = ~ice & (((eb < 48) & (er > eg)) | (((emax - emin) < 35) & ((er + eg + eb) / 3.0 < 175)))
        shade = at(rl, rw, rh)
        den = np.maximum(n, 1)
        def frac(m): return (m & ok).sum((2, 3)) / den
        def mean_ok(a): return (a * ok).sum((2, 3)) / den
        sm = mean_ok(shade); rug = np.sqrt(np.maximum(mean_ok(shade ** 2) - sm ** 2, 0))
        f_land, f_lake, f_ice, f_des, f_for, f_up = frac(lnd), frac(lak), frac(ice & lnd), frac(desert & lnd), frac(forest & lnd), frac(up & lnd)
        f_riv = frac(riv)
        out = np.full(f_land.shape, OCEAN, np.uint8)
        is_land = f_land >= 0.4
        land_cls = np.where(f_for >= 0.4, FOREST, PLAIN)
        land_cls = np.where(f_des >= 0.5, DESERT, land_cls)
        land_cls = np.where(f_ice >= 0.5, ICE, land_cls)
        land_cls = np.where(f_riv > 0, RIVER, land_cls)
        out = np.where(is_land, land_cls, out)
        out = np.where(f_lake >= 0.45, LAKE, out)
        out = np.where(n == 0, OCEAN, out)
        cls[j0:j1] = out
        hills[j0:j1] = is_land & (f_ice < 0.5) & (f_riv == 0) & ((f_up >= UP) | (rug >= RUG))
        if (j0 // band) % 10 == 0: print(f"  row {j1}/{H}")
    # hills must form a body: a lone rugged or tinted tile is noise, not a range
    nb = convolve(hills.astype(np.uint8), np.ones((3, 3), np.uint8), mode="constant") - hills
    hills &= nb >= MINNB
    cls = np.where(hills & np.isin(cls, (PLAIN, FOREST, DESERT)), HILLS, cls)
    # land next to water becomes "shore" land, where clay banks can form
    water = np.isin(cls, (OCEAN, LAKE, RIVER))
    near = binary_dilation(water, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], bool))
    cls = np.where(near & (cls == PLAIN), SPLAIN, cls); cls = np.where(near & (cls == FOREST), SFOREST, cls)
    return cls.astype(np.uint8)


RUG, UP, MINNB = 13.0, 0.6, 3  # hills: hillshade std dev (0-255) or share of uplands-tinted samples, and how many of the 8 neighbours must agree


def write(cls, out, preview):
    os.makedirs(out, exist_ok=True)
    raw = cls.tobytes()
    mid = "earth-mercator-10km" if PROJ == "mercator" else "earth-10km"
    with gzip.GzipFile(os.path.join(out, mid + ".bin.gz"), "wb", compresslevel=9, mtime=0) as f: f.write(raw)
    starts = [{"name": name, "x": ll_tile(lo, la)[0], "y": ll_tile(lo, la)[1]} for name, lo, la in STARTS]
    merc = PROJ == "mercator"; mid = "earth-mercator-10km" if merc else "earth-10km"
    meta = {"id": mid, "name": "Earth (Mercator, 10 km at the equator)" if merc else "Earth (10 km tiles)", "file": mid + ".bin.gz", "w": W, "h": H, "ox": OX, "oy": OY, "km": KM, "radiusKm": R,
            "projection": PROJ, **({"wrap": True} if merc else {}), "edge": "ocean", "palette": PALETTE, "starts": starts,
            "credits": "Natural Earth (public domain), NASA Blue Marble, NOAA ETOPO1. Built with tools/mkearth.py."}
    json.dump(meta, open(os.path.join(out, mid + ".json"), "w"), indent=1)
    ip = os.path.join(out, "index.json")  # the list the game offers in New Game; other maps' entries are kept
    idx = [m for m in (json.load(open(ip)) if os.path.exists(ip) else []) if m["id"] != meta["id"]]
    idx.append({"id": meta["id"], "name": meta["name"], "starts": [s["name"] for s in starts], **({"wrap": True} if merc else {})})
    json.dump(idx, open(ip, "w"), indent=1)
    print("wrote", os.path.getsize(os.path.join(out, mid + ".bin.gz")), "bytes (gz) for", len(raw), "tiles")
    if preview:
        col = np.array([(29, 78, 137), (43, 108, 176), (59, 130, 196), (235, 240, 245), (194, 164, 90), (107, 114, 128), (77, 124, 58), (31, 90, 46), (96, 150, 70), (40, 110, 60)], np.uint8)
        Image.fromarray(col[cls]).save(preview); print("preview", preview)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--data", default=os.path.join(os.path.dirname(__file__), "earth-data"))
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "maps")); ap.add_argument("--preview"); ap.add_argument("--rug", type=float, default=RUG)
    ap.add_argument("--projection", choices=("sinusoidal", "mercator"), default="sinusoidal"); ap.add_argument("--maxlat", type=float, default=MAXLAT)
    a = ap.parse_args(); RUG = a.rug; setup(a.projection, a.maxlat)
    write(build(a.data, a.preview), a.out, a.preview)
