"""籌碼：外資、投信、自營商買賣超與融資餘額。

來源
- 融資餘額（全市場、每日一次）：證交所 OpenAPI exchangeReport/MI_MARGN、櫃買中心 OpenAPI 融資融券餘額。
  OpenAPI 只給「最新一天」，所以每天存進快取、慢慢累積歷史。
- 三大法人買賣超（逐檔）：FinMind TaiwanStockInstitutionalInvestorsBuySell。
  證交所 www.twse.com.tw 從 GitHub Actions 連不到，OpenAPI 又沒有個股法人資料，所以改用 FinMind。
- 第一次追蹤某檔、或官方融資資料缺這檔時，用 FinMind TaiwanStockMarginPurchaseShortSale 補。

FinMind 有每小時呼叫上限（有 FINMIND_TOKEN 約 600 次／小時）：依優先順序抓，額度用完的下次補。
單位一律換算成「張」。快取只保留最近 keep_days 個交易日。
"""
from __future__ import annotations

import json
import os
import re
import time
from datetime import date, timedelta
from pathlib import Path

import requests

API = "https://api.finmindtrade.com/api/v4/data"
UA = {"User-Agent": "Mozilla/5.0 (compatible; momo-stock-base/1.0)"}
FOREIGN = {"Foreign_Investor", "Foreign_Dealer_Self"}
TRUST = {"Investment_Trust"}
DEALER = {"Dealer_self", "Dealer_Hedging"}


def _num(x):
    try:
        return float(str(x).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def _get_json(url, tries=2):
    for k in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=40)
            if r.status_code == 200:
                return r.json()
        except Exception:  # noqa: BLE001
            pass
        time.sleep(3 * (k + 1))
    return None


def official_margin() -> tuple[dict, list]:
    """回傳 ({ticker: {"bal": 今日融資餘額, "prev": 前日餘額, "limit": 限額}}, log)。單位：張。"""
    out, log = {}, []
    j = _get_json("https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN")
    if isinstance(j, list):
        for x in j:
            code = str(x.get("股票代號", "")).strip()
            bal = _num(x.get("融資今日餘額"))
            if re.match(r"^\d{4}$", code) and bal is not None:
                out[code] = {"bal": bal, "prev": _num(x.get("融資前日餘額")), "limit": _num(x.get("融資限額"))}
        log.append(f"[chips] 上市融資 {len(out)} 檔")
    else:
        log.append("[chips] 上市融資 OpenAPI 取得失敗")
    n0 = len(out)
    j = _get_json("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_margin_balance")
    if isinstance(j, list) and j:
        keys = list(j[0].keys())
        kc = next((k for k in keys if "Code" in k or "代號" in k), None)
        kb = next((k for k in keys if re.search(r"Margin.*(Today|Balance)|資.*今日餘額|融資餘額", k, re.I)
                   and not re.search(r"Short|券|Previous|前日|Yesterday", k, re.I)), None)
        kp = next((k for k in keys if re.search(r"Margin.*(Previous|Yesterday)|資.*前日餘額", k, re.I)), None)
        kl = next((k for k in keys if re.search(r"Margin.*(Limit|Quota)|資.*限額", k, re.I)), None)
        if kc and kb:
            for x in j:
                code = str(x.get(kc, "")).strip()
                bal = _num(x.get(kb))
                if re.match(r"^\d{4}$", code) and bal is not None:
                    out[code] = {"bal": bal, "prev": _num(x.get(kp)) if kp else None,
                                 "limit": _num(x.get(kl)) if kl else None}
            log.append(f"[chips] 上櫃融資 {len(out) - n0} 檔")
        else:
            log.append(f"[chips] 上櫃融資欄位無法辨識 {keys[:12]}")
    else:
        log.append("[chips] 上櫃融資 OpenAPI 取得失敗")
    return out, log


def _finmind(dataset, ticker, start, token):
    params = {"dataset": dataset, "data_id": ticker, "start_date": start}
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    try:
        r = requests.get(API, params=params, headers=headers, timeout=30)
        if r.status_code == 402:
            return None, "402"
        if r.status_code != 200:
            return None, f"HTTP {r.status_code}"
        j = r.json()
        if j.get("status") not in (200, None):
            return None, str(j.get("msg"))
        return j.get("data") or [], None
    except Exception as e:  # noqa: BLE001
        return None, repr(e)


def parse_institutional(rows) -> dict:
    """FinMind 法人資料 → {date: [外資, 投信, 自營商]}（張，買超為正）。"""
    out = {}
    for r in rows:
        d, name = r.get("date"), r.get("name")
        b, s = _num(r.get("buy")), _num(r.get("sell"))
        if not d or b is None or s is None:
            continue
        v = out.setdefault(d, [0.0, 0.0, 0.0])
        net = (b - s) / 1000
        if name in FOREIGN:
            v[0] += net
        elif name in TRUST:
            v[1] += net
        elif name in DEALER:
            v[2] += net
    return {d: [round(x) for x in v] for d, v in out.items()}


def parse_margin(rows) -> dict:
    out = {}
    for r in rows:
        d, bal = r.get("date"), _num(r.get("MarginPurchaseTodayBalance"))
        if d and bal is not None:
            out[d] = [bal, _num(r.get("MarginPurchaseLimit"))]
    return out


def update_chips(tickers: list[str], trade_date: str, cache_path: Path, keep_days: int = 40,
                 max_calls: int = 450, backfill_days: int = 90) -> tuple[dict, list]:
    """依優先順序（tickers 已排序）更新快取，回傳 (cache, log)。"""
    token = os.environ.get("FINMIND_TOKEN") or None
    cache = {}
    if cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text("utf-8"))
        except Exception:  # noqa: BLE001
            cache = {}
    stocks = cache.setdefault("stocks", {})
    log = []

    # 1. 官方融資（全市場一次）：用「前日餘額 = 快取最新餘額」判斷是不是新的一天
    om, l1 = official_margin()
    log += l1
    for t in tickers:
        x = om.get(t)
        if not x:
            continue
        s = stocks.setdefault(t, {"inst": {}, "margin": {}})
        mg = s["margin"]
        last = max(mg) if mg else None
        if last == trade_date:
            continue
        if last:
            same_as_last = abs(mg[last][0] - x["bal"]) < 0.5
            prev_match = x["prev"] is not None and abs(x["prev"] - mg[last][0]) < 0.5
            if same_as_last and not prev_match:
                continue  # OpenAPI 還停在快取最新那一天，不當成新的一天
        mg[trade_date] = [x["bal"], x["limit"]]

    # 2. FinMind：法人（每天都要）＋融資補缺
    calls, stopped = 0, False
    start_default = (date.fromisoformat(trade_date) - timedelta(days=backfill_days)).isoformat()
    for t in tickers:
        if stopped:
            break
        s = stocks.setdefault(t, {"inst": {}, "margin": {}})
        inst = s["inst"]
        if not inst or max(inst) < trade_date:
            start = (date.fromisoformat(max(inst)) + timedelta(days=1)).isoformat() if inst else start_default
            if calls >= max_calls:
                break
            rows, err = _finmind("TaiwanStockInstitutionalInvestorsBuySell", t, start, token)
            calls += 1
            if err == "402":
                log.append(f"[chips] FinMind 額度用完（已呼叫 {calls} 次），其餘下次補")
                stopped = True
                break
            if rows is not None:
                inst.update(parse_institutional(rows))
            time.sleep(0.2)
        mg = s["margin"]
        if (len(mg) < 5 or trade_date not in mg) and calls < max_calls:
            start = start_default if len(mg) < 5 else (date.fromisoformat(max(mg)) + timedelta(days=1)).isoformat()
            rows, err = _finmind("TaiwanStockMarginPurchaseShortSale", t, start, token)
            calls += 1
            if err == "402":
                log.append(f"[chips] FinMind 額度用完（已呼叫 {calls} 次），其餘下次補")
                stopped = True
                break
            if rows is not None:
                mg.update(parse_margin(rows))
            time.sleep(0.2)
    log.append(f"[chips] FinMind 呼叫 {calls} 次")

    # 3. 修剪：只留名單內個股、最近 keep_days 個交易日
    keep = set(tickers)
    for t in list(stocks):
        if t not in keep:
            del stocks[t]
            continue
        for k in ("inst", "margin"):
            d = stocks[t][k]
            for old in sorted(d)[:-keep_days]:
                del d[old]
    cache["updated"] = trade_date
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = cache_path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cache, ensure_ascii=False, separators=(",", ":")), "utf-8")
    os.replace(tmp, cache_path)
    return cache, log


def _streak(vals):
    """最近連續買超（+n）或賣超（−n）天數；0 表示最近一天持平或無資料。"""
    n, sign = 0, 0
    for v in reversed(vals):
        sg = (v > 0) - (v < 0)
        if sg == 0:
            break
        if sign == 0:
            sign = sg
        if sg != sign:
            break
        n += 1
    return n * sign


def summarize(entry: dict | None, trade_date: str) -> dict | None:
    """單檔快取 → 頁面用摘要。"""
    if not entry:
        return None
    inst = entry.get("inst") or {}
    mg = entry.get("margin") or {}
    di = sorted(inst)
    f = [inst[d][0] for d in di]
    tr = [inst[d][1] for d in di]
    dl = [inst[d][2] for d in di]
    dm = sorted(mg)
    bal = [mg[d][0] for d in dm]

    def ssum(a, n):
        return int(sum(a[-n:])) if len(a) >= n else (int(sum(a)) if a else None)

    out = {
        "inst_date": di[-1] if di else None,
        "inst_days": len(di),
        "foreign_1d": int(f[-1]) if f else None, "foreign_5d": ssum(f, 5), "foreign_20d": ssum(f, 20),
        "trust_1d": int(tr[-1]) if tr else None, "trust_5d": ssum(tr, 5), "trust_20d": ssum(tr, 20),
        "dealer_5d": ssum(dl, 5),
        "foreign_streak": _streak(f) if f else None, "trust_streak": _streak(tr) if tr else None,
        "margin_date": dm[-1] if dm else None,
        "margin_balance": int(bal[-1]) if bal else None,
        "margin_chg_5d": int(bal[-1] - bal[-6]) if len(bal) >= 6 else None,
        "margin_chg_20d": int(bal[-1] - bal[-21]) if len(bal) >= 21 else None,
        "margin_usage_pct": (round(bal[-1] / mg[dm[-1]][1] * 100, 1)
                             if bal and mg[dm[-1]][1] else None),
        "inst_stale": bool(di) and di[-1] < trade_date,
    }
    return out


def series(entry: dict | None, n: int = 40) -> dict | None:
    if not entry:
        return None
    inst, mg = entry.get("inst") or {}, entry.get("margin") or {}
    di, dm = sorted(inst)[-n:], sorted(mg)[-n:]
    return {"inst_dates": di, "foreign": [inst[d][0] for d in di], "trust": [inst[d][1] for d in di],
            "dealer": [inst[d][2] for d in di], "margin_dates": dm, "margin": [mg[d][0] for d in dm]}
