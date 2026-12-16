# MOMO 低檔均線糾結股票追蹤系統（v1.0）

網頁：`tools/stock-base.html` → https://momowinwin.com/MOMO_FinSphere/tools/stock-base.html
規格：依《MOMO 低檔均線糾結股票追蹤規格 v1.0》實作。

## 結構

| 路徑 | 用途 |
|---|---|
| `stock-base/config/strategy.yaml` | 所有門檻、權重、保留天數（改參數只改這裡，並更新 `strategy_version`） |
| `stock-base/config/watchlist.json` | 人工觀察名單（目前清空；填入的個股會永遠顯示） |
| `stock-base/config/negative_samples.json` | 型態負樣本（目前清空） |
| `stock-base/scripts/indicators.py` | 指標、六項正式門檻、100 分評分、盤整區狀態機 |
| `stock-base/scripts/fetch_market.py` | 普通股清單（證交所 ISIN）、官方當日收盤（TWSE/TPEx）、歷史 OHLCV（Yahoo） |
| `stock-base/scripts/fetch_chips.py` | 籌碼：三大法人買賣超（FinMind 逐檔）、融資餘額（證交所／櫃買 OpenAPI 每日累積），快取放資料 repo |
| `stock-base/scripts/fetch_fundamentals.py` | 基本面（FinMind；只抓候選與人工觀察，快取 7 天） |
| `stock-base/scripts/scan.py` | 主程式：驗證 → 計算 → 分級 → 輸出 |
| `stock-base/scripts/notify.py` | LINE 重大事件通知（同日不重發） |
| `stock-base/tests/` | 規格第 9 節驗收測試（合成資料） |
| `data/stock-base/` | 網站讀取的輸出：`latest.json`、`history/`、`events.json`、`charts/`、`status.json` |
| `nms3194949/stock-base-data` | 個股圖表（設了 `STOCK_DATA_TOKEN` 後改放這裡，每天 force push 覆蓋、不累積歷史；網頁依 `latest.json` 的 `chart_base` 讀取） |
| `.github/workflows/stock-base-scan.yml` | 交易日 18:30 掃描、20:30 補跑 |

## 設計重點

- **還原價口徑**：Yahoo `Adj Close ÷ Close` 推得還原因子，OHLC 一起還原；畫面收盤價為實際價。盤整區用「日期區間」保存，每次依最新還原價重算撐壓，除權息不會製造假突破／假跌破。
- **重放式狀態機**：每次重放最近 450 個交易日重建盤整區與事件，結果可重現；事件以 `ticker+trade_date+event_type+base_id` 去重，事件庫只收比前次快照新的事件。
- **突破基準不含當日**：盤整區只延伸到「仍符合正式築底」的最後一天，突破日當天均線發散也不會讓訊號消失。
- **缺值不補零**：缺行情 → `DATA_PENDING`；缺基本面 → `score=null`、只顯示已知分數／可得滿分，不會升 A。
- **發布前驗證**：用官方收盤確認交易日；與官方收盤差 >2% → 資料待補；有效覆蓋率 <90% → 不替換 `latest.json`，`status.json` 標示延遲，20:30 再試。
- **輸出大小**：`EXCLUDED` 只計數不輸出；圖表只產生名單內個股。

## 本機執行

```bash
pip install -r stock-base/requirements.txt
python -m pytest stock-base/tests -q
python stock-base/scripts/scan.py            # 需能連到 TWSE / TPEx / Yahoo
python stock-base/scripts/scan.py --force    # 同日重算
```

## 待確認

- 資料授權：Yahoo Finance、FinMind 的使用條款；正式商用前改用合法授權的歷史行情供應商（`fetch_market.fetch_history` 換掉即可）。
- 門檻與權重尚未回測（規格第 10 節）。
