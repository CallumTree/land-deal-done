"""Typical house sizes and house mix for one council, from energy certificates.

  python3 -I scripts/energy-certificates.py <domestic certificates .csv for one council>

Get the file from get-energy-performance-data.communities.gov.uk (Domestic,
filter by local authority, no recommendations). England and Wales only.

Addresses and postcodes are never read: their licence only allows
energy-related uses. Everything else, the property reference included, is
under the Open Government Licence. Don't commit the file.

What counts (fixed 23 Dec 2026, before any layout was run on the result):
- The latest "new dwelling" certificate for each house or bungalow.
- On an estate: in a run of 10 or more new homes with neighbouring property
  references (gaps of 8 or less), and the same type and size as another home
  in that run. This drops one-off self-builds, which are far bigger.
- Certificated since 2013.
- Certificates don't give bedrooms. Size stands in for them: under 72 m2 is
  2-bed, under 100 is 3-bed, under 150 is 4-bed, the rest 5-bed. The first
  two lines sit midway between the sizes of homes later recorded with 3, 4,
  5 and 6 rooms. Slade Lane, where the bedrooms are known, agrees except for
  its 82 m2 2-bed.
"""
import collections, csv, statistics, sys

USED = ("uprn", "built_form", "property_type", "total_floor_area", "transaction_type", "lodgement_date")
FORMS = {"Detached": "detached", "Semi-Detached": "semi", "Mid-Terrace": "terrace", "End-Terrace": "terrace", "Enclosed Mid-Terrace": "terrace", "Enclosed End-Terrace": "terrace"}


def home(row):
    form = "bungalow" if row["property_type"] == "Bungalow" else FORMS.get(row["built_form"]) if row["property_type"] == "House" else None
    return {"form": form, "area": float(row["total_floor_area"] or 0), "year": int(row["lodgement_date"][:4])}


def house_type(h):
    if h["form"] == "bungalow":
        return "bungalow"
    beds = 2 if h["area"] < 72 else 3 if h["area"] < 100 else 4 if h["area"] < 150 else 5
    return f"{beds}-bed-{h['form']}"


with open(sys.argv[1], encoding="utf-8", errors="replace") as f:
    rows = [{k: r[k] for k in USED} for r in csv.DictReader(f)]
new = {}
for r in sorted(rows, key=lambda r: r["lodgement_date"]):
    if r["transaction_type"].lower() == "new dwelling" and r["uprn"].isdigit():
        new[int(r["uprn"])] = home(r)

runs = []
for u in sorted(new):
    if runs and u - runs[-1][-1] <= 8:
        runs[-1].append(u)
    else:
        runs.append([u])
homes = []
for run in runs:
    on_run = [new[u] for u in run if new[u]["form"]]
    same = collections.Counter((h["form"], round(h["area"])) for h in on_run)
    if len(on_run) >= 10:
        homes += [h for h in on_run if same[(h["form"], round(h["area"]))] >= 2 and h["year"] >= 2013]

by_type = collections.defaultdict(list)
for h in homes:
    by_type[house_type(h)].append(h["area"])
print(f"{len(rows)} certificates, {len(new)} new homes, {len(homes)} on estates since 2013")
for t in sorted(by_type):
    print(f"{t:16} {len(by_type[t]):5} homes {100 * len(by_type[t]) / len(homes):5.1f}%   median {statistics.median(by_type[t]):.0f} m2")
