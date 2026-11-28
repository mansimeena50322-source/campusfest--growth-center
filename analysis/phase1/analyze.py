import sys, json
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
from engine import *
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40); pd.set_option("display.max_rows", 200)

T, audit = load(sys.argv[1])
dates = sys.argv[2:] or ["2025-03-14", "2025-03-15", "2025-04-11", "2025-04-20"]

print("\n######## FUNNEL / TARGETS BY AS-OF DATE")
rows = []
for d in dates:
    S = snapshot(T, d)
    f = funnel(S); t = targets_vs_actuals(S)
    r = {"as_of": d, **{k: v for k, v in f.items() if not isinstance(v, dict)}, **{f"t_{k}": v for k, v in (t or {}).items()}}
    rows.append(r)
    print(f"\n--- as_of {d}: stage_counts={f['stage_counts']}  qual={f['qualification_counts']}")
print(pd.DataFrame(rows).set_index("as_of").T.to_string())

for d in dates[-2:]:
    S = snapshot(T, d)
    print(f"\n######## CHANNELS as_of {d}")
    ch = channel_table(S, T["campaigns"])
    print(ch.set_index("campaign").T.to_string())
    print("\n-- warm vs cold")
    print(group_table(ch).T.to_string())
    print(f"\n######## NEGOTIATING AGING as_of {d}")
    print(negotiating_aging(S).to_string(index=False))

ct, first = cycle_times(T)
print("\n######## CYCLE TIMES (days, full history)")
print(ct.describe().round(1).to_string())
print(ct.groupby("group").median(numeric_only=True).round(1).to_string())
