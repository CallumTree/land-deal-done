"""How dense are the estates really built here, and does being nearby tell you?

  python3 -I scripts/estate-density.py <domestic certificates .csv> <osopenuprn .csv>

Needs numpy, scipy and shapely. The second file is OS OpenUPRN (OS Data Hub,
free, Open Government Licence): a map position for every property reference.
Addresses and postcodes are never read. Don't commit either file.

An estate is 10 or more new homes, each within 45m of the next. Its land is
the ground within about half a plot of those homes, joined up, so open space
round the edge isn't counted and figures run a little above whole-site ones
(Slade Lane 28.8 against 27.2). Estates with 20% flats or more are left out.
"""
import csv, statistics, sys
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Point
from shapely.ops import unary_union

USED = ("uprn", "built_form", "property_type", "total_floor_area", "transaction_type", "lodgement_date")

with open(sys.argv[1], encoding="utf-8", errors="replace") as f:
    new = {int(r["uprn"]): r for r in sorted(({k: r[k] for k in USED} for r in csv.DictReader(f)), key=lambda r: r["lodgement_date"])
           if r["transaction_type"].lower() == "new dwelling" and r["uprn"].isdigit()}
at = {}
with open(sys.argv[2], encoding="utf-8-sig") as f:
    next(f)
    for line in f:
        uprn, x, y = line.split(",")[:3]
        if int(uprn) in new:
            at[int(uprn)] = (float(x), float(y))

ids = list(at)
points = np.array([at[u] for u in ids])
tree = cKDTree(points)
seen, estates = set(), []
for i in range(len(ids)):
    if i in seen:
        continue
    seen.add(i)
    group, todo = [], [i]
    while todo:
        a = todo.pop()
        group.append(a)
        for b in tree.query_ball_point(points[a], 45):
            if b not in seen:
                seen.add(b)
                todo.append(b)
    homes = [new[ids[k]] for k in group]
    flats = sum(h["property_type"] not in ("House", "Bungalow") for h in homes) / len(homes)
    if len(group) < 10 or flats >= 0.2:
        continue
    land = unary_union([Point(p).buffer(26) for p in points[group]]).buffer(12).buffer(-22)
    estates.append((*points[group].mean(0), len(group), len(group) / (land.area / 1e4),
                    sum(h["property_type"] == "Bungalow" for h in homes) / len(homes),
                    statistics.median(float(h["total_floor_area"] or 0) for h in homes)))

x, y, n, density, bungalows, size = np.array(estates).T
away = np.hypot(x[:, None] - x, y[:, None] - y)
np.fill_diagonal(away, np.inf)
everyone = range(len(n))
print(f"{len(at)} of {len(new)} new homes placed, {len(n)} estates")
print("homes per hectare, tenth to ninetieth in a hundred:", np.percentile(density, [10, 25, 50, 75, 90]).round(1))


def score(name, guess):
    off = np.abs(guess - density) / density * 100
    print(f"{name:42} average miss {off.mean():3.0f}%   on estates of 25 or more {off[n >= 25].mean():3.0f}%")


# Each estate is guessed from the others, never from itself.
score("county middle", np.array([np.median(np.delete(density, i)) for i in everyone]))
for k in (1, 3, 5, 8):
    score(f"nearest {k}", np.array([np.median(density[np.argsort(away[i])[:k]]) for i in everyone]))
facts = np.c_[np.ones(len(n)), bungalows, size]
score("its share of bungalows and usual home size", np.array([facts[i] @ np.linalg.lstsq(np.delete(facts, i, 0), np.delete(density, i), rcond=None)[0] for i in everyone]))
near = [np.argsort(away[i])[:5] for i in everyone]
print(f"does the mix follow the neighbours? bungalows {np.corrcoef([bungalows[k].mean() for k in near], bungalows)[0, 1]:+.2f}, size {np.corrcoef([np.median(size[k]) for k in near], size)[0, 1]:+.2f} (1 = always, 0 = not at all)")
fit = np.linalg.lstsq(facts, density, rcond=None)[0]
print(f"homes per hectare = {fit[0]:.1f} {fit[1]:+.1f} x bungalow share {fit[2]:+.3f} x usual size in m2")
