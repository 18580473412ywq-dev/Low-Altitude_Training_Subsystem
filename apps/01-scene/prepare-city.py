"""Convert a Geofabrik Guangdong PBF and Mapzen terrain tiles into offline Shenzhen data.
Python 3.12, osmium, shapely, numpy and Pillow. See ASSETS.md for input and licensing.
"""

from collections import Counter, defaultdict
import base64, gzip, math, re, sys, struct
from io import BytesIO
from pathlib import Path

import numpy as np
import osmium as osm
import shapely as sh
from PIL import Image, ImageDraw

cache = Path(sys.argv[1])
pbf = cache / "guangdong.osm.pbf"
X, Z = 102800, 110750


def xy(lon, lat):
    return (lon - 114) * X, (22.55 - lat) * Z


def extract():
    fac = osm.geom.WKBFactory()
    areas = osm.FileProcessor(str(pbf)).with_areas(osm.filter.IdFilter([3464353]))
    for a in areas.with_filter(osm.filter.EntityFilter(osm.osm.AREA)):
        if not a.from_way() and a.orig_id() == 3464353:
            city = sh.from_wkb(fac.create_multipolygon(a))
    sh.prepare(city)
    features = []
    coast = []
    ways = (
        osm.FileProcessor(str(pbf))
        .with_locations()
        .with_filter(osm.filter.EntityFilter(osm.osm.WAY))
    )
    for w in ways.with_filter(
        osm.filter.KeyFilter(
            "building",
            "highway",
            "natural",
            "landuse",
            "leisure",
            "waterway",
            "aeroway",
        )
    ):
        if not w.nodes or not w.nodes[0].location.valid():
            continue
        p = w.nodes[0].location
        if not (113.4 < p.lon < 115.7 and 21.55 < p.lat < 23.3):
            continue
        t = w.tags
        typ = ""
        val = 0
        name = t.get("name", "")
        closed = w.is_closed()
        if t.get("natural") == "coastline":
            typ = "C"
        elif closed and t.get("building", "no") != "no":
            if not sh.contains_xy(city, p.lon, p.lat):
                continue
            typ = "B"
            val = (
                t.get("height", ""),
                t.get("building:levels", ""),
                t["building"],
                w.id,
            )
        elif "highway" in t and t.get("tunnel", "no") == "no":
            val = {
                "motorway": 17,
                "trunk": 15,
                "primary": 14,
                "secondary": 11,
                "tertiary": 9,
                "residential": 7,
                "service": 4,
                "unclassified": 6,
                "living_street": 5,
                "pedestrian": 5,
                "motorway_link": 8,
                "trunk_link": 8,
                "primary_link": 7,
                "secondary_link": 6,
                "tertiary_link": 5,
            }.get(t["highway"])
            if not val:
                continue
            typ = "R"
        elif t.get("aeroway") in ("runway", "taxiway"):
            typ = "R"
            val = 52 if t["aeroway"] == "runway" else 24
        elif closed and (
            t.get("natural") == "water"
            or t.get("landuse") in ("reservoir", "basin")
            or t.get("waterway") == "riverbank"
        ):
            typ = "W"
        elif (
            t.get("waterway") in ("river", "canal", "stream")
            and t.get("tunnel", "no") == "no"
        ):
            typ = "S"
            val = {"river": 24, "canal": 12, "stream": 4}[t["waterway"]]
        elif closed and (
            t.get("leisure") in ("park", "garden", "golf_course")
            or t.get("natural") in ("wood", "scrub", "grassland", "wetland")
            or t.get("landuse")
            in ("forest", "grass", "recreation_ground", "meadow", "orchard")
        ):
            typ = "G"
        elif closed and t.get("landuse") in (
            "industrial",
            "residential",
            "commercial",
            "retail",
            "construction",
        ):
            typ = "A"
        else:
            continue
        pts = [xy(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if len(pts) < 2:
            continue
        if typ == "C":
            coast.append(sh.LineString(pts))
            continue
        if typ in "RS":
            geo = sh.LineString(pts)
        elif len(pts) >= 4:
            geo = sh.Polygon(pts)
        else:
            continue
        features.append((typ, val, name, geo))
    print(Counter(row[0] for row in features), "coasts", len(coast))
    # Closed ways alone omit lakes and parks that consist of several OSM ways.
    areas = osm.FileProcessor(str(pbf)).with_areas(
        osm.filter.TagFilter(
            ("natural", "water"),
            ("leisure", "park"),
            ("landuse", "reservoir"),
            ("landuse", "forest"),
        )
    )
    for a in areas.with_filter(osm.filter.EntityFilter(osm.osm.AREA)):
        if a.from_way():
            continue
        shape = sh.from_wkb(fac.create_multipolygon(a))
        if not shape.intersects(sh.box(113.6, 22.25, 115.32, 22.96)):
            continue
        water = a.tags.get("natural") == "water" or a.tags.get("landuse") == "reservoir"
        for poly in shape.geoms:
            ring = sh.Polygon([xy(x, y) for x, y in poly.exterior.coords])
            features.append(("L" if water else "G", 0, "", ring))
            if water:
                for island in poly.interiors:
                    features.append(
                        ("U", 0, "", sh.Polygon([xy(x, y) for x, y in island.coords]))
                    )
    return features, coast


features, coast = extract()
bounds = sh.box(*xy(113.54, 23.08), *xy(115.51, 21.7))
edges = sh.union_all(
    [bounds.boundary] + [c.intersection(bounds) for c in coast if c.intersects(bounds)]
)
polys = sorted(sh.get_parts(sh.polygonize(sh.get_parts(edges))), key=lambda g: -g.area)


# A 100 m regular grid from Terrarium RGB tiles. Flatten the lowland for the demo.
terrain = np.zeros((1280, 1536))
for i in range(6):
    for j in range(5):
        tile = cache / f"t{835+i}-{444+j}.png"
        if not tile.exists():
            from urllib.request import urlretrieve

            urlretrieve(
                f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/{835+i}/{444+j}.png",
                tile,
            )
        a = np.array(Image.open(tile), dtype=float)
        terrain[j * 256 : j * 256 + 256, i * 256 : i * 256 + 256] = (
            a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
        )

left, top, right, bottom = -36000, -44000, 130000, 26000
lon = np.arange(left, right + 1, 100) / X + 114
lat = 22.55 - np.arange(top, bottom + 1, 100) / Z
ix = np.rint(((lon + 180) * 1024 / 360 - 835) * 256 - 0.5).astype(int)
iy = np.rint(
    ((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) * 512 - 444) * 256 - 0.5
).astype(int)
grid = terrain[np.ix_(iy, ix)]
grid = np.clip((grid - 48) * 1.04, 0, 1100)
grid = (grid * 4 + sum(np.roll(grid, s, d) for d in [0, 1] for s in [-1, 1])) / 8
grid = np.rint(grid).astype("<u2")
# Lightweight navigation layer, separate from the 3D surface.
overview = Image.new("RGB", ((right - left) // 40, (bottom - top) // 40), "#466353")
draw = ImageDraw.Draw(overview)


def trace(seq, color, line=False):
    pts = [((x - left) / 40, (y - top) / 40) for x, y in seq]
    if line:
        draw.line(pts, fill=color, width=1)
    else:
        draw.polygon(pts, fill=color)


# Chunks are 2 km squares. Coastline rings surround the sea, islands cut holes in it.
chunks = defaultdict(bytearray)
sea = next(g for g in polys if g.contains(sh.Point(*xy(113.96, 22.49)))).simplify(5)
sh.prepare(sea)
trace(sea.exterior.coords, "#103d59")
for hole in sea.interiors:
    trace(hole.coords, "#466353")


def put(i, j, kind, h, coords):
    pts = [(round((x - 2000 * i) * 2), round((z - 2000 * j) * 2)) for x, z in coords]
    if len(pts) < 2:
        return
    chunks[i, j] += struct.pack("<cHH", kind.encode(), round(h), len(pts))
    chunks[i, j] += np.asarray(pts, dtype="<i2").tobytes()


for i in range(left // 2000, right // 2000):
    for j in range(top // 2000, bottom // 2000):
        rect = sh.box(i * 2000, j * 2000, (i + 1) * 2000, (j + 1) * 2000)
        if not sea.intersects(rect):
            continue
        if sea.contains(rect):
            put(i, j, "O", 0, [(0 + i * 2000, 0 + j * 2000)] * 2)
            continue
        for p in sh.get_parts(sea.intersection(rect)):
            if p.geom_type != "Polygon":
                continue
            put(i, j, "W", 0, p.exterior.coords)
            for ring in p.interiors:
                put(i, j, "I", 0, ring.coords)
marks = {
    "中国华润大厦": ("J", 393),
    "平安金融中心": ("K", 599),
    "京基100": ("D", 442),
    "地王大厦": ("F", 384),
}
stats = Counter()
for kind, val, name, shape in features:
    x0, z0, x1, z1 = shape.bounds
    if x1 < left or x0 >= right or z1 < top or z0 >= bottom:
        continue
    if kind == "B":
        ht, lvl, use, ident = val
        if lvl == "0" and not ht:
            continue
        x, z = (x0 + x1) / 2, (z0 + z1) / 2
        if name in marks:
            kind, h = marks[name]
        else:
            h1 = re.match(r"^(\d+\.?\d*)\s*m?$", ht)
            l = re.match(r"^(\d+\.?\d*)$", lvl)
            if h1:
                h = float(h1[1])
            elif l:
                h = float(l[1]) * 3.2
            else:
                u = (ident * 2654435761 % 65536) / 65536
                h = {
                    "office": 75,
                    "commercial": 52,
                    "residential": 40,
                    "apartments": 56,
                    "industrial": 13,
                    "house": 10,
                    "school": 15,
                    "hospital": 27,
                    "garage": 4,
                    "roof": 4,
                    "warehouse": 10,
                    "train_station": 12,
                    "hotel": 48,
                }.get(use, 12 if (x1 - x0) * (z1 - z0) < 250 else 24)
                h = h * (0.55 + u * 1.05)
            h = min(620, max(3, h))
        if shape.area < 10:
            continue
        simple = shape.simplify(0.9)
        put(
            math.floor(x / 2000),
            math.floor(z / 2000),
            kind,
            h,
            list(simple.exterior.coords)[:-1],
        )
        stats[kind] += 1
        if h > 20:
            draw.point(((x - left) / 40, (z - top) / 40), fill="#90a69d")
        continue
    if kind == "R" and val < 6 and not (-30000 < x0 < 65000 and -37000 < z0 < 19000):
        continue
    if kind in "AGW" and shape.area < 120:
        continue
    g = shape.simplify(2 if kind in "RS" else 4, preserve_topology=False)
    if g.is_empty:
        continue
    if kind == "R" and val >= 11:
        trace(g.coords, "#a1b5b2", True)
    if kind in "WL" and g.geom_type == "Polygon":
        trace(g.exterior.coords, "#103d59")
    for i in range(max(-18, math.floor(x0 / 2000)), min(65, math.floor(x1 / 2000) + 1)):
        for j in range(
            max(-22, math.floor(z0 / 2000)), min(13, math.floor(z1 / 2000) + 1)
        ):
            clipped = (
                g
                if x1 - x0 < 2500 and z1 - z0 < 2500
                else sh.clip_by_rect(
                    g, i * 2000 - 30, j * 2000 - 30, i * 2000 + 2030, j * 2000 + 2030
                )
            )
            for obj in sh.get_parts(clipped):
                if obj.geom_type == "Polygon":
                    put(i, j, kind, 0, obj.exterior.coords)
                elif obj.geom_type == "LineString":
                    put(i, j, kind, val, obj.coords)
    stats[kind] += 1
print(stats)
buf = BytesIO()
overview.save(buf, format="PNG", optimize=True)
raw = bytearray(grid.tobytes())
raw += struct.pack("<I", len(buf.getvalue())) + buf.getvalue()
for (i, j), chunk in chunks.items():
    raw += struct.pack("<bbI", i, j, len(chunk)) + chunk
print("raw", len(raw))
out = base64.b64encode(gzip.compress(raw, compresslevel=5, mtime=0)).decode()
Path("assets/shenzhen.js").write_text(
    '// Derived from OpenStreetMap contributors (ODbL 1.0) and Mapzen terrain. See ASSETS.md.\nwindow.shenzhenData="'
    + out
    + '";\n',
    encoding="ascii",
    newline="\n",
)
print(len(out))
