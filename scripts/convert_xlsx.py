"""Convert the ORIGINAL Sponsor_Dataset.xlsx into a verbatim JSON seed (duplicates and all).
Usage: python3 scripts/convert_xlsx.py data/source/Sponsor_Dataset.xlsx data/source/sponsor_dataset.json
Every sheet row is kept in source order with its 1-based row number; datetimes become 'YYYY-MM-DD HH:MM:SS' (IST wall clock)."""
import sys, json, datetime, openpyxl
SHEETS = {"Event": "event", "Targets": "targets", "Brands": "brands", "Sponsor contacts": "contacts",
          "Sponsor campaigns": "campaigns", "Sponsor interactions": "interactions", "Brand qualification": "qualification",
          "Partner opportunities": "opportunities", "Opportunity history": "opp_history", "Sponsor activations": "activations"}
wb = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)
out = {"_source": "Sponsor_Dataset.xlsx (Challenge B), converted verbatim; duplicates intentionally kept", "tables": {}}
def conv(v):
    if isinstance(v, datetime.datetime): return v.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(v, float) and v.is_integer(): return int(v)
    return v
for sheet, key in SHEETS.items():
    rows = list(wb[sheet].iter_rows(values_only=True))
    header = list(rows[0]); data = []
    for i, r in enumerate(rows[1:], start=2):
        if r is None or all(v is None for v in r): continue
        data.append({"row_no": i, **{h: conv(v) for h, v in zip(header, r)}})
    out["tables"][key] = {"columns": header, "rows": data}
    print(f"{key:14s} {len(data)} rows")
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, separators=(",", ":"))
