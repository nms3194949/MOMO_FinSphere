"""重大事件通知（LINE Messaging API push）。

只通知「最新交易日」且尚未通知過的事件；送出後在 events.json 標記 notified=true，
同日重跑不會重發（去重鍵：ticker + trade_date + event_type + base_id）。

需要 GitHub Secrets：
  LINE_CHANNEL_ACCESS_TOKEN  官方帳號 Messaging API 的 Channel access token
  LINE_TO                    接收者 userId（或 groupId）
未設定時只列出事件、不送出，也不標記 notified。
通知內容是型態追蹤紀錄，不是買賣指令。
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "stock-base"
PAGE = "https://momowinwin.com/MOMO_FinSphere/tools/stock-base.html"

LABEL = {
    "BASE_CONFIRMED": "🟢 新符合正式築底",
    "UPGRADE_A": "⭐ 升 A 級",
    "BASE_60": "⏳ 盤整達 60 日",
    "BASE_120": "⏳ 盤整達 120 日",
    "BREAKOUT": "🔵 放量突破",
    "BREAKDOWN": "🔴 跌破支撐",
    "FALSE_BREAKOUT": "🔴 疑似假突破",
}


def build_message(trade_date: str, evs: list, stocks: dict) -> str:
    lines = [f"MOMO 低檔均線糾結｜{trade_date}", ""]
    for e in evs:
        s = stocks.get(e["ticker"], {})
        risk = []
        if "low_liquidity" in (s.get("risk_flags") or []):
            risk.append("低流動性")
        if s.get("fundamentals_pending"):
            risk.append("基本面待補")
        extra = f"（{'、'.join(risk)}）" if risk else ""
        lines.append(f"{LABEL.get(e['event_type'], e['event_type'])} {e['ticker']} {e.get('name') or ''} "
                     f"收 {e.get('close')}{extra}")
    lines += ["", "型態追蹤紀錄，非買賣建議。", PAGE]
    return "\n".join(lines)[:4900]


def main():
    latest = json.loads((DATA / "latest.json").read_text("utf-8"))
    store = json.loads((DATA / "events.json").read_text("utf-8"))
    td = latest.get("trade_date")
    if latest.get("data_status") not in ("verified", "official_unverified"):
        print("[notify] 快照非正式資料，不通知")
        return 0
    pending = [e for e in store.get("events", [])
               if e.get("trade_date") == td and e.get("notify") and not e.get("notified")]
    if not pending:
        print(f"[notify] {td} 沒有新的重大事件")
        return 0
    stocks = {s["ticker"]: s for s in latest.get("stocks", [])}
    msg = build_message(td, pending, stocks)
    print(msg)
    token, to = os.environ.get("LINE_CHANNEL_ACCESS_TOKEN"), os.environ.get("LINE_TO")
    if not token or not to:
        print("[notify] 未設定 LINE_CHANNEL_ACCESS_TOKEN / LINE_TO，只列出不送出")
        return 0
    r = requests.post("https://api.line.me/v2/bot/message/push",
                      headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                      json={"to": to, "messages": [{"type": "text", "text": msg}]}, timeout=30)
    if r.status_code != 200:
        print(f"[notify] LINE 送出失敗 HTTP {r.status_code} {r.text[:200]}")
        return 1
    keys = {(e["ticker"], e["trade_date"], e["event_type"], e.get("base_id")) for e in pending}
    for e in store["events"]:
        if (e["ticker"], e["trade_date"], e["event_type"], e.get("base_id")) in keys:
            e["notified"] = True
    tmp = DATA / "events.json.tmp"
    tmp.write_text(json.dumps(store, ensure_ascii=False, separators=(",", ":")), "utf-8")
    os.replace(tmp, DATA / "events.json")
    print(f"[notify] 已送出 {len(pending)} 則事件")
    return 0


if __name__ == "__main__":
    sys.exit(main())
