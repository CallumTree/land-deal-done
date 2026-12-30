"""Picks the forty schemes for test-sites/REFUSALS-TEST.md.

The rule was fixed on 27 December 2026, before any reason for refusal was read.
Needs the Planning Inspectorate's casework database (open licence, decisions of the
last five years), saved as a CSV of its "Data Set" sheet:
https://www.gov.uk/government/publications/planning-inspectorate-appeals-database
It holds names of appellants and agents, so it stays out of the repo.

    python3 scripts/pick-refusals.py casework.csv
"""
import sys
import pandas as pd

d = pd.read_csv(sys.argv[1], dtype=str, low_memory=False).dropna(how="all")
d["decided"] = pd.to_datetime(d["Decision Date"], errors="coerce")
d["homes"] = pd.to_numeric(d["Number of Residences"], errors="coerce")
d["ha"] = pd.to_numeric(d["Area Of Site In Hectares"], errors="coerce")
pool = d[
    (d["Type of Casework"] == "Planning Appeal")
    & d["Development Type"].isin(["Major dwellings", "Minor Dwellings"])
    & d["Appeal Type Reason"].str.startswith("1. Refused planning permission", na=False)
    & d["Type - Detail"].isin(["Planning Appeals - Full", "Planning Appeals - Outline", "Unknown"])
    & d["Link Status"].eq("Not Linked")
    & (d.decided >= "2025-01-01")
    & ~d["ONS Local Authority Code"].fillna("").str.startswith("E09")
    & ~d["LPA Name"].fillna("").str.contains("London|Westminster|Kensington")
].copy()
pool = pool[pool.homes.between(5, 150) & pool.ha.between(0.2, 8) & (pool.homes / pool.ha).between(8, 45)]
BANDS = ["5 to 14", "15 to 49", "50 to 150"]
pool["band"] = pd.cut(pool.homes, [4, 14, 49, 150], labels=BANDS)

used = set()
shuffled = pool.sample(frac=1, random_state=20261227)
for outcome, many in [("Dismissed", [10, 10, 10]), ("Allowed", [3, 4, 3])]:
    for band, wanted in zip(BANDS, many):
        for _, s in shuffled[(shuffled.Decision == outcome) & (shuffled.band == band)].iterrows():
            if wanted and s["LPA Name"] not in used:
                used.add(s["LPA Name"])
                wanted -= 1
                print(outcome, s["Case Number"], s["LPA Name"], s["LPA Application Reference"].strip(), int(s.homes), s.ha, sep=" | ")
