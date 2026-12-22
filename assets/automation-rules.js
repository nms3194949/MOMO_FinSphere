// MOMO 自動化健康檢查：規則與判斷（tools/automation-status.html 與 GAS「自動化監控通知」共用）
// 新增或調整監控項目、排程任務，只改這個檔案，網頁與 Email 會一起更新。
var MOMO_AUTO = (function () {
'use strict';
const SHEET = id => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const ID = { dj:'1hnk0iEVQv9NdXns_PZ0IGdc3WgkbbqoJs0Zw1EvLWl4', ins:'1HbT8NFQc12z9Tx-hlIUyknIle_H-q8HrOsund_DyE9w', lh:'1hgN8Lh_OPlp6p9s494mYcvWChbZOFt-TPCOtoK-UOsY', sea:'1o0CxoDf7QGJV5Dr2YCvUfu1OL6CdGi1Cb4XVWt9IFI4', cm:'1xwXomhVm1sRkPlPt1dKVpMiq6BucwvjP0FldUH-lJx4', vt:'1n4QLO1PMSYCcSNOwdLeMaYpR2TUaucPfVgr-zXZRwRI', sg:'1nkIW6FMzMDP31-Ch8zM56suONL21fwbLZfaO64NqXbw', ks:'12-O21NsZ6m62CMk926GEK5cSPAOL_Y9Tw8SVwrjmF-c', tw:'1h0dc7ZJcpJHXWuvXwaYNBepnSqSN-GD_aVOzvHLMv3A', up:'1FTS5j82ItaQTEv4Zmgsh9J6iHJrW821S0IamM7z3vgQ', hot:'1HyDq5K5ci8z3JgYflv8IEvRaD9q62thsCQh-GNBLEVY', news:'17DkZYUd5LlrFDYQ7pYyCNI6g7NI0pnGs9CNb3MZASMk', wr:'1-sOSE6vlVXoZlGzAmYq9eKLFgbTfFCqa1GinRxhajJM', igr:'1SZfddTKDL6XhYkhEg7jae_afOZwv99mlQD37YK1e3co', crm:'1pbhbXBPITcQce7LB3I4SJkpx-ncPlaHI6qJDWiCcv78', bot:'1uxmA0PK7E-FUCr2IrIj5xp-1c_s1CCu7M7YvKOx6ktc', log:'1Yi1yAGthElX56Vq5jAjkUAdGRjqLZzeJ44ytnuid7S0' };
const BD = (o, w) => ({ t:'bd', ok:o, warn:w }), H = (o, w) => ({ t:'h', ok:o, warn:w }), D = (o, w) => ({ t:'d', ok:o, warn:w });
const GROUPS = [
 ['基金資料庫（moneyDJ爬蟲整合）', [
  { k:'nav', n:'基金淨值 Database', s:'dj', m:'one', rule:BD(1,2), d:'每天 18–19 點抓 MoneyDJ 淨值' },
  { k:'mri', n:'MRI 市場共振指數', s:'dj', m:'one', rule:BD(2,3), d:'MRI_Lab，晚一個交易日屬正常' },
  { k:'qw', n:'全委帳戶淨值', s:'dj', m:'one', rule:BD(2,3), d:'復華／元大全委每日淨值' },
  { k:'fx', n:'匯率 USDTWD', s:'dj', m:'list', rule:BD(1,2), d:'FX 分頁，央行收盤匯率；每天 21:00 更新、08:00 補抓' } ]],
 ['平台基金同步', [
  { k:'yuanta', n:'元大人壽（Latest）', s:'ins', m:'one', rule:H(26,50), d:'每天約 07:30 同步績效與風險' },
  { k:'chubb', n:'安達人壽（Chubb_Latest）', s:'ins', m:'one', rule:H(26,50), d:'每天約 07:30 同步' },
  { k:'rise', n:'基金起漲通知', s:'up', m:'one', rule:BD(1,2), d:'起漲雷達分頁' } ]],
 ['市場與指標', [
  { k:'lhb', n:'基金龍虎榜', s:'lh', m:'one', rule:BD(1,2), d:'MoneyDJ 龍虎榜五個期間' },
  { k:'daily', n:'季節性 Daily_Lab', s:'sea', m:'one', rule:H(26,50), d:'momo-blog /daily/ 頁的資料來源' },
  { k:'mrix', n:'MRI 指數版', s:'sea', m:'one', rule:BD(1,2), d:'MRI_Index_Lab，每天 06:10、08:40（市場季節性分析_MRI 的 mrixDaily）' },
  { k:'quotes', n:'即時報價紀錄', s:'sea', m:'list', rule:BD(1,2), d:'29 檔指數與類股報價' },
  { k:'cross', n:'跨市場監控', s:'cm', m:'list', rule:BD(1,3), d:'燈號紀錄；週報另寄 Email' },
  { k:'kalshi', n:'Kalshi 金融預測監控', s:'ks', m:'list', rule:H(3,12), d:'每小時抓一次，Telegram 通知' },
  { k:'iv', n:'權證隱波紀錄', s:'wr', m:'list', rule:BD(2,4), d:'IVHistory 每日一欄' },
  { k:'twse', n:'台股監測', s:'tw', m:'ms', rule:BD(1,2), d:'盤中更新，看檔案最後異動時間' },
  { k:'stockbase', n:'低檔均線糾結', site:1, m:'one', rule:BD(1,2), d:'網站上的資料交易日；平日 18:30 掃描、20:30 補跑' },
  { k:'snapshot', n:'網站數據快照', site:1, m:'one', rule:H(32,50), d:'經濟指標、配置策略、配息健康度；每天約 06:17' } ]],
 ['內容與社群', [
  { k:'news', n:'財經新聞整理', s:'news', m:'list', rule:H(26,50), d:'每天約 09:30 新聞評分' },
  { k:'hot', n:'熱門話題蒐集', s:'hot', m:'list', rule:D(1,2), d:'每日話題、YouTube 發燒' },
  { k:'viral', n:'新奇資訊紀錄（YouTube 題目）', s:'vt', m:'list', rule:D(3,6), sw:'viralSw', d:'每 3 天產出題目，有開關' },
  { k:'sgAcct', n:'ShareGo 帳號數據', s:'sg', m:'list', rule:D(1,2), d:'GAS 每天 09:00 寫入' },
  { k:'sgPost', n:'ShareGo GAS 發文結果', s:'sg', m:'post', d:'最後一筆發文的狀態' } ]],
 ['備份', [
  { k:'bkDb', n:'每日備份：基金資料庫', m:'search', rule:H(26,50), d:'每天 08:00 複製一份' },
  { k:'bkCrm', n:'每日備份：CRM', m:'search', rule:H(26,50), d:'每天 08:00 複製一份' } ]],
 ['事件觸發（只記錄最後異動，不判斷好壞）', [
  { k:'igr', n:'IG 自動回應', s:'igr', m:'ms', d:'有人留言、私訊時才會動' },
  { k:'crm', n:'LineCRM 系統', s:'crm', m:'ms', d:'LINE 關鍵字、換基金提醒' },
  { k:'bot', n:'基金小幫手資料庫', s:'bot', m:'ms', d:'從保險公司基金同步清單' } ]] ];

// 排程任務清單（2026-12-08 省 token 調整後）。w＝每週次數；cost＝推估 token 消耗等級（高／中／低）
const TASKS = [
 { id:'trig_01Y4a8twUZRuX9w8KpSCxCgN', n:'ShareGo IG 發文', sch:'週二、四、六 19:47', w:3, model:'Sonnet', cost:'中', gap:72,
   job:'做 1 則 sharego.club 輪播貼文，交給 GAS 自動發文＋限動；週二加做成效週報與回留言', d:'任務成功≠貼文已發，請對照 GAS 發文結果；GAS 沒回報會在下次補確認' },
 { id:'trig_01YWP1GWkbqdTDvnaWnyS6Hc', n:'IG 新貼文 → 部落格', sch:'週二、四、六 21:47', w:3, model:'Sonnet', cost:'低', gap:72,
   job:'把 IG 同步到待處理區的新貼文轉成 momo-blog 文章上架，補 IG 自動回覆規則與 LINE 圖卡', d:'沒有新貼文時會記「略過」，屬正常' },
 { id:'trig_0176Mkp5RndAtoroZnGfBJPj', n:'方格子文章包', sch:'週三、週六 15:23', w:2, model:'Opus', cost:'高', gap:96,
   job:'挑熱門主題寫 1 篇長文＋封面與內文圖，交給你手動發到方格子', d:'做好文章包交給你手動發' },
 { id:'trig_01H9bUbmTLfiiqBe1pRcQ64a', n:'CRM 網站（客帶客）', sch:'週二、週五 10:43', w:2, model:'Opus', cost:'中', gap:96,
   job:'週二做趨勢雷達研究；每次寫 1 篇新頁面（或修正過期頁面），查證後直接上線', d:'自我審核沒過會放 hold 分支等你確認' },
 { id:'trig_01QjEuUYx3ffL81boi7GuvS6', n:'理財百科', sch:'週一、週四 14:17', w:2, model:'Opus', cost:'低', gap:96,
   job:'從題目清單寫 1 篇理財百科，排程 2 天後 20:30 上架', d:'題目用完會通知你補題目' } ];
const TASK_CHANGES = '12/08 省 token 調整：ShareGo、IG→部落格改用 Sonnet；IG→部落格從每天 2 次改 1 次（12/22 再改成週二、四、六）；ShareGo 等 GAS 最多查 2 次；CRM 趨勢雷達只在週二做。';


// ── 每週排程表（給「排程地圖」用；時間皆為台北時間）──
// src：gas／gh（GitHub Actions）／claude；d：星期幾（1＝週一…7＝週日）；t：時間；p：放在哪個專案；job：做什麼
// ~ 開頭的時間＝大約（實際依前一步完成時間而定）
const ALL7 = [1, 2, 3, 4, 5, 6, 7];
const SCHEDULE = [
  { n:'即時報價', src:'gas', p:'市場季節性分析_MRI', d:ALL7, t:['05:30'], job:'抓 29 檔指數／類股收盤價，寫入各歷史分頁與 RecentReturns' },
  { n:'Daily_Lab', src:'gas', p:'市場季節性分析_MRI', d:ALL7, t:['05:50', '08:20'], job:'計算每日季節性比較並推送網站 /daily/；資料過期 45 分鐘後自動重試' },
  { n:'龍虎榜爬蟲', src:'gas', p:'基金龍虎榜', d:ALL7, t:['06:00'], job:'抓 MoneyDJ 龍虎榜，接著跑全市場類別表現（lbpRunAll）' },
  { n:'MRI 指數版', src:'gas', p:'市場季節性分析_MRI', d:ALL7, t:['06:10', '08:40'], job:'mrixDaily：抓 6 類資產近 90 天價格接上已存歷史，計算指數版 MRI 與兩版比較；08:40 為補救重跑' },
  { n:'網站數據快照', src:'gh', p:'MOMO_FinSphere（snapshot.yml）', d:ALL7, t:['~06:17'], job:'由 MOMO_StatusAPI 準時觸發。FRED 經濟指標、配置策略、配息健康度、龍虎榜資料寫回網站' },
  { n:'平台基金同步', src:'gas', p:'元大安達基金同步', d:ALL7, t:['~07:30'], job:'元大（鉅亨）、安達（MoneyDJ）基金績效與風險寫入 Latest' },
  { n:'跨市場監控', src:'gas', p:'基金龍虎榜（跨市場監控）', d:ALL7, t:['~07:30'], job:'匯率、資金流、股市、趨勢燈號；有變化才寄信' },
  { n:'匯率 USDTWD', src:'gas', p:'moneyDJ爬蟲整合（匯率.gs）', d:ALL7, t:['~08:00', '~21:00'], job:'抓央行收盤匯率寫入 FX；早上那次補前一晚還沒公布的' },
  { n:'每日備份', src:'gas', p:'備份', d:ALL7, t:['08:00'], job:'複製基金資料庫與 LineCRM 各一份' },
  { n:'Heartbeat', src:'claude', p:'Claude 排程', d:ALL7, t:['08:08', '14:08', '20:08'], job:'每 6 小時看信箱與行事曆，有需要處理的才通知' },
  { n:'Morning brief', src:'claude', p:'Claude 排程', d:ALL7, t:['08:38'], job:'早上簡報：今天行程、重要信件' },
  { n:'跨市場週報', src:'gas', p:'基金龍虎榜（跨市場監控）', d:[6], t:['~09:00'], job:'每週六固定寄一封週報' },
  { n:'ShareGo 帳號數據', src:'gas', p:'ShareGO', d:ALL7, t:['09:00'], job:'寫入 IG 帳號與貼文成效' },
  { n:'理財動物摘要', src:'gas', p:'現金流人生地圖_作答', d:ALL7, t:['09:00'], job:'寄昨日作答摘要（有新作答才寄）' },
  { n:'MRI 圖卡', src:'gh', p:'MOMO_FinSphere（mri.yml）', d:ALL7, t:['~23:15'], job:'由 MOMO_StatusAPI 準時觸發，更新 MRI 頁與圖卡；GitHub 自己的排程留作備援，常晚好幾小時' },
  { n:'保單抗損檢查', src:'gas', p:'moneyDJ爬蟲整合（保單風控通知）', d:ALL7, t:['09:10'], job:'抗損低於 15% 寄信；再跌一級或恢復也通知' },
  { n:'保單本金週報', src:'gas', p:'moneyDJ爬蟲整合（保單風控通知）', d:[1], t:['09:20'], job:'每張保單近一週／一個月變動、水位、抗損' },
  { n:'自動化日報', src:'gas', p:'MOMO_StatusAPI（自動化監控通知）', d:ALL7, t:['09:30'], job:'全部正常也寄，列出異常與各資料最後更新' },
  { n:'財經新聞整理', src:'gas', p:'財經新聞整理', d:ALL7, t:['~09:30'], job:'新聞評分整理' },
  { n:'MRI 限動', src:'gas', p:'IG限動_MRI', d:[1, 2, 3, 4, 5, 6], t:['~10:00'], job:'每日市場共振卡發 IG 限動' },
  { n:'MRI 週回顧', src:'gas', p:'IG限動_MRI', d:[7], t:['~10:00'], job:'週日發一週 MRI 回顧限動' },
  { n:'CRM 網站', src:'claude', p:'Claude 排程', d:[2, 5], t:['10:43'], job:'週二做趨勢雷達；每次寫 1 篇客帶客新頁面並上線' },
  { n:'理財百科', src:'claude', p:'Claude 排程', d:[1, 4], t:['14:17'], job:'寫 1 篇理財百科，排程 2 天後 20:30 上架' },
  { n:'方格子文章包', src:'claude', p:'Claude 排程', d:[3, 6], t:['15:23'], job:'寫 1 篇長文＋封面與內文圖，交給你手動發' },
  { n:'基金淨值爬蟲', src:'gas', p:'moneyDJ爬蟲整合（基金戰情室）', d:ALL7, t:['~18:00'], job:'抓 MoneyDJ 淨值寫入 Database（約 18–19 點）' },
  { n:'低檔均線糾結', src:'gh', p:'MOMO_FinSphere（stock-base-scan.yml）', d:[1, 2, 3, 4, 5], t:['~18:30', '~20:30'], job:'由 MOMO_StatusAPI 準時觸發，收盤後掃描上市櫃底部型態；20:30 是補跑' },
  { n:'ShareGo IG 發文', src:'claude', p:'Claude 排程', d:[2, 4, 6], t:['19:47'], job:'做 1 則輪播交給 GAS 發文＋限動；週二加做週報' },
  { n:'IG → 部落格', src:'claude', p:'Claude 排程', d:[2, 4, 6], t:['21:47'], job:'IG 新貼文轉成部落格文章上架；沒新貼文就略過' },
  { n:'起漲雷達', src:'gas', p:'基金龍虎榜（起漲雷達）', d:[1, 2, 3, 4, 5], t:['~21:50'], job:'淨值更新後計算燈號，寫入起漲雷達分頁並寄信' },
  { n:'MRI 計算', src:'gas', p:'moneyDJ爬蟲整合（MRI_Lab）', d:ALL7, t:['22:00'], job:'用基金淨值算 MRI（基金版），寫入 MRI_Lab' }
];
// 整天每隔一段時間就跑（不放進行事曆，避免洗版）
const RECURRING = [
  { n:'ShareGo 發文佇列', src:'gas', p:'ShareGO', every:'每 10 分鐘', job:'檢查佇列，到時間就發貼文與限動' },
  { n:'部落格重新建置', src:'gh', p:'momo-blog（main.yml）', every:'每 30 分鐘（:07、:37）', job:'重建網站，讓排程文章準時上架' },
  { n:'Kalshi 監控', src:'gas', p:'Kalshi資金合約', every:'每小時', job:'抓預測市場指標，Telegram 通知' },
  { n:'自動化異常檢查', src:'gas', p:'MOMO_StatusAPI（自動化監控通知）', every:'每 2 小時（07–23 點）', job:'出現新異常立刻寄信' }
];
const MONTHLY = [
  { n:'季節性重算', src:'gas', p:'市場季節性分析_MRI', when:'每月 2 日 06:00', job:'1 月時自動把年份推進一年並重算' },
  { n:'每月保單持倉檢查', src:'claude', p:'Claude 排程', when:'每月 3 日 08:51', job:'全部保單檢查＋調整建議，寄 Email' }
];
// 時間還沒確認的（確認後移到 SCHEDULE）
const UNKNOWN = [
  { n:'權證隱波', src:'gas', p:'股票監測', job:'IVHistory 每日一欄' },
  { n:'台股監測', src:'gas', p:'台股監測（StockMonitor.gs）', job:'盤中更新' },
  { n:'熱門話題蒐集', src:'gas', p:'熱門話題蒐集', job:'每日話題、YouTube 發燒' },
  { n:'新奇資訊題目', src:'gas', p:'新奇資訊紀錄', job:'每 3 天產出 YouTube 題目' },
  { n:'全委淨值', src:'gas', p:'moneyDJ爬蟲整合', job:'復華／元大全委每日淨值' }
];

// ── 金鑰與 Token 清單（哪個專案用哪一把；失效時去哪裡換）──
// kind：ig／gh／other。exp：到期日 'YYYY-MM-DD'（填了就會倒數，14 天內到期會列進「需要處理」並寄信）；'' ＝還沒登記
// check：'待確認' 的欄位代表 Claude 沒有親眼看過該專案的設定，請對照後告訴 Claude 修正
const IG_RENEW = 'Meta 開發者後台 → 你的 App → Instagram → API 設定（使用 Instagram 商家登入）→「產生存取權杖」→ 用該 IG 帳號登入 → 複製 IGAA 開頭的權杖 → 貼到下面的屬性 → 執行該專案的測試函式';
const GH_RENEW = 'GitHub → Settings → Developer settings → Fine-grained tokens → 點這把 token →「Regenerate token」（權限不變）→ 複製 → 貼到下面的位置';
const KEYS = [
 { id:'ig-main', kind:'ig', n:'IG 權杖（momo_82786）', acct:'momo_82786',
   where:'GAS「IG自動回應」→ 專案設定 → 指令碼屬性', prop:'IG_TOKEN（IG_AutoPublish 也接受 IG_PUBLISH_TOKEN）',
   uses:['Webhook_IG：留言／私訊／限動回覆自動回應、關鍵字圖卡', 'Auto_BlogSync：IG 新貼文同步到部落格待處理區', 'IG_AutoPublish：輪播排程自動發文（每 15 分鐘）'],
   mon:['IG 自動回應', 'IG 新貼文 → 部落格'], fail:'留言不會自動回、新貼文沒進部落格、排程貼文沒發出',
   life:'60 天；Webhook_IG 的 refreshToken 可自動續期（要有每月觸發器）', renew:IG_RENEW, exp:'', check:'refreshToken 的每月觸發器有沒有設：待確認' },
 { id:'ig-story', kind:'ig', n:'IG 權杖（momo_82786・限動）', acct:'momo_82786',
   where:'GAS「MOMO每日限動」（排程地圖上的 IG限動_MRI）→ 指令碼屬性', prop:'IG 權杖（屬性名稱待確認）',
   uses:['StoryDaily：每日 MRI 限動、週六／週日回顧'],
   mon:['MRI 每日限動（排程任務紀錄）'], fail:'早上 10 點的限動沒發，監控表記「失敗」',
   life:'60 天；每週日自動換新一次，換新失敗會寄信給你', renew:IG_RENEW, exp:'', check:'屬性名稱待確認' },
 { id:'ig-sharego', kind:'ig', n:'IG 權杖（sharego.club）', acct:'sharego.club',
   where:'GAS「ShareGo_IG_發文」→ 指令碼屬性', prop:'IG_TOKEN_SHAREGO',
   uses:['發文佇列：每 10 分鐘檢查，到時間發貼文與限動', 'ShareGo 帳號數據：每天 09:00 寫入成效', 'Claude 排程「ShareGo IG 發文」做好的貼文靠它發出'],
   mon:['ShareGo GAS 發文結果', 'ShareGo 帳號數據'], fail:'ShareGo 貼文卡在佇列沒發、帳號數據停更',
   life:'60 天；是否有自動續期：待確認', renew:IG_RENEW.replace('該 IG 帳號', 'sharego.club'), exp:'', check:'自動續期：待確認' },
 { id:'gh-igr', kind:'gh', n:'GitHub token（IG自動回應用）', acct:'repo：momo-blog',
   where:'GAS「IG自動回應」→ 指令碼屬性', prop:'GH_TOKEN',
   uses:['Auto_BlogSync：把 IG 新貼文推到 momo-blog 的 content-plan/ig-inbox', 'IG_AutoPublish：讀 content-plan/ig-outbox 排程貼文、回寫發文狀態', 'dispatchDeploy：每天 21:00 觸發部落格部署（有設定的話）'],
   mon:['IG 新貼文 → 部落格'], fail:'新貼文沒進待處理區、排程貼文讀不到、執行紀錄出現 GitHub 401／403',
   life:'Fine-grained token，到期日是你建立時設定的', perm:'momo-blog：Contents 讀寫、Actions 讀寫', renew:GH_RENEW, exp:'' },
 { id:'gh-daily', kind:'gh', n:'GitHub token（Daily_Lab 用）', acct:'repo：momo-blog',
   where:'GAS「市場季節性分析_MRI」→ 指令碼屬性', prop:'GITHUB_TOKEN',
   uses:['Daily_Lab：每天 05:50／08:20 把季節性比較推到部落格 /daily/ 頁'],
   mon:['季節性 Daily_Lab'], fail:'/daily/ 頁不更新；Daily_Lab 分頁 A3 顯示 401 Bad credentials',
   life:'Fine-grained token，到期日是你建立時設定的', perm:'momo-blog：Contents 讀寫', renew:GH_RENEW, exp:'' },
 { id:'gh-story', kind:'gh', n:'GitHub token（限動影片用）', acct:'repo：momo-story-video',
   where:'GAS「MOMO每日限動」→ 指令碼屬性', prop:'GH_TOKEN',
   uses:['約 09:15 叫 GitHub Actions 錄 MRI 限動動畫'],
   mon:['MRI 每日限動（摘要會標「靜態」）'], fail:'不會漏發，但會自動改發靜態圖，監控摘要寫明原因',
   life:'Fine-grained token，到期日是你建立時設定的', perm:'momo-story-video：Contents 讀寫', renew:GH_RENEW, exp:'' },
 { id:'gh-stock', kind:'gh', n:'GitHub token（低檔均線糾結圖表）', acct:'repo：stock-base-data',
   where:'GitHub → MOMO_FinSphere → Settings → Secrets and variables → Actions', prop:'STOCK_DATA_TOKEN',
   uses:['stock-base-scan.yml：平日 18:30／20:30 把個股 K 線圖推到 stock-base-data'],
   mon:['低檔均線糾結（GitHub Actions）'], fail:'掃描照跑，但個股圖表不更新（Actions 紀錄寫「未設定 STOCK_DATA_TOKEN」或 push 失敗）',
   life:'Fine-grained token，到期日是你建立時設定的', perm:'stock-base-data：Contents 讀寫', renew:GH_RENEW.replace('貼到下面的位置', '在 Secrets 按 STOCK_DATA_TOKEN 的鉛筆更新'), exp:'' },
 { id:'gh-dispatch', kind:'gh', n:'GitHub token（準時觸發用）', acct:'repo：MOMO_FinSphere',
   where:'GAS「MOMO_StatusAPI」→ 指令碼屬性', prop:'GH_DISPATCH_TOKEN',
   uses:['準時觸發低檔均線糾結、網站數據快照、MRI 圖卡'],
   mon:['低檔均線糾結', '網站數據快照'], fail:'收到 Apps Script 執行失敗信；網站資料改由 GitHub 自己的排程更新，會晚好幾小時',
   life:'Fine-grained token，到期日是你建立時設定的', perm:'MOMO_FinSphere：Actions 讀寫', renew:GH_RENEW, exp:'' },
 { id:'gh-claude', kind:'gh', n:'Claude 的 GitHub 連線（不是 token）', acct:'所有網站 repo',
   where:'GitHub → Settings → Applications → Claude（GitHub App）', prop:'—',
   uses:['Claude 直接推送 MOMO_FinSphere、momo-blog、nms3194949.github.io、CRM_MOMO、momo-story-video', 'Claude 排程：IG → 部落格、理財百科、CRM 網站'],
   mon:['IG 新貼文 → 部落格', '理財百科', 'CRM 網站（客帶客）'], fail:'Claude 排程任務記「失敗」並寫推送被拒',
   life:'不會過期；新建的 repo 要加進授權清單', renew:'GitHub → Settings → Applications → Claude → Configure → Repository access 勾選新 repo；或在 Claude 設定重新連 GitHub', exp:'' },
 { id:'o-fred', kind:'other', n:'FRED API key', acct:'MOMO_FinSphere',
   where:'GitHub → MOMO_FinSphere → Secrets', prop:'FRED_API_KEY', uses:['snapshot.yml／check-indicators.yml：經濟指標頁'], mon:['網站數據快照'], fail:'經濟指標停更', life:'不會過期', renew:'fred.stlouisfed.org → My Account → API Keys', exp:'' },
 { id:'o-finmind', kind:'other', n:'FinMind token', acct:'MOMO_FinSphere',
   where:'GitHub → MOMO_FinSphere → Secrets', prop:'FINMIND_TOKEN', uses:['stock-base-scan.yml：台股基本面（EPS、營收）'], mon:['低檔均線糾結'], check:'2026-12-22 查到目前沒有設定；沒設也能跑，但每天可查的次數較少', fail:'基本面更新變慢（掃描照跑）', life:'依 FinMind 帳號方案', renew:'finmindtrade.com 會員中心重新取得', exp:'' },
 { id:'o-line', kind:'other', n:'LINE Messaging API token', acct:'MOMO_FinSphere',
   where:'GitHub → MOMO_FinSphere → Secrets', prop:'LINE_CHANNEL_ACCESS_TOKEN、LINE_TO', uses:['stock-base-scan.yml：重大事件 LINE 通知'], check:'2026-12-22 查到目前沒有設定，所以 LINE 通知沒有送出', mon:['低檔均線糾結'], fail:'收不到 LINE 通知（掃描照跑）', life:'長效 token 不會過期，除非重新發行', renew:'LINE Developers → 該 Channel → Messaging API → Channel access token', exp:'' },
 { id:'o-render', kind:'other', n:'RENDER_KEY（限動產圖 Worker 密碼）', acct:'Cloudflare Worker momo-story',
   where:'GitHub → momo-story-video、CRM_MOMO → Secrets；Worker 端同一把', prop:'RENDER_KEY', uses:['限動動畫上傳到 story.momowinwin.com', 'CRM_MOMO 的產圖流程'], mon:['MRI 每日限動'], fail:'影片傳不上去，自動改發靜態圖', life:'自訂密碼，不會過期', renew:'要換的話 Worker 與兩個 repo 的 Secret 要一起改（交給 Claude 改 Worker）', exp:'' }
];
// 到期提醒：14 天內 → 留意；已過期 → 異常
function keyAlerts() {
  const today = dayNo(Date.now()), out = [];
  KEYS.forEach(k => {
    if (!k.exp) return;
    const m = k.exp.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return;
    const left = Math.floor(Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5) - today;
    if (left <= 14) out.push({ state: left < 0 ? 'bad' : 'warn', key: 'key_' + k.id, name: k.n,
      text: (left < 0 ? `已在 ${k.exp} 過期` : left === 0 ? '今天到期' : `${left} 天後到期（${k.exp}）`) + `；用到它的：${k.uses.length} 項，到「金鑰與 Token」看換新步驟` });
  });
  return out;
}

const TZ = 8 * 3600e3, p2 = n => String(n).padStart(2, '0'), tp = ms => new Date(ms + TZ);
function parseTs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return { ms: v, time: true };
  v = String(v).trim();
  if (/^\d{13}$/.test(v)) return { ms: +v, time: true };
  const m = v.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return { ms: Date.UTC(+m[1], m[2] - 1, +m[3], (m[4] ? +m[4] : 0) - 8, m[5] ? +m[5] : 0), time: !!m[4] };
  return null;
}
const lastTs = list => { let b = null; (list || []).forEach(x => { const t = parseTs(x); if (t && (!b || t.ms >= b.ms)) b = t; }); return b; };
function fmt(ts) { const d = tp(ts.ms); return `${d.getUTCMonth() + 1}/${p2(d.getUTCDate())}` + (ts.time ? ` ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : ''); }
function dayNo(ms) { const d = tp(ms); return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5); }
function bdays(ms) { let n = 0; const b = dayNo(Date.now()); for (let x = dayNo(ms) + 1; x <= b; x++) { const w = new Date(x * 864e5).getUTCDay(); if (w && w < 6) n++; } return n; }
function ago(ts) {
  if (!ts.time) { const d = dayNo(Date.now()) - dayNo(ts.ms); return d <= 0 ? '今天' : d === 1 ? '昨天' : `${d} 天前`; }
  const h = (Date.now() - ts.ms) / 36e5;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} 分鐘前`;
  return h < 48 ? `${Math.round(h)} 小時前` : `${Math.round(h / 24)} 天前`;
}
function judge(ts, r) {
  const v = r.t === 'h' ? (Date.now() - ts.ms) / 36e5 : r.t === 'd' ? dayNo(Date.now()) - dayNo(ts.ms) : bdays(ts.ms);
  return v <= r.ok ? 'ok' : v <= r.warn ? 'warn' : 'bad';
}

// 直接讀網站檔案的監控項目（網頁與 GAS「自動化監控通知」共用）：抓 SITE[].path 的 JSON，用 siteValue 取出日期放進 items
const SITE = [
  { k:'stockbase', path:'/MOMO_FinSphere/data/stock-base/status.json' },
  { k:'snapshot', path:'/MOMO_FinSphere/data/portfolio.json' }
];
function siteValue(k, j) {
  const v = k === 'stockbase' ? j.trade_date : Date.parse(j.generated);
  if (!v) throw new Error('檔案裡沒有日期');
  return v;
}
function interpret(c, it, items) {
  if (!it && c.site) return { state:'off', msg:'這次沒有讀到（自動化監控通知要更新成新版才會檢查）' };
  if (!it) return { state:'bad', err:'API 沒有回傳這一項（MOMO_StatusAPI 可能是舊版）' };
  if (it.err) return { state:'bad', err:it.err };
  const v = it.v; let ts = null, msg = '';
  // 基金起漲通知：API 回傳各日期的基金檔數時，分開顯示國內（當天就有淨值）與境外（晚 1–2 天）
  if (c.k === 'rise' && v && typeof v === 'object' && v.counts) return riseInfo(c, v);
  if (c.m === 'one') ts = parseTs(v);
  else if (c.m === 'list') ts = lastTs(v);
  else if (c.m === 'ms') ts = parseTs(v);
  else if (c.m === 'search') { ts = v ? parseTs(v.t) : null; msg = v ? v.title : ''; }
  else if (c.m === 'post') {
    let row = null, best = -1;
    (v || []).forEach(r => { const t = parseTs(r[5]); const m = t ? t.ms : 0; if (m >= best) { best = m; row = r; } });
    if (!row) return { state:'warn', msg:'還沒有發文紀錄' };
    const st = String(row[7] || '').trim();
    const map = { published:['ok','已發出'], 'dry-run':['bad','DRY_RUN 測試模式，貼文沒有發出。到 GAS 指令碼屬性把 DRY_RUN 改成 false'], failed:['bad','發文失敗'], expired:['bad','超過時間沒發出（expired）'] };
    const [s, txt] = map[st] || ['warn', `狀態：${st || '空白'}`];
    return { state:s, ts:parseTs(row[6] || row[5]), msg:`${row[0]}｜${txt}` };
  }
  if (c.sw) { const sw = items[c.sw]; if (sw && String(sw.v).toUpperCase() === 'FALSE') return { state:'off', ts, msg:'開關「自動產出主題」目前為 FALSE（暫停中）' }; }
  if (!ts) return { state:'bad', msg:'找不到更新日期' };
  return { state: c.rule ? judge(ts, c.rule) : 'off', ts, msg };
}

function riseInfo(c, v) {
  const ds = Object.entries(v.counts).map(([d, n]) => ({ ts: parseTs(d), d, n: +n })).filter(x => x.ts).sort((a, b) => b.ts.ms - a.ts.ms);
  if (!ds.length) return { state:'bad', msg:'起漲雷達沒有日期' };
  const total = ds.reduce((s, x) => s + x.n, 0), main = ds.slice().sort((a, b) => b.n - a.n)[0], top = ds[0];
  const lagMain = bdays(main.ts.ms), lagTop = bdays(top.ts.ms);
  // 以「最新日期」判斷有沒有在跑；以「多數基金的日期」判斷境外淨值有沒有卡住
  let state = judge(top.ts, c.rule);
  if (state === 'ok' && lagMain > 3) state = 'warn';
  const parts = ds.slice(0, 3).map(x => `${fmt(x.ts)}：${x.n} 檔`);
  let msg;
  if (ds.length === 1) msg = `全部 ${total} 檔都已更新到 ${fmt(top.ts)}`;
  else if (top.d !== main.d) msg = `部分更新：國內基金已到 ${fmt(top.ts)}（${top.n} 檔），境外基金停在 ${fmt(main.ts)}（${main.n} 檔）——MoneyDJ 境外淨值通常晚 1–2 天公布，${lagMain > 3 ? '但已超過 3 個交易日，請檢查基金戰情室的境外淨值爬蟲' : '屬正常，補齊後會自動跟上'}`;
  else msg = parts.join('｜') + (ds.length > 1 ? '（少數基金淨值較舊）' : '');
  return { state, ts: top.ts, msg };
}

function taskInfo(t, rows) {
  const mine = (rows || []).filter(r => r[1] === t.id || r[2] === t.n);
  let row = null, best = -1;
  mine.forEach(r => { const x = parseTs(r[0]); if (x && x.ms >= best) { best = x.ms; row = r; } });
  if (!row) return { state:'off', msg:'還沒有執行紀錄' };
  const ts = parseTs(row[0]), res = String(row[3] || '').trim();
  let state = /失敗|錯誤|卡住|hold|暫停/.test(res) ? 'bad' : 'ok';
  if (state === 'ok' && (Date.now() - ts.ms) / 36e5 > t.gap + 3) state = 'warn';
  return { state, ts, res: res || '完成', msg: row[4] || '' };
}


// 把 API 回傳整理成：每一項的狀態＋需要處理的清單（網頁與 Email 共用）
function evaluate(DATA) {
  const items = DATA ? DATA.items : {};
  const cnt = { ok:0, warn:0, bad:0, off:0 }, alerts = [], tasks = [], groups = [];
  const logRows = items.tasks && items.tasks.v;
  TASKS.forEach(t => {
    const r = taskInfo(t, logRows);
    cnt[r.state]++; tasks.push({ t, r });
    if (r.state === 'bad' || r.state === 'warn') alerts.push({ state:r.state, key:t.id, name:t.n, text: r.state === 'warn' ? '超過排定時間沒有執行紀錄' : `${r.res}：${r.msg}` });
  });
  GROUPS.forEach(([g, cs]) => {
    const rows = cs.map(c => {
      const r = interpret(c, items[c.k], items);
      if (r.state === 'ok' && /^部分更新/.test(r.msg || '')) alerts.push({ state:'info', key:c.k, name:c.n, text:r.msg });
      cnt[r.state]++;
      if (r.state === 'bad' || r.state === 'warn') alerts.push({ state:r.state, key:c.k, name:c.n,
        text: r.err ? `讀取失敗：${r.err}` : c.m === 'post' ? r.msg : r.ts ? `最後更新 ${fmt(r.ts)}（${ago(r.ts)}）` : (r.msg || '找不到更新日期') });
      return { c, r };
    });
    groups.push([g, rows]);
  });
  keyAlerts().forEach(a => alerts.push(a));
  const rk = x => x === 'bad' ? 0 : x === 'warn' ? 1 : 2; alerts.sort((a, b) => rk(a.state) - rk(b.state));
  return { cnt, alerts, tasks, groups, logRows };
}

// 狀態 API 網址（健康檢查頁與 MOMO專用工具首頁共用）
const API_URL = 'https://script.google.com/macros/s/AKfycbyxDKODv9Znxr6eOJPYrfLC3PjYI-3jcFEIEJ_9wMAlqr67FPr2LYxATTbyW6AywFU/exec';
return { API_URL, SITE, siteValue, KEYS, keyAlerts, SCHEDULE, RECURRING, MONTHLY, UNKNOWN, SHEET, ID, GROUPS, TASKS, TASK_CHANGES, TZ, p2, tp, parseTs, lastTs, fmt, dayNo, bdays, ago, judge, interpret, riseInfo, taskInfo, evaluate };
})();
