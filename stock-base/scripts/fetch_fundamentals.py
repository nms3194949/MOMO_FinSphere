"""基本面（評分 10 分）：近四季 EPS、再前四季 EPS、最近三個月營收年增率。

來源：FinMind 開放資料 API（https://finmindtrade.com/），整理自公開資訊觀測站已公告資料。
- 未設定 FINMIND_TOKEN 時仍可呼叫，但有每小時次數限制，所以只抓候選股與人工觀察股，並以快取 7 天重用。
- 只使用已公告資料（API 回傳即代表已公開），不使用未公開財報。
- 取得失敗 → 該檔基本面維持 None，狀態顯示「基本面待補」，不補零。
"""
from __future__ import annotations

import json
import os
import time
from datetime import date, datetime, timedelta
from pathlib import Path

import requests

API = "https://api.finmindtrade.com/api/v4/data"


def _call(dataset: str, ticker: str, start: str, token: str | None):
    params = {"dataset": dataset, "data_id": ticker, "start_date": start}
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    try:
        r = requests.get(API, params=params, headers=headers, timeout=30)
        if r.status_code != 200:
            return None, f"HTTP {r.status_code}"
        j = r.json()
        if j.get("status") not in (200, None):
            return None, j.get("msg")
        return j.get("data") or [], None
    except Exception as e:  # noqa: BLE001
        return None, repr(e)


def compute_fundamentals(eps_rows: list, rev_rows: list, asof: date) -> dict:
    eps = sorted(((r["date"], float(r["value"])) for r in eps_rows
                  if r.get("type") == "EPS" and r.get("value") is not None), key=lambda x: x[0])
    out = {"eps_last4": None, "eps_prev4": None, "rev3_yoy_pct": None, "eps_latest_period": None,
           "rev_latest_month": None}
    if len(eps) >= 4:
        out["eps_last4"] = round(sum(v for _, v in eps[-4:]), 2)
        out["eps_latest_period"] = eps[-1][0]
    if len(eps) >= 8:
        out["eps_prev4"] = round(sum(v for _, v in eps[-8:-4]), 2)

    rev = {}
    for r in rev_rows:
        y, m, v = r.get("revenue_year"), r.get("revenue_month"), r.get("revenue")
        if y and m and v is not None:
            rev[(int(y), int(m))] = float(v)
    if rev:
        keys = sorted(rev)
        last3 = keys[-3:]
        prev3 = [(y - 1, m) for y, m in last3]
        if len(last3) == 3 and all(k in rev for k in prev3):
            a, b = sum(rev[k] for k in last3), sum(rev[k] for k in prev3)
            if b > 0:
                out["rev3_yoy_pct"] = round((a / b - 1) * 100, 2)
        out["rev_latest_month"] = f"{keys[-1][0]}-{keys[-1][1]:02d}"
    return out


def fetch_fundamentals(tickers: list[str], cache_path: Path, refresh_days: int = 7, max_calls: int = 280) -> dict:
    token = os.environ.get("FINMIND_TOKEN") or None
    cache = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text("utf-8"))
        except Exception:  # noqa: BLE001
            cache = {}
    today = date.today()
    start_eps = (today - timedelta(days=365 * 3)).isoformat()
    start_rev = (today - timedelta(days=500)).isoformat()
    calls = 0
    for t in tickers:
        c = cache.get(t)
        if c and c.get("fetched_at"):
            age = (today - datetime.fromisoformat(c["fetched_at"]).date()).days
            if age < refresh_days and c.get("ok"):
                continue
        if calls + 2 > max_calls:
            print(f"[fundamentals] 達本次呼叫上限 {max_calls}，其餘下次補", flush=True)
            break
        eps, e1 = _call("TaiwanStockFinancialStatements", t, start_eps, token)
        rev, e2 = _call("TaiwanStockMonthRevenue", t, start_rev, token)
        calls += 2
        if eps is None or rev is None:
            print(f"[fundamentals] {t} 失敗 {e1 or ''} {e2 or ''}", flush=True)
            cache[t] = {**(c or {}), "ok": False, "error": e1 or e2, "fetched_at": today.isoformat()}
            if "402" in str(e1) or "402" in str(e2):  # 次數用完
                break
            continue
        cache[t] = {**compute_fundamentals(eps, rev, today), "ok": True, "fetched_at": today.isoformat(),
                    "source": "FinMind（公開資訊觀測站已公告資料）"}
        time.sleep(0.4)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=1), "utf-8")
    return {t: cache[t] for t in tickers if t in cache and cache[t].get("ok")}
