"""MOMO 低檔均線糾結｜全市場掃描主程式。

用法：
  python stock-base/scripts/scan.py                 # 正式：官方收盤確認交易日 + Yahoo 歷史
  python stock-base/scripts/scan.py --force         # 同一交易日強制重算（冪等，不重複事件）
  python stock-base/scripts/scan.py --csv-dir DIR --trade-date 2026-12-04 --out OUT   # 離線測試

輸出（預設 data/stock-base/）：
  latest.json          今日快照（候選＋人工觀察＋負樣本；排除者只計數）
  history/YYYY-MM-DD.json, history/index.json
  events.json          事件（去重鍵 ticker+trade_date+event_type+base_id）
  charts/{ticker}.json 個股圖表資料
  status.json          執行狀態（延遲、覆蓋率、錯誤）
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
import indicators as ind  # noqa: E402
import fetch_market as fm  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CONF = ROOT / "stock-base" / "config"
TPE = timezone(timedelta(hours=8))
NOTIFY_TYPES = {"BASE_CONFIRMED", "UPGRADE_A", "BASE_60", "BASE_120", "BREAKOUT", "BREAKDOWN", "FALSE_BREAKOUT"}


def now_tpe():
    return datetime.now(TPE).replace(microsecond=0).isoformat()


def read_json(p: Path, default):
    try:
        return json.loads(p.read_text("utf-8"))
    except Exception:  # noqa: BLE001
        return default


def write_json_atomic(p: Path, obj, indent=None):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=indent, separators=None if indent else (",", ":")),
                   "utf-8")
    os.replace(tmp, p)


# ---------------------------------------------------------------------------

def load_csv_provider(csv_dir: Path):
    """離線測試：DIR/universe.csv（ticker,name,market,industry）＋ DIR/{ticker}.csv（date,open,high,low,close,volume[,adj_close]）。"""
    uni = pd.read_csv(csv_dir / "universe.csv", dtype=str)
    hist = {}
    for t in uni.ticker:
        f = csv_dir / f"{t}.csv"
        if not f.exists():
            continue
        d = pd.read_csv(f, parse_dates=["date"]).set_index("date")
        hist[t] = fm.normalize_yahoo(d)
    return uni, hist


def analyze_stock(t, df, cfg, trade_date, official_row, manual, fundamentals=None):
    """單檔分析，回傳 (record_core, events, metrics, df)；歷史不足回傳 None。"""
    df = df[df.index <= pd.Timestamp(trade_date)] if trade_date else df
    flags = []
    fresh = True
    if df is None or df.empty:
        return {"reason": "no_data"}, [], None, None
    last = df.index[-1].strftime("%Y-%m-%d")
    if trade_date and last != trade_date:
        fresh = False
        flags.append("stale_data")
    if official_row is not None:
        oc, ov = official_row.get("close"), official_row.get("volume")
        if oc is None or not ov:
            flags.append("suspended_or_no_trade")
            fresh = False
        elif fresh:
            raw = float(df["raw_close"].iloc[-1])
            diff = abs(raw / oc - 1) * 100 if oc else 0
            if diff > cfg["price_mismatch_fail_pct"]:
                flags.append("price_mismatch")
                fresh = False
            elif diff > cfg["price_mismatch_warn_pct"]:
                flags.append("price_mismatch_minor")
    valid = df["close"].notna().sum()
    if valid < cfg["min_history_days"]:
        return {"reason": "insufficient_history", "flags": flags, "rows": int(valid), "last": last}, [], None, df

    m = ind.compute_metrics(df, cfg)
    base, events = ind.replay(df, m, cfg, t, manual=manual)
    ev = ind.evaluate_latest(df, m, cfg, base, fundamentals, fresh, manual)
    ev["risk_flags"] = flags + ev["risk_flags"]
    core = {
        "close": round(float(df["raw_close"].iloc[-1]), 2),
        "source_date": last,
        **ind.latest_numbers(df, m, cfg),
        **ev,
    }
    b = core.get("base") or {}
    core["base_id"] = b.get("base_id")
    core["support"] = b.get("support")
    core["resistance"] = b.get("resistance")
    core["extension_pct"] = b.get("extension_pct") if b.get("state") in ("breakout", "false_breakout") else None
    return core, events, m, df


def monthly_bars(df, max_n=240):
    """月 K：還原價與原始價分別由日線合成（原始價 = 還原價 ÷ 當日還原因子）。"""
    f = (df["raw_close"] / df["close"]).where(df["close"] > 0)
    raw = pd.DataFrame({"o": df["open"] * f, "h": df["high"] * f, "l": df["low"] * f, "c": df["raw_close"]})
    key = df.index.to_period("M")
    g_adj = df.groupby(key).agg(o=("open", "first"), h=("high", "max"), l=("low", "min"), c=("close", "last"),
                                v=("volume", "sum"))
    g_raw = raw.groupby(key).agg(o=("o", "first"), h=("h", "max"), l=("l", "min"), c=("c", "last"))
    g_adj, g_raw = g_adj.iloc[-max_n:], g_raw.iloc[-max_n:]
    r = lambda s: [None if pd.isna(x) else round(float(x), 2) for x in s]
    return {"dates": [str(p) + "-01" for p in g_adj.index], "o": r(g_adj.o), "h": r(g_adj.h), "l": r(g_adj.l),
            "c": r(g_adj.c), "v": [None if pd.isna(x) else int(x) for x in g_adj.v],
            "ro": r(g_raw.o), "rh": r(g_raw.h), "rl": r(g_raw.l), "rc": r(g_raw.c)}


def chart_payload(t, name, df, m, cfg, rec, events, chips=None):
    n = int(cfg["chart_days"])
    d = df.iloc[-n:]
    mm = m.iloc[-n:]
    f2 = lambda s: [None if pd.isna(x) else round(float(x), 2) for x in s]
    factor = (d["raw_close"] / d["close"]).round(6)
    return {
        "ticker": t, "name": name, "trade_date": rec.get("source_date"),
        "price_basis": "adjusted_backward",
        "dates": [x.strftime("%Y-%m-%d") for x in d.index],
        "o": f2(d["open"]), "h": f2(d["high"]), "l": f2(d["low"]), "c": f2(d["close"]),
        "v": [None if pd.isna(x) else int(x) for x in d["volume"]],
        "factor": [None if pd.isna(x) else float(x) for x in factor],
        "s3": f2(mm["s3"]), "s4": f2(mm["s4"]), "s5": f2(mm["s5"]),
        "base_days": [None if pd.isna(x) else int(x) for x in mm["base_days"]],
        "monthly": monthly_bars(df, int(cfg.get("chart_monthly_max", 240))),
        "base": rec.get("base"),
        "events": [e for e in events if e.get("ticker") == t][-30:],
        "chips": chips,
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--csv-dir")
    ap.add_argument("--trade-date")
    ap.add_argument("--out", default=str(ROOT / "data" / "stock-base"))
    ap.add_argument("--charts-out", help="圖表輸出資料夾（獨立資料 repo 用）；預設 OUT/charts")
    ap.add_argument("--chart-base", default="", help="網頁讀圖表的網址前綴；空白 = 同站 ../data/stock-base/charts/")
    ap.add_argument("--no-fundamentals", action="store_true")
    ap.add_argument("--no-chips", action="store_true")
    ap.add_argument("--cache-dir", help="快取資料夾（籌碼快取放獨立資料 repo 用）；預設 OUT/cache")
    a = ap.parse_args(argv)

    cfg = yaml.safe_load((CONF / "strategy.yaml").read_text("utf-8"))
    watch = read_json(CONF / "watchlist.json", [])
    negs = read_json(CONF / "negative_samples.json", [])
    watch_map = {w["ticker"]: w for w in watch}
    neg_map = {x["ticker"]: x for x in negs}
    out = Path(a.out)
    prev = read_json(out / "latest.json", {})
    status = {"run_at": now_tpe(), "ok": False, "delayed": False, "messages": [], "trade_date": prev.get("trade_date")}

    # 1. 交易日與官方收盤
    official = pd.DataFrame()
    if a.csv_dir:
        universe, hist = load_csv_provider(Path(a.csv_dir))
        trade_date = a.trade_date or max(h.index[-1] for h in hist.values()).strftime("%Y-%m-%d")
        data_status = "offline_test"
        sources = [{"name": "CSV（離線測試）"}]
    else:
        official, dates = fm.fetch_official_quotes()
        d_tw, d_tp = dates.get("TWSE"), dates.get("TPEx")
        trade_date = a.trade_date or (str(d_tw) if d_tw else (str(d_tp) if d_tp else None))
        if d_tw and d_tp and d_tw != d_tp:
            status["messages"].append(f"上市（{d_tw}）與上櫃（{d_tp}）日期不一致，以上市日期為準")
        if trade_date and not official.empty:   # 只拿同一天的官方收盤來核對，避免跨日比價
            official = official[official.trade_date.astype(str) == trade_date]
        if trade_date and prev.get("trade_date") == trade_date and prev.get("data_status") == "verified" and not a.force:
            print(f"[scan] {trade_date} 已有正式快照，休市或已執行過 → 跳過（--force 可重算）")
            status.update(ok=True, skipped=True, trade_date=trade_date,
                          messages=status["messages"] + [f"{trade_date} 已處理，跳過"])
            write_json_atomic(out / "status.json", status, indent=1)
            return 0
        universe = fm.fetch_universe()
        if universe.empty and not official.empty:
            u = official[official.ticker.str.match(r"^[1-9]\d{3}$")].copy()
            universe = u[["ticker", "name", "market"]].assign(industry=None, listed_date=None)
            status["messages"].append("ISIN 清單取得失敗，改用官方收盤代號（未過濾 CFI）")
        for t, w in {**watch_map, **neg_map}.items():  # 人工觀察股一定納入
            if t not in set(universe.ticker):
                universe = pd.concat([universe, pd.DataFrame([{"ticker": t, "name": w["name"],
                                                               "market": w.get("market", "TWSE")}])])
        hist = fm.fetch_history(universe, period=str(cfg.get("history_period", "10y")))
        if hist and not trade_date:
            trade_date = max(h.index[-1] for h in hist.values()).strftime("%Y-%m-%d")
            status["messages"].append("官方收盤取得失敗，交易日以 Yahoo 最新日期代替（未驗證）")
        data_status = "verified" if (dates.get("TWSE") or dates.get("TPEx")) else "official_unverified"
        sources = [
            {"name": "臺灣證券交易所（上市清單、當日收盤）", "url": "https://www.twse.com.tw/"},
            {"name": "證券櫃檯買賣中心（上櫃當日收盤）", "url": "https://www.tpex.org.tw/"},
            {"name": "Yahoo Finance（歷史 OHLCV 與還原因子）", "url": "https://finance.yahoo.com/"},
        ]

    if not trade_date or not hist:
        status.update(delayed=True, messages=status["messages"] + ["行情資料不足，保留前次快照，下次重試"] + fm.LOG[-10:])
        write_json_atomic(out / "status.json", status, indent=1)
        print("[scan] 行情不足，未更新 latest")
        return 0

    off_map = {} if official.empty else {r.ticker: r._asdict() for r in official.itertuples(index=False)}
    meta = {r.ticker: r._asdict() for r in universe.itertuples(index=False)}

    # 2. 技術面（第一輪，無基本面）
    results, skipped = {}, {"insufficient_history": 0, "no_data": 0}
    for t, info in meta.items():
        manual = t in watch_map
        df = hist.get(t)
        if df is None:
            skipped["no_data"] += 1
            if manual or t in neg_map:
                results[t] = ({"reason": "no_data"}, [], None, None)
            continue
        core, evs, m, dff = analyze_stock(t, df, cfg, trade_date, off_map.get(t), manual)
        if m is None:
            skipped[core.get("reason", "no_data")] = skipped.get(core.get("reason", "no_data"), 0) + 1
            if manual or t in neg_map:
                results[t] = (core, [], None, None)
            continue
        results[t] = (core, evs, m, dff)

    scanned = sum(1 for v in results.values() if v[2] is not None)
    scanned_fresh = sum(1 for v in results.values()
                        if v[2] is not None and "stale_data" not in (v[0].get("risk_flags") or []))
    universe_count = len(meta)
    coverage = round(scanned / universe_count * 100, 1) if universe_count else 0
    # 歷史不足（新上市）不算覆蓋率缺口
    denom = universe_count - skipped["insufficient_history"]
    coverage_eff = round(scanned_fresh / denom * 100, 1) if denom > 0 else 0

    # 3. 基本面：只抓候選與人工觀察
    fundamentals = {}
    if not a.no_fundamentals and not a.csv_dir:
        short = [t for t, (c, *_r) in results.items()
                 if t in watch_map or c.get("technical_pass") or c.get("status") in ("A", "B", "BREAKOUT")]
        try:
            from fetch_fundamentals import fetch_fundamentals
            fundamentals = fetch_fundamentals(short, out / "cache" / "fundamentals.json",
                                              cfg["fundamentals_refresh_days"])
        except Exception as e:  # noqa: BLE001
            status["messages"].append(f"基本面取得失敗：{e!r}")
        for t in short:
            if t in fundamentals and t in hist:
                core, evs, m, dff = analyze_stock(t, hist[t], cfg, trade_date, off_map.get(t), t in watch_map,
                                                  fundamentals[t])
                if m is not None:
                    results[t] = (core, evs, m, dff)

    # 4. 升 A 事件（與前一份快照比較）
    prev_status = {s["ticker"]: s.get("status") for s in prev.get("stocks", [])}
    prev_date = prev.get("trade_date")
    all_events = []
    for t, (core, evs, m, dff) in results.items():
        name = meta.get(t, {}).get("name") or watch_map.get(t, {}).get("name")
        for e in evs:
            e.pop("i", None)
            all_events.append({"ticker": t, "name": name, **e})
        if (core.get("status") == "A" and prev.get("data_status") == "verified" and prev_date
                and prev_date < trade_date and prev_status.get(t) != "A"):
            all_events.append({"ticker": t, "name": name, "trade_date": trade_date, "event_type": "UPGRADE_A",
                               "base_id": core.get("base_id"), "close": core.get("close")})

    # 5. 組成紀錄
    stocks, counts = [], {k: 0 for k in ("A", "B", "C", "BREAKOUT", "EXTENDED", "FALSE_BREAKOUT", "INVALIDATED",
                                         "DATA_PENDING", "EXCLUDED")}
    tech_pass = 0
    for t, (core, evs, m, dff) in results.items():
        info = meta.get(t, {})
        w = watch_map.get(t, {})
        neg = neg_map.get(t)
        if m is None:
            core = {"status": "DATA_PENDING", "risk_flags": [core.get("reason", "no_data")] + core.get("flags", []),
                    "technical_pass": None, "score": None, "fundamentals_pending": True}
        st = core.get("status")
        counts[st] = counts.get(st, 0) + 1
        tech_pass += 1 if core.get("technical_pass") else 0
        if st == "EXCLUDED" and not w and not neg:
            continue
        # 非人工觀察的資料待補股只計數；若前一份快照是候選則保留，避免名單忽隱忽現
        if st == "DATA_PENDING" and not w and not neg and prev_status.get(t) in (None, "EXCLUDED", "DATA_PENDING"):
            continue
        rec = {
            "ticker": t, "name": info.get("name") or w.get("name") or (neg or {}).get("name"),
            "market": info.get("market") or w.get("market"), "industry": info.get("industry"),
            "currency": "TWD", "manual_watch": bool(w), "seed_priority": w.get("seed_priority"),
            "watch_note": w.get("note"), "negative_sample": bool(neg),
            "negative_reason": (neg or {}).get("reason"), **core,
        }
        if fundamentals.get(t):
            fd = fundamentals[t]
            rec["fundamentals"] = {k: fd.get(k) for k in ("eps_last4", "eps_prev4", "rev3_yoy_pct",
                                                          "eps_latest_period", "rev_latest_month", "fetched_at")}
        rec["prev_status"] = prev_status.get(t)
        today_ev = [e["event_type"] for e in all_events if e["ticker"] == t and e["trade_date"] == trade_date]
        rec["events"] = today_ev
        stocks.append(rec)

    # 5b. 籌碼：外資／投信買賣超、融資餘額（只抓要輸出的個股，依優先順序）
    chip_cache = {}
    if not a.no_chips and not a.csv_dir:
        pri = {k: i for i, k in enumerate(["A", "B", "BREAKOUT", "EXTENDED", "FALSE_BREAKOUT", "C", "INVALIDATED",
                                            "DATA_PENDING", "EXCLUDED"])}
        order = sorted(stocks, key=lambda r: (pri.get(r.get("status"), 9), -(r.get("avg20_amount_wan") or 0)))
        try:
            import fetch_chips as fc
            cdir = Path(a.cache_dir) if a.cache_dir else out / "cache"
            chip_cache, clog = fc.update_chips([r["ticker"] for r in order], trade_date, cdir / "chips.json",
                                               int(cfg.get("chips_keep_days", 40)), int(cfg.get("chips_max_calls", 450)))
            status["messages"] += clog
            for r in stocks:
                r["chips"] = fc.summarize(chip_cache.get("stocks", {}).get(r["ticker"]), trade_date)
        except Exception as e:  # noqa: BLE001
            status["messages"].append(f"籌碼取得失敗：{e!r}")

    snapshot = {
        "schema_version": cfg["schema_version"], "strategy_version": cfg["strategy_version"],
        "trade_date": trade_date, "updated_at": now_tpe(), "timezone": "Asia/Taipei",
        "data_status": data_status, "sources": sources,
        "universe_count": universe_count, "scanned_count": scanned, "fresh_count": scanned_fresh,
        "coverage_pct": coverage, "coverage_effective_pct": coverage_eff, "skipped": skipped,
        "summary": {"technical_pass": tech_pass, **counts,
                    "new_today": sum(1 for e in all_events if e["trade_date"] == trade_date and e["event_type"] == "BASE_CONFIRMED"),
                    "breakout_today": sum(1 for e in all_events if e["trade_date"] == trade_date and e["event_type"] == "BREAKOUT"),
                    "breakdown_today": sum(1 for e in all_events if e["trade_date"] == trade_date and e["event_type"] in ("BREAKDOWN", "FALSE_BREAKOUT")),
                    "anomalies": sum(1 for s in stocks if "data_anomaly" in (s.get("risk_flags") or []))},
        "prev_trade_date": prev_date,
        "stocks": stocks,
    }

    # 6. 驗證（覆蓋率、新鮮度）→ 失敗則不替換 latest
    if not a.csv_dir and coverage_eff < cfg["min_coverage_pct"]:
        status.update(delayed=True, trade_date=trade_date, coverage_pct=coverage_eff,
                      messages=status["messages"] + [f"覆蓋率 {coverage_eff}% 低於 {cfg['min_coverage_pct']}%，保留前次快照，下次重試"])
        write_json_atomic(out / "status.json", status, indent=1)
        print(f"[scan] 覆蓋率不足 {coverage_eff}%，未更新 latest")
        return 0

    # 7. 寫出：圖表 → 歷史 → 事件 → latest（最後原子替換）
    charts_dir = Path(a.charts_out) if a.charts_out else out / "charts"
    snapshot["chart_base"] = a.chart_base or None
    charts_dir.mkdir(parents=True, exist_ok=True)
    keep = set()
    for s in stocks:
        t = s["ticker"]
        core, evs, m, dff = results[t]
        if m is None:
            continue
        cser = None
        if chip_cache:
            import fetch_chips as fc
            cser = fc.series(chip_cache.get("stocks", {}).get(t))
        write_json_atomic(charts_dir / f"{t}.json", chart_payload(t, s["name"], dff, m, cfg, core, all_events, cser))
        keep.add(f"{t}.json")
        s["has_chart"] = True
    for f in charts_dir.glob("*.json"):
        if f.name not in keep:
            f.unlink()

    write_json_atomic(out / "history" / f"{trade_date}.json", snapshot)
    hist_files = sorted(p.stem for p in (out / "history").glob("????-??-??.json"))
    for old in hist_files[:-int(cfg["history_keep_days"])]:
        (out / "history" / f"{old}.json").unlink(missing_ok=True)
    hist_files = hist_files[-int(cfg["history_keep_days"]):]
    write_json_atomic(out / "history" / "index.json", {"dates": hist_files[::-1]})

    ev_store = read_json(out / "events.json", {"events": []})
    known = {}
    first_run = not ev_store.get("events")
    for e in ev_store.get("events", []):
        known[(e["ticker"], e["trade_date"], e["event_type"], e.get("base_id"))] = e
    for e in all_events:
        k = (e["ticker"], e["trade_date"], e["event_type"], e.get("base_id"))
        if k in known:
            known[k] = {**known[k], **e}  # 保留 notified / notify 標記
        elif first_run or not prev_date or e["trade_date"] > prev_date:
            # 已有事件庫時，只收比前次快照更新的事件；重放視窗滑動造成的舊日期假事件不寫入
            known[k] = {**e, "notified": False, "notify": e["event_type"] in NOTIFY_TYPES,
                        "strategy_version": cfg["strategy_version"]}
    cutoff = (pd.Timestamp(trade_date) - pd.Timedelta(days=int(cfg["events_keep_days"]))).strftime("%Y-%m-%d")
    evs_sorted = sorted((e for e in known.values() if e["trade_date"] >= cutoff),
                        key=lambda e: (e["trade_date"], e["ticker"], e["event_type"]), reverse=True)
    write_json_atomic(out / "events.json", {"updated_at": now_tpe(), "events": evs_sorted})

    write_json_atomic(out / "latest.json", snapshot)
    status.update(ok=True, trade_date=trade_date, coverage_pct=coverage_eff, scanned=scanned,
                  messages=status["messages"] + fm.LOG[-5:])
    write_json_atomic(out / "status.json", status, indent=1)
    print(f"[scan] 完成 {trade_date}：掃描 {scanned}/{universe_count}，技術通過 {tech_pass}，輸出 {len(stocks)} 檔")
    return 0


if __name__ == "__main__":
    sys.exit(main())
