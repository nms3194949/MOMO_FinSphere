# MOMO財商智庫（MOMO_FinSphere）

MOMO雙贏策略旗下的工具與數據網站：配息現金流試算、景氣儀表板、季節性分析、基金與 ETF 數據工具。

- 工具首頁：https://nms3194949.github.io/MOMO_FinSphere/
- 配置筆記（文章）：https://nms3194949.github.io/momo-blog/
- 品牌首頁：https://nms3194949.github.io/
- 官方 LINE：https://lin.ee/sdrEuGA
- Instagram：https://www.instagram.com/momo_82786/

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 工具首頁（配息入帳紀錄、試算入口、工具列表、FAQ） |
| `dividend-calculator.html` | 配息現金流試算（總報酬假設上限 6%，畫面揭露） |
| `tools/` | 各工具頁與工具總覽頁 |
| `assets/momo-site.js` | 共用腳本：GA4、LINE/IG/Threads 點擊事件、統一頁尾與免責聲明（每頁都要載入） |
| `assets/momo-gate.js` | 自用工具密碼頁（放在自用頁 `<head>` 最前面） |
| `me/index.html` | 專用工具首頁（有密碼，可加到手機主畫面） |
| `tools/cycle.html` | 景氣循環儀表板：整合 MCS（短週期）與景氣羅盤（長週期） |
| `tools/stock-base.html` | 低檔均線糾結追蹤（資料 `data/stock-base/`，掃描程式與參數在 `stock-base/`，每日由 `.github/workflows/stock-base-scan.yml` 更新） |

## 自用工具

自用頁在 `<head>` 最前面加上 `<script src="/MOMO_FinSphere/assets/momo-gate.js"></script>`，就會要求輸入密碼、不送 GA、不加公開頁尾，頂部品牌列改連到自用首頁。
登出會清掉自用工具存在裝置上的資料：新的自用頁如果會把讀到的資料存在瀏覽器，要把名稱加進 `momo-gate.js` 的 `PRIVATE` 清單（自己存的組合和設定不用加）。
更換密碼：開 `me/` → 最下方「更換密碼」產生新的 HASH，貼到 `momo-gate.js`。
注意：這是前端密碼，只能擋一般人，repo 公開時原始碼仍看得到。

## 新增工具頁時

1. 在 `</head>` 前加上：
   ```html
   <link rel="icon" href="/favicon.ico" sizes="48x48">
   <link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">
   <link rel="apple-touch-icon" href="/apple-touch-icon.png">
   <link rel="preload" href="/assets/fonts/serif-800-0.v1.woff2" as="font" type="font/woff2" crossorigin>
   <link rel="stylesheet" href="/assets/momo-base.css">
   <link rel="stylesheet" href="/assets/momo-serif.css">
   <script defer src="/MOMO_FinSphere/assets/momo-site.js"></script>
   ```
   字型與手感設定放在 `nms3194949.github.io` 的 `assets/`（三個網站共用），不要再引用 Google Fonts。
   頁面沒有自己的頁首時，把 `momo-site.js` 改放在 `<body>` 開頭、拿掉 `defer`，品牌列才不會晚一步把內容往下推。
   Chart.js 用 `defer`，匯出圖片、Excel 這類大檔等按下按鈕才下載。
2. 在 `index.html`（數據與分析工具區）與 `tools/index.html` 各加一張工具卡片
3. 在 `sitemap.xml` 加網址

## 文字原則

不使用顧問類職稱、不寫保險公司名稱、不點名推薦特定基金；報酬率假設最高 6% 並揭露；避免「保證」「穩賺」「穩定配息」「推薦買進」等字眼。

> 本網站內容僅供教育與資訊分享，不構成任何投資建議或商品推介。基金與投資型保單之投資風險由要保人自行承擔，過去績效不代表未來表現，配息率不代表報酬率，且配息可能由本金支出。投資前請詳閱商品說明書及公開說明書，並依自身財務狀況與風險承受度審慎評估。
