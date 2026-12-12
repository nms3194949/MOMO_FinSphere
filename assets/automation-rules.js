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
  { k:'fx', n:'匯率 USDTWD', s:'dj', m:'list', rule:BD(1,2), d:'FX 分頁，回測換算台幣用' } ]],
 ['平台基金同步', [
  { k:'yuanta', n:'元大人壽（Latest）', s:'ins', m:'one', rule:H(26,50), d:'每天約 07:30 同步績效與風險' },
  { k:'chubb', n:'安達人壽（Chubb_Latest）', s:'ins', m:'one', rule:H(26,50), d:'每天約 07:30 同步' },
  { k:'rise', n:'基金起漲通知', s:'up', m:'one', rule:BD(1,2), d:'起漲雷達分頁' } ]],
 ['市場與指標', [
  { k:'lhb', n:'基金龍虎榜', s:'lh', m:'one', rule:BD(1,2), d:'MoneyDJ 龍虎榜五個期間' },
  { k:'daily', n:'季節性 Daily_Lab', s:'sea', m:'one', rule:H(26,50), d:'momo-blog /daily/ 頁的資料來源' },
  { k:'quotes', n:'即時報價紀錄', s:'sea', m:'list', rule:BD(1,2), d:'29 檔指數與類股報價' },
  { k:'cross', n:'跨市場監控', s:'cm', m:'list', rule:BD(1,3), d:'燈號紀錄；週報另寄 Email' },
  { k:'kalshi', n:'Kalshi 金融預測監控', s:'ks', m:'list', rule:H(3,12), d:'每小時抓一次，Telegram 通知' },
  { k:'iv', n:'權證隱波紀錄', s:'wr', m:'list', rule:BD(2,4), d:'IVHistory 每日一欄' },
  { k:'twse', n:'台股監測', s:'tw', m:'ms', rule:BD(1,2), d:'盤中更新，看檔案最後異動時間' } ]],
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
 { id:'trig_01YWP1GWkbqdTDvnaWnyS6Hc', n:'IG 新貼文 → 部落格', sch:'每天 21:47', w:7, model:'Sonnet', cost:'低', gap:24,
   job:'把 IG 同步到待處理區的新貼文轉成 momo-blog 文章上架，補 IG 自動回覆規則與 LINE 圖卡', d:'沒有新貼文時會記「略過」，屬正常' },
 { id:'trig_0176Mkp5RndAtoroZnGfBJPj', n:'方格子文章包', sch:'週三、週六 15:23', w:2, model:'Opus', cost:'高', gap:96,
   job:'挑熱門主題寫 1 篇長文＋封面與內文圖，交給你手動發到方格子', d:'做好文章包交給你手動發' },
 { id:'trig_01H9bUbmTLfiiqBe1pRcQ64a', n:'CRM 網站（客帶客）', sch:'週二、週五 10:43', w:2, model:'Opus', cost:'中', gap:96,
   job:'週二做趨勢雷達研究；每次寫 1 篇新頁面（或修正過期頁面），查證後直接上線', d:'自我審核沒過會放 hold 分支等你確認' },
 { id:'trig_01QjEuUYx3ffL81boi7GuvS6', n:'理財百科', sch:'週一、週四 14:17', w:2, model:'Opus', cost:'低', gap:96,
   job:'從題目清單寫 1 篇理財百科，排程 2 天後 20:30 上架', d:'題目用完會通知你補題目' } ];
const TASK_CHANGES = '12/08 省 token 調整：ShareGo、IG→部落格改用 Sonnet；IG→部落格從每天 2 次改 1 次；ShareGo 等 GAS 最多查 2 次；CRM 趨勢雷達只在週二做。';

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

function interpret(c, it, items) {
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
  const rk = x => x === 'bad' ? 0 : x === 'warn' ? 1 : 2; alerts.sort((a, b) => rk(a.state) - rk(b.state));
  return { cnt, alerts, tasks, groups, logRows };
}

return { SHEET, ID, GROUPS, TASKS, TASK_CHANGES, TZ, p2, tp, parseTs, lastTs, fmt, dayNo, bdays, ago, judge, interpret, riseInfo, taskInfo, evaluate };
})();
