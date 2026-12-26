"""How much more or less new homes sell for in one part of a council than another.

  python3 -I scripts/where-prices.py pp-2022.csv pp-2023.csv ... > src/rules/whereFactors.ts
  python3 -I scripts/where-prices.py --test pp-2022.csv pp-2023.csv ...

The files are HM Land Registry's price paid data, one a year (Open Government
Licence). Needs numpy and pandas. Don't commit the files.

The council-wide price for new homes (scripts/sale-prices.py) misses dear and
cheap parts of a council. Two things say which a place is: what older houses
of the same kind sell for in its postcode sector, and what new ones have.

The method and the test were fixed on 26 Dec 2026 before looking at any result:
- Every sale is moved to the same date by the median for its kind that quarter.
- A sector's figure is the middle of how far its sales sit from the council's
  median for the same kind. Few sales are pulled towards the postcode district,
  and few there towards the council (30 sales' worth of pull each time).
- The two weights are fitted on new streets that started selling between July
  2023 and June 2024, predicted from sales before that.
- The test hides every new street of 10 or more homes that started selling from
  July 2024, and predicts it from sales before then. See test-sites/SALE-PRICE-TEST.md.
"""
import sys
import numpy as np
import pandas as pd

COLUMNS = ["id", "price", "date", "postcode", "type", "new", "tenure", "paon", "saon", "street", "locality", "town", "district", "county", "cat", "status"]
PULL = 30


def load(files):
    d = pd.concat([pd.read_csv(f, header=None, names=COLUMNS, usecols=["price", "date", "postcode", "type", "new", "street", "district", "cat"], dtype=str) for f in files])
    d = d[(d.cat == "A") & d.type.isin(["D", "S", "T"]) & d.postcode.notna()].copy()
    d["price"] = d.price.astype(float)
    d = d[(d.price > 30000) & (d.price < 5e6)]
    d["date"] = pd.to_datetime(d.date.str[:10])
    d["sector"] = d.postcode.str[:-2]
    d["street"] = d.street.fillna(d.postcode) + "|" + d.sector
    d["quarter"] = d.date.dt.year * 4 + d.date.dt.quarter
    d["log"] = np.log(d.price)
    d["log"] -= d.groupby(["type", "quarter"]).log.transform("median")
    return d


def against(d, level):
    return d.log.values - level.reindex(pd.MultiIndex.from_frame(d[["district", "type"]])).values


def learn(d):
    new, old = d[d.new == "Y"], d[d.new == "N"]
    council = new.groupby(["district", "type"]).log.agg(["median", "size"])
    o = pd.DataFrame({"by": against(old, old.groupby(["district", "type"]).log.median()), "sector": old.sector.values})
    o["out"] = o.sector.str.split(" ").str[0]
    out = o.groupby("out").by.agg(["median", "size"])
    out = out["median"] * out["size"] / (out["size"] + PULL)
    s = o.groupby("sector").by.agg(["median", "size"])
    resale = pd.Series((s["median"].values * s["size"].values + np.nan_to_num(out.reindex(s.index.str.split(" ").str[0]).values) * PULL) / (s["size"].values + PULL), s.index)
    n = pd.DataFrame({"by": against(new, council["median"]), "sector": new.sector.values}).groupby("sector").by.agg(["median", "size"])
    return council, resale, out, n["median"] * n["size"] / (n["size"] + PULL)


def fresh_streets(d, start, end):
    t = d[(d.new == "Y") & (d.date >= start) & (d.date < end)]
    t = t[~t.street.isin(set(d[(d.new == "Y") & (d.date < start)].street))]
    n = t.groupby("street").size()
    return t[t.street.isin(n[n >= 10].index)]


def predict(t, model):
    council, resale, out, new = model
    level = council["median"].where(council["size"] >= 20)
    r = resale.reindex(t.sector).values
    r = np.where(np.isnan(r), np.nan_to_num(out.reindex(t.sector.str.split(" ").str[0]).values), r)
    p = pd.DataFrame({"street": t.street.values, "district": t.district.values, "miss": against(t, level), "resale": r, "new": np.nan_to_num(new.reindex(t.sector).values)})
    return p.dropna(subset=["miss"]).groupby("street").agg(miss=("miss", "median"), resale=("resale", "median"), new=("new", "median"), homes=("miss", "size"), district=("district", "first"))


def fit(g):
    """Least absolute error, so one odd estate can't pull the weights."""
    x, y, b = np.c_[np.ones(len(g)), g.resale, g.new], g.miss.values, np.zeros(3)
    for _ in range(60):
        w = 1 / np.maximum(np.abs(y - x @ b), 0.02)
        b = np.linalg.solve(x.T @ (x * w[:, None]), x.T @ (w * y))
    return b


test = sys.argv[1] == "--test"
d = load(sys.argv[2 if test else 1 :])
b = fit(predict(fresh_streets(d, "2023-07-01", "2024-07-01"), learn(d[d.date < "2023-07-01"])))
if test:
    g = predict(fresh_streets(d, "2024-07-01", "2100-01-01"), learn(d[d.date < "2024-07-01"]))
    print(f"weights {b.round(3)}; {len(g)} new streets, {g.homes.sum()} homes, {g.district.nunique()} councils")
    for name, e in (("council's price", g.miss), ("and where in it", g.miss - b[0] - b[1] * g.resale - b[2] * g.new)):
        a, lo, hi = np.abs(np.expm1(e)), *np.expm1(np.quantile(e, [0.1, 0.9]))
        print(f"{name:16s} usual miss {np.median(a):.1%}, within 10% {np.mean(a < 0.1):.0%}, within 20% {np.mean(a < 0.2):.0%}, 8 in 10 between {lo:+.0%} and {hi:+.0%}")
else:
    _, resale, out, new = learn(d)
    share = lambda r, n: int(round(np.expm1(b[0] + b[1] * r + b[2] * n) * 100))
    rows = {}
    for sector, r in resale.items():
        area, digit = sector.split(" ")
        rows.setdefault(area, {})[digit] = share(r, float(new.get(sector, 0) or 0))
    print("// Generated by scripts/where-prices.py. Don't edit by hand: its header says where\n// the figures come from, how they are worked out and how they were tested.\n")
    print(f'/** Sales up to. */\nexport const WHERE_TO = "{d.date.max():%b %Y}";\n')
    print("/** By postcode district: the whole district, then each sector (the digit after the space), as % more or less than the council's price for new homes. */")
    print("export const WHERE_IN_COUNCIL: Record<string, string> = {")
    for area in sorted(rows):
        print(f'  {area}: "{share(out.get(area, 0), 0)}' + "".join(f" {k}:{v}" for k, v in sorted(rows[area].items())) + '",')
    print("};")
