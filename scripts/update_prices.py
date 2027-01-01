"""Build the public portfolio files from private holdings.

Private input: holdings JSON (qty, avg cost, cash) from the HOLDINGS_JSON env var
(a GitHub secret) or private/holdings.json locally. It is never committed.
Public output: data/portfolio.json (weights, prices, returns, no amounts) and
data/nav_index.csv (fund and S&P 500 indexed to 100).

Usage: python scripts/update_prices.py            # live prices from Yahoo
       python scripts/update_prices.py --offline  # use "price" fields in holdings
"""
import csv, json, os, pathlib, sys, time

ROOT = pathlib.Path(__file__).resolve().parents[1]
H = json.loads(os.environ.get("HOLDINGS_JSON") or (ROOT / "private/holdings.json").read_text())
offline = "--offline" in sys.argv
idx_path = ROOT / "data/nav_index.csv"
rows = list(csv.DictReader(idx_path.open())) if idx_path.exists() else []

prices, spy_now, spy_on = {}, None, None
if offline:
    asof, source = H["prices_asof"], H.get("prices_source", "broker")
    prices = {p["ticker"]: p["price"] for p in H["positions"]}
else:
    import pandas as pd
    import yfinance as yf
    syms = sorted({p["yahoo"] for p in H["positions"] if p.get("yahoo")} | {"SPY"})
    def closes(sym, tries=4):
        # One ticker at a time: parallel downloads can lock the yfinance cache and return no data.
        for i in range(tries):
            if i:
                time.sleep(10 * i)
            try:
                s = yf.Ticker(sym).history(start=H["inception"], auto_adjust=False)["Close"].dropna()
            except Exception as e:
                print(f"{sym}: attempt {i + 1} failed: {e}")
                continue
            if len(s):
                s.index = s.index.tz_localize(None).normalize()
                return s
            print(f"{sym}: attempt {i + 1} returned no prices")
        sys.exit(f"No Yahoo prices for {sym} after {tries} attempts, data files left unchanged")
    px = pd.DataFrame({s: closes(s) for s in syms}).sort_index()
    asof, source = px.index[-1].strftime("%Y-%m-%d"), "Yahoo Finance"
    for p in H["positions"]:
        prices[p["ticker"]] = round(float(px[p["yahoo"]].dropna().iloc[-1]), 2) if p.get("yahoo") else p.get("manual_price", p["cost"])
    spy = px["SPY"].dropna()
    def spy_on(d):
        s = spy[spy.index <= d]  # last close on or before d, else the first one after
        return float(s.iloc[-1]) if len(s) else float(spy[spy.index >= d].iloc[0])

nav = H["cash"] + sum(p["qty"] * prices[p["ticker"]] for p in H["positions"])
pos = []
for p in H["positions"]:
    v = p["qty"] * prices[p["ticker"]]
    pos.append({k: p[k] for k in ("ticker", "name", "sector", "note", "research", "cost") if k in p}
               | {"price": prices[p["ticker"]], "weight": round(v / nav, 4), "manual": not p.get("yahoo")})
pos.sort(key=lambda x: -x["weight"])
stocks_cost = sum(p["qty"] * p["cost"] for p in H["positions"])
out = {"asof": asof, "source": source, "holdings_updated": H["updated"],
       "cash_weight": round(H["cash"] / nav, 4),
       "open_return": round((nav - H["cash"]) / stocks_cost - 1, 4), "positions": pos}
(ROOT / "data/portfolio.json").write_text(json.dumps(out, indent=2))

# Index history: base NAV lives only in the secret, the public file holds the index.
base = H["base_nav"]
if spy_on:
    sb = spy_on(H["inception"])
    for r in rows:
        if not r.get("spy"):
            v = spy_on(r["date"]); r["spy"] = round(100 * v / sb, 2) if v else ""
rows = [r for r in rows if r["date"] != asof]
rows.append({"date": asof, "fund": round(100 * nav / base, 2),
             "spy": round(100 * spy_on(asof) / spy_on(H["inception"]), 2) if spy_on else ""})
rows.sort(key=lambda r: r["date"])
with idx_path.open("w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["date", "fund", "spy"]); w.writeheader(); w.writerows(rows)
print(asof, "fund index", rows[-1]["fund"])
