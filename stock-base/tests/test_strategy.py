"""規格第 9 節最低驗收測試（合成資料）。執行：python -m pytest stock-base/tests -q"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import yaml

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
import indicators as ind  # noqa: E402
import fetch_market as fm  # noqa: E402
import scan  # noqa: E402

CFG = yaml.safe_load((HERE.parent / "config" / "strategy.yaml").read_text("utf-8"))


def make(closes, vols=None, noise_hl=0.006, seed=1):
    closes = np.asarray(closes, float)
    n = len(closes)
    idx = pd.bdate_range("2024-01-01", periods=n)
    rng = np.random.default_rng(seed)
    hi = closes * (1 + noise_hl * rng.uniform(0.3, 1, n))
    lo = closes * (1 - noise_hl * rng.uniform(0.3, 1, n))
    op = (hi + lo) / 2
    v = np.full(n, 2_000_000.0) if vols is None else np.asarray(vols, float)
    return pd.DataFrame({"open": op, "high": hi, "low": lo, "close": closes, "volume": v, "raw_close": closes},
                        index=idx)


def low_base(n_flat=160, level=60.0, seed=3, vol_decline=True):
    rng = np.random.default_rng(seed)
    a = np.full(280, 100.0) + rng.normal(0, 0.5, 280)
    b = np.linspace(100, level, 80)
    c = level * (1 + rng.normal(0, 0.004, n_flat))
    closes = np.concatenate([a, b, c])
    vols = np.full(len(closes), 2_000_000.0)
    if vol_decline:
        vols[-5:] = 1_000_000.0
    return make(closes, vols)


def run(df, ticker="T", manual=False, fundamentals=None, fresh=True):
    m = ind.compute_metrics(df, CFG)
    base, events = ind.replay(df, m, CFG, ticker, manual)
    ev = ind.evaluate_latest(df, m, CFG, base, fundamentals, fresh, manual)
    return m, base, events, ev


GOOD_FUND = {"eps_last4": 2.0, "eps_prev4": 1.5, "rev3_yoy_pct": 3.0}


def test_low_base_passes_and_scores_A_with_fundamentals():
    df = low_base()
    m, base, events, ev = run(df, fundamentals=GOOD_FUND)
    assert ev["technical_pass"], ev["failed_gates"]
    assert int(m["base_days"].iloc[-1]) == 120
    assert ev["status"] == "A"
    assert ev["score"] is not None and ev["score"] >= 80
    assert any(e["event_type"] == "BASE_CONFIRMED" for e in events)


def test_missing_fundamentals_never_A_and_score_null():
    df = low_base()
    _, _, _, ev = run(df, fundamentals=None)
    assert ev["technical_pass"]
    assert ev["status"] == "B"
    assert ev["score"] is None and ev["fundamentals_pending"]
    assert ev["available_max_score"] == 90


def test_flat_price_zero_volume_not_selected():
    closes = np.r_[np.linspace(100, 50, 200), np.full(200, 50.0)]
    vols = np.r_[np.full(200, 1e6), np.zeros(200)]
    df = make(closes, vols, noise_hl=0.0)
    m, _, _, ev = run(df)
    assert not ev["technical_pass"]
    assert m["anomaly"].iloc[-1]
    assert ev["status"] not in ("A", "B")


def test_zero_denominator_returns_nan():
    df = make(np.full(300, 10.0), noise_hl=0.0)
    m = ind.compute_metrics(df, CFG)
    assert np.isnan(m["position252"].iloc[-1])  # H252 == L252


def test_high_level_consolidation_never_passes():
    rng = np.random.default_rng(5)
    closes = np.r_[np.linspace(50, 100, 200), 100 * (1 + rng.normal(0, 0.004, 200))]
    df = make(closes, np.r_[np.full(395, 2e6), np.full(5, 1e6)])
    _, _, _, ev = run(df, fundamentals=GOOD_FUND)
    assert not ev["gates"]["g1"]
    assert not ev["technical_pass"]
    assert ev["status"] not in ("A",)


def test_steady_decline_not_a_base():
    closes = np.linspace(100, 55, 400)
    df = make(closes)
    _, _, _, ev = run(df)
    assert not ev["technical_pass"]
    assert not ev["gates"]["g4"] or not ev["gates"]["g2"]


def test_short_ma_overlap_alone_is_not_four_line():
    # 先跌後短期平：MA5/10/20 重合但季線仍遠
    rng = np.random.default_rng(7)
    closes = np.r_[np.full(250, 100.0), np.linspace(100, 60, 120), 60 * (1 + rng.normal(0, 0.002, 30))]
    df = make(closes)
    m, _, _, ev = run(df)
    assert m["s3"].iloc[-1] <= 2
    assert m["s4"].iloc[-1] > 3
    assert not ev["technical_pass"]


def test_breakout_excludes_today_and_event_kept_when_s4_expands():
    df = low_base()
    last = df.index[-1] + pd.offsets.BDay(1)
    res = df["high"].max() if False else df["high"].iloc[-160:].max()
    row = pd.DataFrame({"open": [res], "high": [res * 1.05], "low": [res], "close": [res * 1.04],
                        "volume": [6_000_000.0], "raw_close": [res * 1.04]}, index=[last])
    df2 = pd.concat([df, row])
    m, base, events, ev = run(df2)
    bo = [e for e in events if e["event_type"] == "BREAKOUT"]
    assert bo and bo[-1]["trade_date"] == last.strftime("%Y-%m-%d")
    assert abs(bo[-1]["resistance"] - round(res, 2)) < 0.02  # 基準不含突破當日
    assert ev["status"] == "BREAKOUT"


def test_breakout_needs_volume():
    df = low_base()
    last = df.index[-1] + pd.offsets.BDay(1)
    res = df["high"].iloc[-160:].max()
    row = pd.DataFrame({"open": [res], "high": [res * 1.03], "low": [res], "close": [res * 1.02],
                        "volume": [1_500_000.0], "raw_close": [res * 1.02]}, index=[last])
    _, _, events, _ = run(pd.concat([df, row]))
    assert not any(e["event_type"] == "BREAKOUT" and e["trade_date"] == last.strftime("%Y-%m-%d") for e in events)


def test_extended_breakout():
    df = low_base()
    last = df.index[-1] + pd.offsets.BDay(1)
    res = df["high"].iloc[-160:].max()
    row = pd.DataFrame({"open": [res], "high": [res * 1.09], "low": [res], "close": [res * 1.08],
                        "volume": [8e6], "raw_close": [res * 1.08]}, index=[last])
    _, _, _, ev = run(pd.concat([df, row]))
    assert ev["status"] == "EXTENDED"


def test_false_breakout_within_3_days():
    df = low_base()
    res = df["high"].iloc[-160:].max()
    days = pd.bdate_range(df.index[-1] + pd.offsets.BDay(1), periods=3)
    closes = [res * 1.03, res * 1.01, res * 0.995]
    vols = [6e6, 2e6, 2e6]
    rows = pd.DataFrame({"open": closes, "high": [c * 1.005 for c in closes], "low": [c * 0.995 for c in closes],
                         "close": closes, "volume": vols, "raw_close": closes}, index=days)
    _, _, events, ev = run(pd.concat([df, rows]))
    types = [e["event_type"] for e in events]
    assert "BREAKOUT" in types and "FALSE_BREAKOUT" in types
    assert ev["status"] == "FALSE_BREAKOUT"


def test_breakdown_invalidates():
    df = low_base()
    sup = df["low"].iloc[-160:].min()
    last = df.index[-1] + pd.offsets.BDay(1)
    row = pd.DataFrame({"open": [sup], "high": [sup], "low": [sup * 0.96], "close": [sup * 0.97],
                        "volume": [3e6], "raw_close": [sup * 0.97]}, index=[last])
    _, _, events, ev = run(pd.concat([df, row]))
    assert events[-1]["event_type"] == "BREAKDOWN"
    assert ev["status"] == "INVALIDATED"


def test_ex_dividend_does_not_create_breakdown():
    df = low_base()
    # 把還原價還原成「原始價」：最後 20 天之前的原始價高 5%（除息缺口），adj_close 連續
    raw = df["close"].copy()
    raw.iloc[:-20] *= 1.05
    y = pd.DataFrame({"Open": df["open"] * raw / df["close"], "High": df["high"] * raw / df["close"],
                      "Low": df["low"] * raw / df["close"], "Close": raw, "Adj Close": df["close"],
                      "Volume": df["volume"]})
    norm = fm.normalize_yahoo(y)
    assert np.allclose(norm["close"].values, df["close"].values)
    _, _, events, ev = run(norm)
    assert not any(e["event_type"] == "BREAKDOWN" for e in events)
    assert ev["technical_pass"]


def test_missing_values_not_filled_with_zero():
    df = low_base()
    df.iloc[-3, df.columns.get_loc("volume")] = np.nan
    m, _, _, ev = run(df)
    assert np.isnan(m["vol_ratio"].iloc[-1])
    assert ev["status"] == "DATA_PENDING"


def test_stale_data_is_pending():
    df = low_base()
    _, _, _, ev = run(df, fresh=False)
    assert ev["status"] == "DATA_PENDING"


def test_low_liquidity_flag_kept_for_manual():
    df = low_base()
    df["volume"] = df["volume"] / 10  # 平均 < 500 張
    _, _, _, ev = run(df, manual=True)
    assert "low_liquidity" in ev["risk_flags"]


def test_base_window_counts_trading_days_only():
    df = low_base()
    m = ind.compute_metrics(df, CFG)
    # 第 120 個視窗只看最後 120 列交易資料，與日曆日無關
    n = 120
    exp = (df["high"].iloc[-n:].max() / df["low"].iloc[-n:].min() - 1) * 100
    assert abs(m["range120"].iloc[-1] - exp) < 1e-9


# ---------------------------------------------------------------------------
# 端到端：CSV 離線執行兩次，事件不重複、latest 原子寫出
# ---------------------------------------------------------------------------

def _write_csv(dirp: Path, t: str, df: pd.DataFrame):
    d = df.rename(columns={"open": "Open", "high": "High", "low": "Low", "close": "Close", "volume": "Volume"})
    d = d.drop(columns=["raw_close"])
    d.index.name = "date"
    d.to_csv(dirp / f"{t}.csv")


def test_end_to_end_idempotent(tmp_path):
    src = tmp_path / "csv"
    src.mkdir()
    pd.DataFrame([{"ticker": "9904", "name": "寶成", "market": "TWSE", "industry": "運動休閒"},
                  {"ticker": "1111", "name": "測試高檔", "market": "TWSE", "industry": "x"},
                  {"ticker": "2222", "name": "測試底部", "market": "TPEx", "industry": "y"}]).to_csv(
        src / "universe.csv", index=False)
    _write_csv(src, "2222", low_base())
    rng = np.random.default_rng(5)
    _write_csv(src, "1111", make(np.r_[np.linspace(50, 100, 200), 100 * (1 + rng.normal(0, 0.004, 240))]))
    _write_csv(src, "9904", low_base(seed=9).iloc[-200:])  # 歷史不足
    out = tmp_path / "out"
    assert scan.main(["--csv-dir", str(src), "--out", str(out)]) == 0
    latest = json.loads((out / "latest.json").read_text("utf-8"))
    s = {x["ticker"]: x for x in latest["stocks"]}
    assert s["2222"]["technical_pass"] is True
    assert "9904" not in s  # 歷史不足且非人工觀察 → 只計數、不輸出
    assert "1111" not in s or s["1111"]["status"] != "A"
    assert (out / "charts" / "2222.json").exists()
    ev1 = json.loads((out / "events.json").read_text("utf-8"))["events"]
    assert scan.main(["--csv-dir", str(src), "--out", str(out), "--force"]) == 0
    ev2 = json.loads((out / "events.json").read_text("utf-8"))["events"]
    keys = [(e["ticker"], e["trade_date"], e["event_type"], e.get("base_id")) for e in ev2]
    assert len(keys) == len(set(keys)) == len(ev1)
    assert not list(out.rglob("*.tmp"))


def test_chips_parse_and_summary():
    import fetch_chips as fc
    rows = []
    for i, d in enumerate(["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]):
        rows += [{"date": d, "name": "Foreign_Investor", "buy": 300_000, "sell": 100_000},   # +200 張
                 {"date": d, "name": "Investment_Trust", "buy": 0, "sell": 50_000 if i >= 3 else 0},
                 {"date": d, "name": "Dealer_self", "buy": 10_000, "sell": 0}]
    inst = fc.parse_institutional(rows)
    assert inst["2026-12-17"] == [200, -50, 10]
    mg = {d: [1000 + k * 10, 5000] for k, d in enumerate(sorted(inst))}
    s = fc.summarize({"inst": inst, "margin": mg}, "2026-12-17")
    assert s["foreign_5d"] == 1000 and s["foreign_streak"] == 6
    assert s["trust_streak"] == -3 and s["trust_5d"] == -150
    assert s["margin_balance"] == 1050 and s["margin_chg_5d"] == 50 and s["margin_usage_pct"] == 21.0
    assert not s["inst_stale"]


# ---------- 官方收盤來源 ----------

def test_twse_day_all_csv():
    raw = ('日期,證券代號,證券名稱,成交股數,成交金額,開盤價,最高價,最低價,收盤價,漲跌價差,成交筆數\r\n'
           '"1151222","2330","台積電","30,000,000","1","1","1","1","1,500.00","1","1"\r\n').encode("utf-8")
    rows, d = fm.parse_twse_day_all(raw)
    assert str(d) == "2026-12-22" and rows[0]["ticker"] == "2330" and rows[0]["close"] == 1500.0 and rows[0]["volume"] == 3e7


def test_twse_mi_index():
    f = ["證券代號", "證券名稱", "成交股數", "成交筆數", "成交金額", "開盤價", "最高價", "最低價", "收盤價"]
    j = {"stat": "OK", "date": "20261221", "tables": [{"fields": ["指數", "收盤指數"], "data": [["x", "1"]]},
                                                     {"fields": f, "data": [["1101", "台泥", "1,000", "1", "1", "1", "1", "1", "--"]]}]}
    rows, d = fm.parse_twse_mi_index(j)
    assert str(d) == "2026-12-21" and rows[0]["close"] is None and rows[0]["volume"] == 1000
    assert fm.parse_twse_mi_index({"stat": "很抱歉，沒有符合條件的資料!"}) == ([], None)
