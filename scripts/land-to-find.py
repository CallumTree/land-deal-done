"""Land to find on the map before a site is drawn: public/land.

Two things, both under the Open Government Licence:
 - land councils have set aside for homes in their local plans. Nobody
   publishes one map of it, so scripts/land/plans.json lists each council
   that gives out its outlines, and only the ones that say the licence is open.
   Where a council's written plan lists its sites but it hasn't released the
   outlines ("list"), each is a spot we found ourselves from the plan's words.
 - England's brownfield registers, from Planning Data: a point for each site,
   without an outline. Sites that already have permission are left out,
   because most of them have been built.

  pip install pyogrio geopandas shapely convertbng
  python3 scripts/land-to-find.py /tmp/england-maps
  python3 scripts/land-to-find.py lists       (only the councils' lists, no downloads)

The browser reads these files straight off the site, a 20 km square at a time.
"""

import collections
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.parse
import zipfile

import geopandas as gpd
import numpy as np
import shapely
from convertbng.cutil import convert_bng

OUT = "public/land"
SQUARE_M = 20_000
THIN_M = 0.5
# Smaller than this isn't somewhere to lay out a road and homes.
LEAST_HA = 0.1
LEAST_BROWNFIELD_HA = 0.05
HOMES = re.compile(r"hous|resid|dwell|mixed|garden|strategic growth|living", re.I)
NOT_HOMES = re.compile(r"employment site|general employment|office|gypsy|travell|showpeople|retail only|open space", re.I)


def curl(url):
    return subprocess.run(["curl", "-sSfL", "--retry", "2", "-m", "120", url], check=True, capture_output=True).stdout


def on_the_grid(shapes):
    def move(xy):
        e, n = convert_bng(xy[:, 0].copy(), xy[:, 1].copy())
        return np.column_stack([e, n])

    return shapely.transform(shapes, move)


def arcgis(url):
    """In the grid the council drew it in, so nothing is moved on the way."""
    rows, shapes, start = [], [], 0
    while True:
        page = json.loads(curl(f"{url}/query?where=1%3D1&outFields=*&f=json&resultOffset={start}&resultRecordCount=500"))
        if "error" in page:
            raise SystemExit(f"{url}: {page['error']}")
        grid = page.get("spatialReference", {})
        for f in page["features"]:
            rings = (f.get("geometry") or {}).get("rings")
            if rings:
                rows.append(f["attributes"])
                # Outlines go one way round and holes the other. Building by area sorts out which is which.
                shapes.append(shapely.build_area(shapely.MultiLineString([r for r in rings if len(r) > 3])))
        start += len(page["features"])
        if not page.get("exceededTransferLimit") or not page["features"]:
            break
    shapes = np.array(shapes, dtype=object)
    if grid.get("latestWkid", grid.get("wkid")) in (3857, 102100):
        r = 20037508.342789244
        shapes = on_the_grid(shapely.transform(shapes, lambda xy: np.column_stack([xy[:, 0] / r * 180, np.degrees(2 * np.arctan(np.exp(xy[:, 1] / r * np.pi)) - np.pi / 2)])))
    return rows, shapes


def file(url):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "a.gpkg" if url.endswith(".gpkg") else "a.zip")
        with open(path, "wb") as f:
            f.write(curl(url))
        if path.endswith(".zip"):
            shp = next(n for n in zipfile.ZipFile(path).namelist() if n.lower().endswith(".shp"))
            path = f"zip://{path}!{shp}"
        g = gpd.read_file(path)
    return g.drop(columns="geometry").to_dict("records"), shapely.force_2d(g.geometry.values)


def wfs(url, kind):
    text = curl(f"{url}?" + urllib.parse.urlencode({"service": "WFS", "version": "1.1.0", "request": "GetFeature", "typename": kind})).decode()
    short = kind.split(":")[1]
    rows, shapes = [], []
    for member in re.findall(rf"<{kind}>(.*?)</{kind}>", text, re.S):
        rows.append(dict(re.findall(r"<\w+:(\w+)>([^<]*)</", member)))
        rings = [np.array(r.split(), float).reshape(-1, 2) for r in re.findall(r"<gml:posList>(.*?)</gml:posList>", member, re.S)]
        shapes.append(shapely.build_area(shapely.MultiLineString(rings)))
    if not rows:
        raise SystemExit(f"nothing in {short}")
    return rows, np.array(shapes, dtype=object)


def words(v):
    t = re.sub(r"\s+", " ", "" if v is None or str(v) in ("nan", "None") else str(v)).strip(" ,.")
    return t if t != t.upper() or len(t) < 5 else t.title()


def number(v):
    m = re.search(r"\d[\d,]*(\.\d+)?", "" if v is None else str(v))
    n = round(float(m.group().replace(",", ""))) if m else 0
    return n if n > 0 else None


def allocated(plans):
    out = []
    for i, plan in enumerate(plans):
        before = len(out)
        for g in plan.get("get", []):
            rows, shapes = arcgis(g["arcgis"]) if "arcgis" in g else wfs(g["wfs"], g["type"]) if "wfs" in g else file(g["file"])
            for row, shape in zip(rows, shapes):
                use = words(row.get(g.get("use"))) if "use" in g else ""
                if "use" in g and (NOT_HOMES.search(use) or not HOMES.search(use)):
                    continue
                name = re.sub(g["strip"], "", words(row.get(g["name"]))) if "strip" in g else words(row.get(g.get("name")))
                place = words(row.get(g.get("place")))
                if place and place.lower() not in name.lower():
                    name = f"{name}, {place}"
                homes = g.get("homes")
                low, high = (number(row.get(homes[0])), number(row.get(homes[1]))) if isinstance(homes, list) else (number(row.get(homes)), None) if homes else (None, None)
                if "says" in g:
                    said = str(row.get(g["says"]) or "")
                    m = re.match(r"\D{0,25}?(\d[\d,]*)(?:\s*(?:-|–|to)\s*(\d[\d,]*))?\s*(?:\w+\s){0,2}(?:dwell|home|unit)", said, re.I)
                    low, high = (number(m.group(1)), number(m.group(2))) if m else (None, None)
                mixed = g.get("mixed") or bool(re.search(r"mixed", use, re.I))
                # Each separate piece can be tapped by itself. The homes are for all of them together.
                parts = [q for q in shapely.get_parts(shapely.make_valid(shapely.simplify(shapely.force_2d(shape), THIN_M))) if q.geom_type == "Polygon" and q.area >= LEAST_HA * 10_000]
                for part in parts:
                    out.append({"p": i, "n": name[:90], "h": [low, high] if high and high != low else low, "m": mixed, "k": len(parts), "shape": part})
        print(f"{plan['council']}: {len(out) - before}")
    return out


def brownfield(folder):
    councils = {}
    path = os.path.join(folder, "local-authority.json")
    if not os.path.exists(path):
        names = {}
        for kind in ("local-authority", "national-park-authority", "development-corporation"):
            page = json.loads(curl(f"https://www.planning.data.gov.uk/entity.json?dataset={kind}&limit=500&field=name&field=entity"))
            names |= {str(e["entity"]): e["name"] for e in page["entities"]}
        with open(path, "w") as f:
            json.dump(names, f)
    councils = json.load(open(path))
    path = os.path.join(folder, "brownfield-land.geojson")
    if not os.path.exists(path):
        with open(path, "wb") as f:
            f.write(subprocess.run(["curl", "-sSfL", "--compressed", "https://files.planning.data.gov.uk/dataset/brownfield-land.geojson"], check=True, capture_output=True).stdout)
    features = json.load(open(path))["features"]
    xy = np.array([f["geometry"]["coordinates"] for f in features], float)
    e, n = convert_bng(xy[:, 0].copy(), xy[:, 1].copy())
    today = datetime.date.today().isoformat()
    # Some councils' own coordinates put a site out at sea or in another country.
    border = os.path.join(folder, "border.geojson")
    if not os.path.exists(border):
        with open(border, "wb") as f:
            f.write(subprocess.run(["curl", "-sSfL", "--compressed", "https://files.planning.data.gov.uk/dataset/border.geojson"], check=True, capture_output=True).stdout)
    england = shapely.union_all(shapely.simplify(gpd.read_file(border).geometry.values, 0.0005))
    shapely.prepare(england)
    ashore = shapely.contains_xy(england, xy[:, 0], xy[:, 1])
    out, seen = [], set()
    for f, x, y, there in zip(features, e, n, ashore):
        p = collections.defaultdict(str, {k: v or "" for k, v in f["properties"].items()})
        status = p["planning-permission-status"].lower()
        if (p["end-date"] and p["end-date"] <= today) or not np.isfinite(x) or not there:
            continue
        # Only the ones still waiting for permission, or that say nothing about it.
        if not (status in ("", "submitted") or status.startswith(("not-", "non-", "pending"))) or p["planning-permission-type"].lower().startswith(("full", "outline", "reserved", "completed")):
            continue
        ha = float(p["hectares"]) if re.fullmatch(r"\d*\.?\d+", p["hectares"]) else 0
        if ha < LEAST_BROWNFIELD_HA or ha > 500:
            continue
        name = words(p["site-address"]) or words(p["name"])
        # The same site put on again in a later year, under another number.
        where = (round(x / 25), round(y / 25))
        if where in seen:
            continue
        seen.add(where)
        low, high = number(p["minimum-net-dwellings"]), number(p["maximum-net-dwellings"])
        year = (p["start-date"] or p["entry-date"])[:4]
        out.append({"x": round(x), "y": round(y), "n": name[:90], "a": ha, "h": [low, high] if low and high and high != low else high or low, "y4": year if year >= "2016" else "", "c": councils.get(p["organisation-entity"], ""), "w": status.startswith(("pending", "submitted"))})
    print(f"brownfield: {len(out)}")
    return out


def packed(ring, e0, n0):
    xy = np.round((np.asarray(ring.coords)[:-1] - (e0, n0)) * 10).astype(int)
    return np.vstack([xy[:1], np.diff(xy, axis=0)]).ravel().tolist()


def write(name, what):
    with open(f"{OUT}/{name}.json", "w") as f:
        json.dump(what, f, separators=(",", ":"), ensure_ascii=False)


def read(name):
    return json.load(open(f"{OUT}/{name}.json"))


# Every one of them as a dot, in hundreds of metres, for when the whole country is in view.
def dots(points):
    return [int(v // 100) for p in points for v in p]


def main(folder):
    os.makedirs(folder, exist_ok=True)
    plans = json.load(open("scripts/land/plans.json"))
    sites, points = allocated(plans), brownfield(folder)
    squares = {}
    for k, s in enumerate(sites):
        w, b, e, t = (int(v // SQUARE_M) for v in s["shape"].bounds)
        for x in range(w, e + 1):
            for y in range(b, t + 1):
                e0, n0 = x * SQUARE_M, y * SQUARE_M
                item = {"i": k, "p": s["p"], "n": s["n"], "r": [packed(r, e0, n0) for r in [s["shape"].exterior, *s["shape"].interiors]]}
                squares.setdefault((x, y), ([], []))[0].append(item | ({"h": s["h"]} if s["h"] else {}) | ({"m": 1} if s["m"] else {}) | ({"k": s["k"]} if s["k"] > 1 else {}))
    for p in points:
        squares.setdefault((p["x"] // SQUARE_M, p["y"] // SQUARE_M), ([], []))[1].append([p["x"], p["y"], p["n"], p["a"], p["h"], p["y4"], p["c"], int(p["w"])])
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        os.remove(os.path.join(OUT, old))
    for (x, y), (a, b) in squares.items():
        write(f"{x}-{y}", {"set": a, "brown": b})
    write("all", {"set": dots(s["shape"].representative_point().coords[0] for s in sites), "brown": dots((p["x"], p["y"]) for p in points)})
    print(f"{len(sites)} set aside, {len(points)} brownfield")
    lists(datetime.date.today().isoformat())


def lists(copied):
    """Put the listed sites into the files, in place of any already there, and write what the files cover."""
    plans = json.load(open("scripts/land/plans.json"))
    there = {f[:-5] for f in os.listdir(OUT) if f[0].isdigit()}
    spots = {}
    for i, plan in enumerate(plans):
        for s in json.load(open(plan["list"])) if "list" in plan else []:
            x, y = s["at"]
            spots.setdefault(f"{x // SQUARE_M}-{y // SQUARE_M}", []).append([x, y, f"{s['name']}, {s['place']}", s["hectares"], s["homes"], i, s.get("note", ""), int(s.get("public", False))])
    for k in there | set(spots):
        was = read(k) if k in there else {"set": [], "brown": []}
        now = {"set": was["set"], "brown": was["brown"]} | ({"spot": spots[k]} if k in spots else {})
        if now != was:
            write(k, now)
    all_spots = [s for k in sorted(spots) for s in spots[k]]
    write("all", read("all") | {"spot": dots(s[:2] for s in all_spots)})
    keep = ("council", "plan", "year", "url", "draft", "unknown", "codes", "part")
    write("about", {"copied": copied, "squares": sorted(there | set(spots), key=lambda k: [int(v) for v in k.split("-")]), "plans": [{k: p[k] for k in keep if k in p} for p in plans]})
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f"{len(all_spots)} from lists, {len(there | set(spots))} squares, {size / 1e6:.1f} MB")


# "lists" leaves everybody's outlines as they are, and needs no downloads.
if sys.argv[1] == "lists":
    lists(read("about")["copied"])
else:
    main(sys.argv[1])
