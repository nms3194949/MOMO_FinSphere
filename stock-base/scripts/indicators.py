"""MOMO 低檔均線糾結｜指標、正式門檻、評分、盤整區狀態機。

所有價格指標使用同一口徑的還原 OHLC（向後還原，最新價格等於現價）。
缺資料一律回傳 NaN / None，不補零；分母為零回傳 NaN。
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

NAN = float("nan")


def _nz(x):
    """NaN → None，其餘轉成 Python float（輸出 JSON 用）。"""
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def r2(x, nd=2):
    v = _nz(x)
    return None if v is None else round(v, nd)


# ---------------------------------------------------------------------------
# 1. 向量化指標（整段歷史一次算完，供當日判斷、重放與圖表使用）
# ---------------------------------------------------------------------------

def compute_metrics(df: pd.DataFrame, cfg: dict) -> pd.DataFrame:
    """df：index 為交易日（遞增），欄位 open/high/low/close/volume（還原價、股數）。"""
    h, l, c, v = df["high"], df["low"], df["close"], df["volume"]
    m = pd.DataFrame(index=df.index)

    # 4.1 52 週位階
    H = h.rolling(252, min_periods=252).max()
    L = l.rolling(252, min_periods=252).min()
    rng = H - L
    m["h252"], m["l252"] = H, L
    m["position252"] = ((c - L) / rng * 100).where(rng > 0)
    m["drawdown252"] = ((H - c) / H * 100).where(H > 0)
    m["chg120"] = ((c / c.shift(120) - 1) * 100).where(c.shift(120) > 0)

    # 4.2 均線糾結
    for n in cfg["ma_periods"]:
        m[f"ma{n}"] = c.rolling(n, min_periods=n).mean()

    def spread(periods):
        cols = [f"ma{p}" for p in periods]
        mx = m[cols].max(axis=1, skipna=False)
        mn = m[cols].min(axis=1, skipna=False)
        return ((mx / mn - 1) * 100).where(mn > 0)

    m["s3"] = spread([5, 10, 20])
    m["s4"] = spread([5, 10, 20, 60])
    m["s5"] = spread([5, 10, 20, 60, 120])
    m["s6"] = spread([5, 10, 20, 60, 120, 240])
    ok = ((m["s3"] <= cfg["ma_short_spread_max_pct"]) & (m["s4"] <= cfg["ma_four_spread_max_pct"])).astype(float)
    ok[m["s3"].isna() | m["s4"].isna()] = NAN
    lb = cfg["convergence_lookback"]
    m["conv10"] = ok.rolling(lb, min_periods=lb).sum()

    # 4.3 盤整
    for n in sorted(set(cfg["base_windows"]) | {20}):
        hi = h.rolling(n, min_periods=n).max()
        lo = l.rolling(n, min_periods=n).min()
        m[f"range{n}"] = ((hi / lo - 1) * 100).where(lo > 0)
    smallest = min(cfg["base_windows"])
    bd = pd.Series(0.0, index=df.index)
    bd[m[f"range{smallest}"].isna()] = NAN
    for n in sorted(cfg["base_windows"]):  # 由小到大，較大視窗覆蓋 → 取最大
        bd[m[f"range{n}"] <= cfg["base_range_max_pct"]] = n
    m["base_days"] = bd

    k = cfg["no_new_low_lookback"]
    prior_low = l.shift(k).rolling(k, min_periods=k).min()
    recent_low = l.rolling(k, min_periods=k).min()
    m["low_shift"] = ((recent_low / prior_low - 1) * 100).where(prior_low > 0)
    sl = cfg["ma60_slope_lookback"]
    m["ma60_slope10"] = ((m["ma60"] / m["ma60"].shift(sl) - 1) * 100).where(m["ma60"].shift(sl) > 0)

    # 4.4 量能
    v5 = v.rolling(5, min_periods=5).mean()
    v20 = v.rolling(20, min_periods=20).mean()
    m["vol_ratio"] = (v5 / v20).where(v20 > 0)
    m["avg20_lots"] = v20 / 1000.0
    m["prior_v20"] = v.shift(1).rolling(20, min_periods=20).mean()
    m["zero_vol20"] = (v.fillna(0) <= 0).astype(float).rolling(20, min_periods=20).sum()

    # 資料異常：停牌／零成交過多、完全不動的價格
    m["anomaly"] = (m["zero_vol20"] >= cfg["zero_volume_days_max"]) | (m["range20"] == 0)

    # 正式門檻（g5 由狀態機決定）
    m["g1"] = (m["position252"] <= cfg["low_position_max_pct"]) & (m["drawdown252"] >= cfg["high_drawdown_min_pct"])
    m["g2"] = (m["base_days"] >= min(cfg["base_windows"])) & (m["range20"] <= cfg["recent_20_range_max_pct"])
    m["g3"] = (m["s3"] <= cfg["ma_short_spread_max_pct"]) & (m["s4"] <= cfg["ma_four_spread_max_pct"]) & (
        m["conv10"] >= cfg["convergence_min_days"])
    m["g4"] = (m["ma60_slope10"] >= -cfg["ma60_slope_abs_max_pct"]) & (
        m["ma60_slope10"] <= cfg["ma60_slope_rising_max_pct"]) & (
        m["low_shift"] >= -cfg["no_new_low_tolerance_pct"])
    m["g6"] = m[REQUIRED_FIELDS].notna().all(axis=1)
    m["form_ok"] = m["g1"] & m["g2"] & m["g3"] & m["g4"] & m["g6"] & ~m["anomaly"]

    m["tech_score"], m["tech_known"], m["tech_avail"] = _tech_score_vec(m, cfg)
    return m


REQUIRED_FIELDS = ["position252", "drawdown252", "base_days", "range20", "s3", "s4", "conv10",
                   "ma60_slope10", "low_shift", "vol_ratio"]


# ---------------------------------------------------------------------------
# 2. 評分（第 5 節）
# ---------------------------------------------------------------------------

def _step(x, rules, default=0.0):
    """rules: [(門檻, 分數)]，x <= 門檻 依序匹配。"""
    out = np.where(np.isnan(x), np.nan, default)
    done = np.isnan(x)
    for thr, pts in rules:
        hit = (~done) & (x <= thr)
        out = np.where(hit, pts, out)
        done = done | hit
    return out


def _step_ge(x, rules, default=0.0):
    out = np.where(np.isnan(x), np.nan, default)
    done = np.isnan(x)
    for thr, pts in rules:
        hit = (~done) & (x >= thr)
        out = np.where(hit, pts, out)
        done = done | hit
    return out


TECH_ITEMS = {  # 名稱: 滿分
    "base": 30, "position": 15, "drawdown": 10, "s3": 6, "s4": 9, "s5": 3, "conv": 2, "range20": 10, "volume": 5,
}


def tech_item_points(m: pd.DataFrame) -> dict[str, np.ndarray]:
    a = lambda col: m[col].to_numpy(dtype=float)
    conv = a("conv10")
    return {
        "base": _step_ge(a("base_days"), [(120, 30), (60, 25), (40, 20)]),
        "position": _step(a("position252"), [(15, 15), (30, 10), (40, 5)]),
        "drawdown": _step_ge(a("drawdown252"), [(25, 10), (15, 5)]),
        "s3": _step(a("s3"), [(2, 6), (3, 3)]),
        "s4": _step(a("s4"), [(3, 9), (5, 4)]),
        "s5": _step(a("s5"), [(3, 3)]),
        "conv": np.where(np.isnan(conv), np.nan, np.where(conv >= 7, 2.0, 0.0)),
        "range20": _step(a("range20"), [(8, 10), (10, 8), (15, 4)]),
        "volume": _step(a("vol_ratio"), [(0.7, 5), (0.9, 3), (1.0, 1)]),
    }


def _tech_score_vec(m, cfg):
    pts = tech_item_points(m)
    arr = np.vstack(list(pts.values()))
    maxes = np.array(list(TECH_ITEMS.values()), dtype=float)[:, None]
    known = np.nansum(arr, axis=0)
    avail = np.where(np.isnan(arr), 0, maxes).sum(axis=0)
    full = np.where(np.isnan(arr).any(axis=0), np.nan, known)
    return full, known, avail


def fundamental_points(f: dict | None) -> dict:
    """f: {eps_last4, eps_prev4, rev3_yoy_pct}。缺值 → 該項 None。"""
    f = f or {}
    e4, p4, ry = _nz(f.get("eps_last4")), _nz(f.get("eps_prev4")), _nz(f.get("rev3_yoy_pct"))
    return {
        "eps_positive": None if e4 is None else (4.0 if e4 > 0 else 0.0),
        "eps_growth": None if (e4 is None or p4 is None) else (3.0 if e4 >= p4 else 0.0),
        "revenue_yoy": None if ry is None else (3.0 if ry >= 0 else 0.0),
    }


FUND_MAX = {"eps_positive": 4, "eps_growth": 3, "revenue_yoy": 3}


# ---------------------------------------------------------------------------
# 3. 盤整區狀態機（重放最近 N 日，可重現且冪等）
# ---------------------------------------------------------------------------

@dataclass
class Base:
    base_id: str
    start_i: int
    end_i: int            # 最後一個「仍符合正式築底」的交易日（突破基準只用到前一日）
    confirmed_i: int
    state: str = "base"   # base / breakout / invalidated / false_breakout / done
    event_i: int | None = None
    breakout_i: int | None = None
    extended: bool = False
    history: list = field(default_factory=list)


def replay(df: pd.DataFrame, m: pd.DataFrame, cfg: dict, ticker: str, manual: bool = False):
    """回傳 (active_base, events)。事件含 i（索引）以便判斷是否為最新交易日。"""
    n = len(df)
    start = max(1, n - int(cfg["replay_days"]))
    h, l, c, v = (df[k].to_numpy(float) for k in ("high", "low", "close", "volume"))
    form = m["form_ok"].to_numpy(bool)
    bd = m["base_days"].to_numpy(float)
    pv20 = m["prior_v20"].to_numpy(float)
    dates = [d.strftime("%Y-%m-%d") for d in df.index]
    buf = cfg["breakout_buffer_pct"] / 100
    hold = int(cfg["event_status_hold_days"])
    fb_days = int(cfg["false_breakout_days"])
    bvr_min = cfg["breakout_volume_ratio"]
    ext_max = cfg["breakout_max_extension_pct"]

    active: Base | None = None
    events: list[dict] = []

    def ev(i, etype, base, **detail):
        events.append({"i": i, "trade_date": dates[i], "event_type": etype,
                       "base_id": base.base_id if base else None, "close": r2(c[i]), **detail})

    for i in range(start, n):
        # --- (a) 先用「已確認的盤整區」判斷突破／跌破／假突破（不含當日） ---
        if active is not None and active.state in ("base", "breakout"):
            seg = slice(active.start_i, active.end_i + 1)
            res, sup = np.nanmax(h[seg]), np.nanmin(l[seg])
            ext = (c[i] / res - 1) * 100 if res > 0 else NAN
            if active.state == "base":
                bvr = v[i] / pv20[i] if pv20[i] and pv20[i] > 0 else NAN
                if c[i] < sup * (1 - buf):
                    active.state, active.event_i = "invalidated", i
                    ev(i, "BREAKDOWN", active, support=r2(sup), resistance=r2(res))
                elif c[i] > res * (1 + buf) and not math.isnan(bvr) and bvr >= bvr_min:
                    active.state, active.event_i, active.breakout_i = "breakout", i, i
                    ev(i, "BREAKOUT", active, resistance=r2(res), support=r2(sup),
                       break_vol_ratio=r2(bvr), extension_pct=r2(ext))
                    if ext > ext_max:
                        active.extended = True
                        ev(i, "EXTENDED", active, extension_pct=r2(ext))
            elif active.state == "breakout":
                since = i - active.breakout_i
                if c[i] < sup * (1 - buf):
                    active.state, active.event_i = "invalidated", i
                    ev(i, "BREAKDOWN", active, support=r2(sup), resistance=r2(res))
                elif since <= fb_days and c[i] < res:
                    active.state, active.event_i = "false_breakout", i
                    ev(i, "FALSE_BREAKOUT", active, resistance=r2(res))
                else:
                    if ext > ext_max and not active.extended:
                        active.extended = True
                        ev(i, "EXTENDED", active, extension_pct=r2(ext))
                    if since > hold:
                        active.state = "done"
        elif active is not None and active.state in ("invalidated", "false_breakout"):
            if active.event_i is not None and i - active.event_i > hold:
                active.state = "done"

        # --- (b) 盤整天數跨越 60／120 日（有效盤整區或人工觀察股） ---
        if i >= 1 and not math.isnan(bd[i]) and not math.isnan(bd[i - 1]):
            tracked = manual or (active is not None and active.state == "base")
            for lv in (60, 120):
                if tracked and bd[i] >= lv > bd[i - 1]:
                    ev(i, f"BASE_{lv}", active if (active and active.state == "base") else None,
                       base_days=int(bd[i]))

        # --- (c) 當日符合正式築底 → 建立新盤整區或延長既有盤整區 ---
        if form[i]:
            if active is not None and active.state == "base":
                active.end_i = i
            elif active is None or active.state == "done":
                # 跌破／假突破後先保留警示 event_status_hold_days 日，再允許建立新版本盤整區
                s = max(0, i - int(bd[i]) + 1)
                active = Base(base_id=f"{ticker}-{dates[i].replace('-', '')}", start_i=s, end_i=i, confirmed_i=i)
                ev(i, "BASE_CONFIRMED", active, base_days=int(bd[i]),
                   support=r2(np.nanmin(l[s:i + 1])), resistance=r2(np.nanmax(h[s:i + 1])))
    return active, events


def base_info(df: pd.DataFrame, base: Base | None) -> dict | None:
    if base is None:
        return None
    seg = slice(base.start_i, base.end_i + 1)
    idx = df.index
    res = float(np.nanmax(df["high"].to_numpy(float)[seg]))
    sup = float(np.nanmin(df["low"].to_numpy(float)[seg]))
    c = float(df["close"].iloc[-1])
    return {
        "base_id": base.base_id,
        "state": base.state,
        "start_date": idx[base.start_i].strftime("%Y-%m-%d"),
        "end_date": idx[base.end_i].strftime("%Y-%m-%d"),
        "confirmed_date": idx[base.confirmed_i].strftime("%Y-%m-%d"),
        "event_date": idx[base.event_i].strftime("%Y-%m-%d") if base.event_i is not None else None,
        "breakout_date": idx[base.breakout_i].strftime("%Y-%m-%d") if base.breakout_i is not None else None,
        "days_since_event": (len(df) - 1 - base.event_i) if base.event_i is not None else None,
        "support": r2(sup),
        "resistance": r2(res),
        "extension_pct": r2((c / res - 1) * 100) if res > 0 else None,
        "extended": base.extended,
    }


# ---------------------------------------------------------------------------
# 4. 當日彙整：門檻、分數、狀態
# ---------------------------------------------------------------------------

GATE_LABELS = {
    "g1": "低位階且充分修正（Position252≤30、Drawdown252≥25）",
    "g2": "盤整≥40日且近20日振幅≤10%",
    "g3": "S3≤2%、S4≤3%，且近10日至少7日糾結",
    "g4": "季線斜率 -1%~+2% 且未明顯創新低",
    "g5": "未突破、未跌破盤整支撐、無資料異常",
    "g6": "必要行情欄位完整",
}


def evaluate_latest(df, m, cfg, base, fundamentals: dict | None, fresh: bool, manual: bool):
    """回傳當日彙整 dict（不含名稱等靜態資訊）。"""
    row = m.iloc[-1]
    binfo = base_info(df, base)
    gates = {g: bool(row[g]) for g in ("g1", "g2", "g3", "g4", "g6")}
    anomaly = bool(row["anomaly"])
    state = binfo["state"] if binfo else None
    gates["g5"] = (state in (None, "base", "done")) and not anomaly
    technical_pass = all(gates.values()) and fresh

    pts = {k: _nz(v[-1]) for k, v in tech_item_points(m.iloc[[-1]]).items()}
    fp = fundamental_points(fundamentals)
    all_pts = {**pts, **fp}
    maxes = {**TECH_ITEMS, **FUND_MAX}
    known = sum(v for v in all_pts.values() if v is not None)
    avail = sum(maxes[k] for k, v in all_pts.items() if v is not None)
    tech_complete = all(v is not None for v in pts.values())
    fund_complete = all(v is not None for v in fp.values())
    technical_score = sum(pts.values()) if tech_complete else None
    score = known if (tech_complete and fund_complete) else None

    pos = _nz(row["position252"])
    s4 = _nz(row["s4"])
    bd = _nz(row["base_days"])
    hold = cfg["event_status_hold_days"]
    dse = binfo["days_since_event"] if binfo else None

    if not fresh or not gates["g6"]:
        status = "DATA_PENDING"
    elif state == "invalidated" and dse is not None and dse <= hold:
        status = "INVALIDATED"
    elif state == "false_breakout" and dse is not None and dse <= hold:
        status = "FALSE_BREAKOUT"
    elif state == "breakout":
        ext = binfo.get("extension_pct")
        status = "EXTENDED" if (ext is not None and ext > cfg["breakout_max_extension_pct"]) else "BREAKOUT"
    elif technical_pass:
        status = "A" if (score is not None and score >= cfg["priority_score_min"]) else "B"
    elif pos is not None and pos <= cfg["low_position_max_pct"] and known >= cfg["watch_score_min"]:
        # known_score 為完整分數下限：known≥65 代表完整分數必然≥65
        status = "B"
    elif (pos is not None and pos <= cfg["c_grade_position_max_pct"] and
          ((bd is not None and bd >= min(cfg["base_windows"])) or (s4 is not None and s4 <= cfg["c_grade_s4_max_pct"]))):
        status = "C"
    elif manual:
        status = "C"
    else:
        status = "EXCLUDED"

    risk = []
    lots = _nz(row["avg20_lots"])
    if lots is not None and lots < cfg["min_average_volume_lots"]:
        risk.append("low_liquidity")
    if anomaly:
        risk.append("data_anomaly")
    if not fund_complete:
        risk.append("fundamentals_pending")
    else:
        if fp["eps_positive"] == 0:
            risk.append("eps_negative")
    chg = _nz(row["chg120"])
    if chg is not None and chg >= 30:
        risk.append("recent_rally")

    failed = [g for g in ("g1", "g2", "g3", "g4", "g5", "g6") if not gates[g]]
    return {
        "status": status,
        "technical_pass": technical_pass,
        "gates": gates,
        "failed_gates": failed,
        "score": r2(score, 1),
        "technical_score": r2(technical_score, 1),
        "known_score": r2(known, 1),
        "available_max_score": r2(avail, 1),
        "score_items": {k: r2(v, 1) for k, v in all_pts.items()},
        "fundamentals_pending": not fund_complete,
        "risk_flags": risk,
        "base": binfo,
    }


def latest_numbers(df: pd.DataFrame, m: pd.DataFrame, cfg: dict) -> dict:
    row = m.iloc[-1]
    rngs = {}
    for n in [20] + sorted(cfg["base_windows"]):
        hi = df["high"].iloc[-n:]
        lo = df["low"].iloc[-n:]
        if len(df) >= n:
            rngs[str(n)] = {
                "pct": r2(row[f"range{n}"]),
                "high": r2(hi.max()), "low": r2(lo.min()),
                "start": df.index[-n].strftime("%Y-%m-%d"), "end": df.index[-1].strftime("%Y-%m-%d"),
            }
        else:
            rngs[str(n)] = None
    return {
        "adjusted_close": r2(df["close"].iloc[-1]),
        "ma": {str(n): r2(row[f"ma{n}"]) for n in cfg["ma_periods"]},
        "position252_pct": r2(row["position252"]),
        "drawdown252_pct": r2(row["drawdown252"]),
        "chg120_pct": r2(row["chg120"]),
        "base_days": None if pd.isna(row["base_days"]) else int(row["base_days"]),
        "range": rngs,
        "range_pct": {k: (v["pct"] if v else None) for k, v in rngs.items()},
        "spread_pct": {k: r2(row[k]) for k in ("s3", "s4", "s5", "s6")},
        "convergence_days_10": None if pd.isna(row["conv10"]) else int(row["conv10"]),
        "ma60_slope10_pct": r2(row["ma60_slope10"]),
        "low_shift_pct": r2(row["low_shift"]),
        "vol_ratio": r2(row["vol_ratio"]),
        "avg20_lots": r2(row["avg20_lots"], 0),
        # 20 日平均成交金額（萬元，原始價 × 股數）
        "avg20_amount_wan": (r2((df["raw_close"] * df["volume"]).iloc[-20:].mean() / 1e4, 0)
                             if "raw_close" in df and len(df) >= 20 else None),
    }
