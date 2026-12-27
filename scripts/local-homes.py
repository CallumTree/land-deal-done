"""What gets built on estates in every council in England and Wales, and how
close together. Writes src/rules/localHomes.ts.

  python3 -I scripts/local-homes.py <CTSOP3.1 2014 .csv> <CTSOP3.1 2024 .csv> <Land value estimates 2023 .xlsx>

All three are on GOV.UK under the Open Government Licence:
- "Council Tax: stock of properties", table CTSOP3.1, from the Valuation
  Office. The 2014 file is in the 2023 release and the 2024 file in the 2024
  release, so both use the same small areas and today's councils.
- "Land value estimates for policy appraisal 2023", sheet "Residential": the
  low, middle and high homes per hectare the government uses for each council,
  from ten years of building. England only, never under 30. Its land values
  are for policy work and aren't used here.

How it works (fixed 27 Dec 2026, before looking at what it did to a layout):
- Homes of each kind and number of bedrooms in 2024 less the same in 2014, for
  each small area of about 700 homes.
- Only small areas that gained 50 or more houses count, which leaves out most
  one-off homes: they're far bigger, and nobody lays out an estate of them.
- A council needs 200 such homes. Below that its region is used.
Bungalows are one type, as in the engine. Flats aren't counted.

Checked on Pembrokeshire, where energy certificates say what was really built:
terraces 12% here against 11%, bungalows 16% against 19%, semis 37% against
46%, detached 35% against 24%. Some one-off homes still get through.
"""
import collections, csv, re, sys, zipfile
import xml.etree.ElementTree as ET

GAIN, ENOUGH = 50, 200
# Two councils were given new codes after the 2024 files came out.
RECODED = {"E08000016": "E08000038", "E08000019": "E08000039"}  # Barnsley, Sheffield
TYPES = ["2-bed-terrace", "2-bed-semi", "2-bed-detached", "3-bed-terrace", "3-bed-semi", "3-bed-detached", "4-bed-terrace", "4-bed-semi", "4-bed-detached", "5-bed-detached", "3-bed-bungalow"]


def engine_type(kind, beds):
    if kind == "bungalow":
        return "3-bed-bungalow"
    form = {"house_terraced": "terrace", "house_semi": "semi", "house_detached": "detached"}[kind]
    beds = max(2, min(beds, 5 if form == "detached" else 4))
    return f"{beds}-bed-{form}"


CELLS = [(f"{k}_{b}", engine_type(k, b)) for k in ("bungalow", "house_terraced", "house_semi", "house_detached") for b in range(1, 7)]


def number(v):
    v = (v or "").replace(",", "").strip()
    return float(v) if re.fullmatch(r"\d+(\.\d+)?", v) else 0.0


def rows(path):
    with open(path, encoding="utf-8-sig") as f:
        council = None
        for r in csv.DictReader(f):
            if r["band"] != "All":
                continue
            if r["geography"] in ("LAUA", "UNMD"):
                council = RECODED.get(r["ecode"], r["ecode"])
            elif r["geography"] in ("REGL", "NATL", "ENGWAL"):
                council = None
            if r["geography"] == "LSOA":
                yield r["ecode"], council, [number(r[c]) for c, _ in CELLS]


before = {code: cells for code, _, cells in rows(sys.argv[1])}
gained = collections.defaultdict(collections.Counter)
for code, council, now in rows(sys.argv[2]):
    change = [n - b for n, b in zip(now, before.get(code, [0] * len(CELLS)))]
    if council and sum(change) >= GAIN:
        for (_, t), d in zip(CELLS, change):
            gained[council][t] += d

prices = open("src/rules/salePrices.ts", encoding="utf-8").read()
councils = {m[1]: (m[2], m[3]) for m in re.finditer(r'(\w\d{8}): \["([^"]+)", \d+, \d+, \d+, "([^"]+)"', prices)}
own, regions = {}, collections.defaultdict(collections.Counter)
for code, (name, region) in councils.items():
    counts = [max(0, round(gained[code][t])) for t in TYPES]
    for t, n in zip(TYPES, counts):
        regions[region][t] += n
    if sum(counts) >= ENOUGH:
        own[code] = counts


def sheet(path, name):
    """Rows of one sheet, without a spreadsheet library."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
    z = zipfile.ZipFile(path)
    shared = ["".join(t.text or "" for t in si.iter(f"{{{ns['m']}}}t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
    rel = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    book = ET.fromstring(z.read("xl/workbook.xml"))
    target = next(rel[s.get(f"{{{ns['r']}}}id")] for s in book.iter(f"{{{ns['m']}}}sheet") if s.get("name") == name)
    for row in ET.fromstring(z.read("xl/" + target.lstrip("/").removeprefix("xl/"))).iter(f"{{{ns['m']}}}row"):
        out = {}
        for c in row:
            v = c.find("m:v", ns)
            if v is not None:
                out[re.match(r"[A-Z]+", c.get("r"))[0]] = shared[int(v.text)] if c.get("t") == "s" else v.text
        yield out


density = {}
for r in sheet(sys.argv[3], "Residential"):
    if re.fullmatch(r"E0\d{7}", r.get("C", "")):
        density[RECODED.get(r["C"], r["C"])] = [round(float(r[k])) for k in "EFG"]

with open("src/rules/localHomes.ts", "w", encoding="utf-8") as f:
    f.write("""// Generated by scripts/local-homes.py. Don't edit by hand: its header says
// where the figures come from and how they are worked out.

import type { HouseTypeId } from "../engine/types";

/** The order the counts below are in. */
const TYPES: HouseTypeId[] = %s;

type Counts = readonly number[];
/** Homes of each type built on estates from 2014 to 2024, by council code. */
const COUNCILS: Record<string, Counts> = {
%s
};
/** The same for whole regions, where a council built too few to go by. */
const REGIONS: Record<string, Counts> = {
%s
};
/** Homes per hectare the government uses for new housing in each council in England: low, middle and high. It never goes under 30. */
const DENSITY: Record<string, readonly [number, number, number]> = {
%s
};

export interface LocalHomes {
  mix: Partial<Record<HouseTypeId, number>>;
  homes: number;
  /** Counted across the whole region, because the council built too few. */
  regional: boolean;
}
export function localHomes(code: string, region: string | null): LocalHomes | null {
  const counts = COUNCILS[code] ?? (region === null ? undefined : REGIONS[region]);
  if (!counts) return null;
  return { mix: Object.fromEntries(TYPES.map((t, i) => [t, counts[i]])), homes: counts.reduce((a, b) => a + b, 0), regional: !COUNCILS[code] };
}
export const LOCAL_HOMES_SOURCE = "Valuation Office Agency, Council Tax stock of properties, 2014 against 2024, small areas that gained 50 houses or more";

export const usualDensity = (code: string) => DENSITY[code] ?? null;
""" % (
        "[" + ", ".join(f'"{t}"' for t in TYPES) + "]",
        "\n".join(f"  {c}: [{', '.join(map(str, own[c]))}]," for c in sorted(own)),
        "\n".join(f'  "{r}": [{", ".join(str(regions[r][t]) for t in TYPES)}],' for r in sorted(regions)),
        "\n".join(f"  {c}: [{', '.join(map(str, density[c]))}]," for c in sorted(density)),
    ))
print(f"{len(own)} councils with their own mix, {len(councils) - len(own)} on their region's; {len(density)} with a density")
print("Short of homes:", ", ".join(councils[c][0] for c in councils if c not in own))
