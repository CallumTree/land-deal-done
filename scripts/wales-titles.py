"""The outlines of registered land in Wales, from HM Land Registry, for
src/lib/ourCopy/server.ts: data/wales.

England's are on Planning Data, so they're asked for as they're needed.
Wales's aren't anywhere we can ask, but the Land Registry gives out the lot
as one file for each council. This cuts them into the same 10 km National
Grid squares as England's planning maps.

Download each Welsh council's zip by hand or by link from
https://use-land-property-data.service.gov.uk/datasets/inspire/download
into one folder, then:

  pip install shapely
  python3 scripts/wales-titles.py /tmp/wales-titles

They come out monthly. The licence (Open Government, with two lines we have
to show wherever the outlines are) is in every zip.
"""

import datetime
import gzip
import json
import os
import re
import sys
import zipfile

import numpy as np
import shapely

SQUARE_M = 10_000
THIN_M = 0.3
OUT = "data/wales"


def read(path):
    with zipfile.ZipFile(path) as z:
        text = z.read("Land_Registry_Cadastral_Parcels.gml").decode()
    for member in text.split("<wfs:member>")[1:]:
        number = re.search(r"<LR:INSPIREID>(\d+)<", member).group(1)
        rings = [np.fromstring(r, sep=" ").reshape(-1, 2) for r in re.findall(r"<gml:posList>([^<]*)<", member)]
        yield int(number), rings


def packed(ring, e0, n0):
    xy = np.round((ring - (e0, n0)) * 10).astype(int)
    return np.vstack([xy[:1], np.diff(xy, axis=0)]).ravel().tolist()


def main(folder):
    seen, squares = set(), {}
    zips = sorted(f for f in os.listdir(folder) if f.endswith(".zip"))
    if len(zips) != 22:
        raise SystemExit(f"{len(zips)} councils of 22")
    for name in zips:
        for number, rings in read(os.path.join(folder, name)):
            # Land on the line between two councils is in both their files.
            if number in seen:
                continue
            seen.add(number)
            shape = shapely.simplify(shapely.Polygon(rings[0], rings[1:]), THIN_M)
            rings = [np.asarray(r.coords)[:-1] for r in [shape.exterior, *shape.interiors]]
            (w, s), (e, n) = (np.floor(f(rings[0], axis=0) / SQUARE_M).astype(int) for f in (np.min, np.max))
            # Whole in every square it touches, because a tap wants the whole of it.
            for x in range(w, e + 1):
                for y in range(s, n + 1):
                    if (w, s) != (e, n) and not shape.intersects(shapely.box(x * SQUARE_M, y * SQUARE_M, (x + 1) * SQUARE_M, (y + 1) * SQUARE_M)):
                        continue
                    squares.setdefault((x, y), []).append((number, [packed(r, x * SQUARE_M, y * SQUARE_M) for r in rings]))
        print(name, len(seen), flush=True)
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        os.remove(os.path.join(OUT, old))
    size = 0
    for (x, y), found in squares.items():
        # In the Land Registry's own order, so a square nothing changed in comes out the same.
        text = json.dumps({"title": [["", [rings]] for _, rings in sorted(found, key=lambda f: f[0])]}, separators=(",", ":")).encode()
        data = gzip.compress(text, 9, mtime=0)
        size += len(data)
        with open(f"{OUT}/{x}-{y}.json.gz", "wb") as f:
            f.write(data)
    with open(f"{OUT}/about.json", "w") as f:
        json.dump({"copied": datetime.date.today().isoformat(), "from": "https://use-land-property-data.service.gov.uk/datasets/inspire", "licence": "Open Government Licence v3.0", "titles": len(seen)}, f, indent=1)
        f.write("\n")
    print(f"{len(seen)} titles, {len(squares)} squares, {size / 1e6:.1f} MB")


main(sys.argv[1])
