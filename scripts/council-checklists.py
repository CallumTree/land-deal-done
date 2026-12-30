"""Where each English council publishes what it wants sent in with an application.

Reads the list the government keeps on Planning Data (Open Government
Licence) and writes src/rules/councilChecklists.ts. Run it again now and
then: councils move their pages.

    python3 -I scripts/council-checklists.py > src/rules/councilChecklists.ts
"""

import json
import sys
import urllib.request
from datetime import date

URL = "https://www.planning.data.gov.uk/entity.json?dataset=%s&limit=500&offset=%d"


def everything(dataset):
    found = []
    while True:
        with urllib.request.urlopen(URL % (dataset, len(found)), timeout=60) as r:
            page = json.load(r)["entities"]
        found += page
        if len(page) < 500:
            return found


councils = {}
for e in everything("local-authority"):
    # Councils that have been merged away keep their entry, with an end date.
    if not e.get("end-date"):
        councils[e["entity"]] = e.get("statistical-geography")

links = {}
for e in everything("local-area-requirements"):
    code = councils.get(e["organisation-entity"])
    # The council's page about it rather than the file: files get replaced.
    url = (e.get("documentation-url") or e.get("document-urls") or "").strip()
    if code and url.startswith("http"):
        links[code] = url

print("// Each English council's own list of what it wants sent in with an application,")
print("// by council code. Written by scripts/council-checklists.py from Planning Data")
print(f"// (Open Government Licence), {date.today():%d %b %Y}. {len(links)} councils.")
print()
print("export const COUNCIL_CHECKLISTS: Record<string, string> = {")
for code in sorted(links):
    print(f"  {code}: {json.dumps(links[code])},")
print("};")
print(len(links), "councils", file=sys.stderr)
