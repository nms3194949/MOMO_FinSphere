"""行情資料取得。

- 股票清單：TWSE ISIN 公開資訊（上市 strMode=2、上櫃 strMode=4），CFICode=ESVUFR 為普通股。
- 官方當日收盤：TWSE STOCK_DAY_ALL、TPEx 上櫃收盤行情 → 確認最新完整交易日、交叉核對收盤價、判斷停牌。
- 歷史 OHLCV：Yahoo Finance（yfinance），以 Adj Close / Close 推得還原因子，把 OHLC 一併還原。

每個來源都可能失敗；失敗時回傳空結果並記錄原因，由 scan.py 決定是否發布。
資料授權：正式商用前請確認各來源使用條款；網站只發布衍生指標與必要價格。
"""
from __future__ import annotations

import io
import re
import time
from datetime import date, datetime

import pandas as pd
import requests

UA = {"User-Agent": "Mozilla/5.0 (compatible; momo-stock-base/1.0; +https://momowinwin.com/)"}
LOG: list[str] = []


def log(msg: str):
    print(msg, flush=True)
    LOG.append(msg)


def _get(url, timeout=30, tries=3, **kw):
    last = None
    for k in range(tries):
        try:
            r = requests.get(url, headers=UA, timeout=timeout, **kw)
            if r.status_code == 200:
                return r
            last = f"HTTP {r.status_code}"
        except Exception as e:  # noqa: BLE001
            last = repr(e)
        time.sleep(2 + 3 * k)
    log(f"[fetch] 失敗 {url} → {last}")
    return None


def _num(s):
    if s is None:
        return None
    s = str(s).replace(",", "").strip()
    if s in ("", "--", "---", "-", "X", "除權息"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_date(s) -> date | None:
    s = re.sub(r"\D", "", str(s or ""))
    try:
        if len(s) == 8:
            return datetime.strptime(s, "%Y%m%d").date()
        if len(s) == 7:  # 民國 1151204
            return date(int(s[:3]) + 1911, int(s[3:5]), int(s[5:]))
    except ValueError:
        return None
    return None


# ---------------------------------------------------------------------------
# 股票清單
# ---------------------------------------------------------------------------

def fetch_universe() -> pd.DataFrame:
    """回傳欄位 ticker,name,market,industry,listed_date。失敗回傳空表。"""
    rows = []
    for mode, market in ((2, "TWSE"), (4, "TPEx")):
        r = _get(f"https://isin.twse.com.tw/isin/C_public.jsp?strMode={mode}")
        if r is None:
            continue
        r.encoding = "big5hkscs"
        try:
            tables = pd.read_html(io.StringIO(r.text), header=0)
        except Exception as e:  # noqa: BLE001
            log(f"[universe] 解析失敗 {market}: {e!r}")
            continue
        t = tables[0]
        t.columns = [str(c).strip() for c in t.columns]
        code_col = next((c for c in t.columns if "代號" in c), t.columns[0])
        cfi_col = next((c for c in t.columns if "CFI" in c.upper()), None)
        ind_col = next((c for c in t.columns if "產業" in c), None)
        date_col = next((c for c in t.columns if "上市日" in c or "上櫃日" in c), None)
        for _, x in t.iterrows():
            raw = str(x[code_col]).replace("　", " ").strip()
            mm = re.match(r"^(\d{4})\s+(.+)$", raw)
            if not mm:
                continue
            if cfi_col and str(x[cfi_col]).strip() != "ESVUFR":
                continue
            rows.append({
                "ticker": mm.group(1), "name": mm.group(2).strip(), "market": market,
                "industry": (str(x[ind_col]).strip() if ind_col and pd.notna(x[ind_col]) else None),
                "listed_date": (str(x[date_col]).strip() if date_col else None),
            })
    df = pd.DataFrame(rows, columns=["ticker", "name", "market", "industry", "listed_date"])
    df = df.drop_duplicates("ticker")
    log(f"[universe] 普通股 {len(df)} 檔（上市 {sum(df.market == 'TWSE')}、上櫃 {sum(df.market == 'TPEx')}）")
    return df


# ---------------------------------------------------------------------------
# 官方當日收盤
# ---------------------------------------------------------------------------

def fetch_official_quotes() -> tuple[pd.DataFrame, dict]:
    """回傳 (quotes, dates)。quotes 欄位 ticker,market,name,close,volume,trade_date。"""
    out, dates = [], {}

    # 上市
    r = _get("https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json")
    ok = False
    if r is not None:
        try:
            j = r.json()
            d = _parse_date(j.get("date"))
            fields = j.get("fields") or []
            fi = {f: k for k, f in enumerate(fields)}
            ic, iv, ino, inm = fi.get("收盤價"), fi.get("成交股數"), fi.get("證券代號"), fi.get("證券名稱")
            for row in j.get("data") or []:
                out.append({"ticker": str(row[ino]).strip(), "market": "TWSE", "name": str(row[inm]).strip(),
                            "close": _num(row[ic]), "volume": _num(row[iv]), "trade_date": d})
            dates["TWSE"] = d
            ok = d is not None and len(out) > 0
        except Exception as e:  # noqa: BLE001
            log(f"[official] TWSE rwd 解析失敗 {e!r}")
    if not ok:
        r = _get("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL")
        if r is not None:
            try:
                for x in r.json():
                    d = _parse_date(x.get("Date"))
                    out.append({"ticker": str(x.get("Code", "")).strip(), "market": "TWSE",
                                "name": str(x.get("Name", "")).strip(), "close": _num(x.get("ClosingPrice")),
                                "volume": _num(x.get("TradeVolume")), "trade_date": d})
                    dates["TWSE"] = d or dates.get("TWSE")
            except Exception as e:  # noqa: BLE001
                log(f"[official] TWSE openapi 解析失敗 {e!r}")

    # 上櫃
    r = _get("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes")
    if r is not None:
        try:
            for x in r.json():
                d = _parse_date(x.get("Date"))
                code = str(x.get("SecuritiesCompanyCode") or x.get("Code") or "").strip()
                out.append({"ticker": code, "market": "TPEx", "name": str(x.get("CompanyName", "")).strip(),
                            "close": _num(x.get("Close")),
                            "volume": _num(x.get("TradingShares") or x.get("TradeVolume")), "trade_date": d})
                dates["TPEx"] = d or dates.get("TPEx")
        except Exception as e:  # noqa: BLE001
            log(f"[official] TPEx 解析失敗 {e!r}")

    q = pd.DataFrame(out, columns=["ticker", "market", "name", "close", "volume", "trade_date"])
    log(f"[official] 當日收盤 {len(q)} 筆，日期 {dates}")
    return q, dates


# ---------------------------------------------------------------------------
# 歷史 OHLCV（Yahoo Finance）
# ---------------------------------------------------------------------------

def yahoo_symbol(ticker: str, market: str) -> str:
    return f"{ticker}.TW" if market == "TWSE" else f"{ticker}.TWO"


def fetch_history(universe: pd.DataFrame, period: str = "3y", chunk: int = 80, pause: float = 2.0) -> dict:
    """回傳 {ticker: DataFrame(open,high,low,close,volume,raw_close)}，價格為還原口徑。"""
    import yfinance as yf

    sym_map = {yahoo_symbol(t, mk): t for t, mk in zip(universe.ticker, universe.market)}
    syms = list(sym_map)
    result: dict[str, pd.DataFrame] = {}
    for k in range(0, len(syms), chunk):
        part = syms[k:k + chunk]
        for attempt in range(3):
            try:
                raw = yf.download(part, period=period, interval="1d", auto_adjust=False, actions=False,
                                  group_by="ticker", threads=True, progress=False, timeout=30)
                break
            except Exception as e:  # noqa: BLE001
                log(f"[yahoo] 批次 {k} 第 {attempt + 1} 次失敗 {e!r}")
                time.sleep(10 * (attempt + 1))
                raw = None
        if raw is None or raw.empty:
            continue
        for s in part:
            try:
                d = raw[s] if isinstance(raw.columns, pd.MultiIndex) else raw
            except KeyError:
                continue
            d = normalize_yahoo(d)
            if d is not None and len(d):
                result[sym_map[s]] = d
        time.sleep(pause)
    log(f"[yahoo] 取得歷史 {len(result)}/{len(syms)} 檔")
    return result


def normalize_yahoo(d: pd.DataFrame) -> pd.DataFrame | None:
    d = d.copy()
    d.columns = [str(c).lower().replace(" ", "_") for c in d.columns]
    need = {"open", "high", "low", "close", "volume"}
    if not need.issubset(d.columns):
        return None
    d = d.dropna(subset=["close"])
    d = d[d["close"] > 0]
    if d.empty:
        return None
    adj = d["adj_close"] if "adj_close" in d.columns else d["close"]
    factor = (adj / d["close"]).where(d["close"] > 0)
    out = pd.DataFrame({
        "open": d["open"] * factor, "high": d["high"] * factor, "low": d["low"] * factor,
        "close": adj, "volume": d["volume"], "raw_close": d["close"],
    })
    out.index = pd.to_datetime(out.index).tz_localize(None).normalize()
    out = out[~out.index.duplicated(keep="last")].sort_index()
    return out
