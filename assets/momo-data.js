/*!
 * MOMO財商智庫｜自用工具資料連線 assets/momo-data.js
 * 自用工具改向 GAS「MOMO_PrivateDataAPI」讀資料（要密碼），試算表本身不再公開。
 * API 網址留空時，工具會照舊直接讀試算表（過渡期用）。
 *
 * 用法：
 *   MOMO_DATA.enabled()                              → 是否已設定 API
 *   MOMO_DATA.call('sheet', { file, sheet|gid, ... }) → { cols, rows }
 *   MOMO_DATA.toGviz(j)                              → 轉成 GViz 回傳格式（舊程式可直接沿用）
 *   MOMO_DATA.navMonitor(n)                          → 淨值庫最近 n 天（基金戰情室用），來源跟著下面的切換走；365 天以內只下載近一年那份
 *   MOMO_DATA.cloud('warrant')                       → 權證工具箱的雲端副本（{ csv, map, prices, ivhist, meta:{at} }），讀不到會丟錯誤
 *   淨值庫（file:'db'）有兩個來源，左下角會顯示目前讀哪一個，點開可以切換：
 *     ☁️ 雲端副本：Cloudflare（momo-nav），每次更新淨值後自動匯出，載入快（預設）
 *     📄 試算表：直接讀 Google 試算表，最即時但較慢；雲端副本讀不到時也會自動改用這個
 *   MOMO_DATA.logout()                               → 這台裝置登出
 */
(function () {
  'use strict';

  // ▼ 部署 MOMO_PrivateDataAPI 後把網頁應用程式網址貼在這裡
  var API = 'https://script.google.com/macros/s/AKfycby_KUuE_Jrr3gGGXy8poK1r1uqX2c6R8p4EIDB7c7n0edvcpDEXICkuHzxtzM_zxF86/exec';
  // ▲

  var TK = 'momo_data_token';
  var pending = null;   // 同時有多個請求時只跳一次登入框

  // 登出或登入失效：清掉自用工具存在這台裝置的資料（清單在 momo-gate.js）
  function forget() { window.momoClearDevice ? momoClearDevice() : keepClear(); }
  function getTk() { try { return localStorage.getItem(TK) || ''; } catch (e) { return ''; } }
  function setTk(t) { if (!t) forget(); try { t ? localStorage.setItem(TK, t) : localStorage.removeItem(TK); } catch (e) {} }

  function post(body, url) {
    return fetch(url || API, { method: 'POST', body: JSON.stringify(body) }).then(function (r) {
      if (!r.ok) throw new Error('API 連線失敗（HTTP ' + r.status + '）');
      return r.json();
    });
  }

  function login() {
    if (pending) return pending;
    pending = new Promise(function (resolve, reject) {
      var box = document.createElement('div');
      box.id = 'momo-data-login';
      box.innerHTML =
        '<style>#momo-data-login{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(12,21,42,.55);font:16px/1.6 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}' +
        '#momo-data-login form{width:100%;max-width:340px;background:#fffdf8;color:#0c152a;border:1px solid #e4dccb;border-radius:16px;padding:24px 20px;text-align:center}' +
        '#momo-data-login h2{font-size:18px;margin:0 0 4px}#momo-data-login p{margin:0 0 14px;color:#7a8296;font-size:13px}' +
        '#momo-data-login input{width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid #e4dccb;border-radius:10px;font-size:16px}' +
        '#momo-data-login button{width:100%;margin-top:10px;padding:11px;border:0;border-radius:999px;background:#0c152a;color:#fffdf8;font-size:16px;font-weight:700;cursor:pointer}' +
        '#momo-data-login .e{color:#b4562b;font-size:13px;min-height:20px;margin-top:8px}</style>' +
        '<form autocomplete="on"><h2>資料連線登入</h2><p>輸入資料 API 密碼，這台裝置會記住一年</p>' +
        '<input type="password" name="password" autocomplete="current-password" placeholder="密碼" required>' +
        '<button type="submit">連線</button><div class="e" aria-live="polite"></div></form>';
      document.body.appendChild(box);
      var form = box.querySelector('form'), inp = box.querySelector('input'), err = box.querySelector('.e'), btn = box.querySelector('button');
      inp.focus();
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        btn.disabled = true; err.textContent = '';
        post({ op: 'login', password: inp.value, device: (window.momoDeviceInfo ? momoDeviceInfo() : { ua: navigator.userAgent }) }).then(function (j) {
          btn.disabled = false;
          if (!j.ok) { err.textContent = j.error || '登入失敗'; return; }
          setTk(j.token); box.remove(); pending = null; resolve(j.token);
        }).catch(function (e) { btn.disabled = false; err.textContent = e.message; });
      });
    });
    return pending;
  }

  // app：併入同一個後台的其他工具（policy、loan、funds…），沒填＝原本的資料 API
  function call(op, params, app) {
    // 淨值庫整張分頁走雲端副本；有指定範圍的照舊讀試算表
    if (op === 'sheet' && !app && params && params.file === 'db' && params.gid != null && !params.range && !params.lastN && params.headers !== 0) {
      return navSheet(params, function () { return callApi(op, params, app); });
    }
    return callApi(op, params, app);
  }
  function callApi(op, params, app) {
    var url = /^https:/.test(app || '') ? app : API + (app ? '?app=' + app : '');   // 也可以給其他後台的完整網址
    var body = Object.assign({}, params || {}, { op: op });
    var t = getTk();
    var start = t ? Promise.resolve(t) : login();
    return start.then(function (tk) {
      body.token = tk;
      return post(body, url);
    }).then(function (j) {
      if (j.auth === false) {            // token 過期或被重設 → 重新登入一次
        setTk('');
        return login().then(function (tk) { body.token = tk; return post(body, url); });
      }
      return j;
    }).then(function (j) {
      if (!j.ok) throw new Error(j.error || '讀取失敗');
      return j;
    });
  }

  // ── 淨值庫：雲端副本／試算表 ─────────────────────────────
  var NAV_URL = 'https://momo-nav.nms3194949.workers.dev/nav';
  var CRAWLER = 'https://script.google.com/macros/s/AKfycbwUk4wagt8SSchnpz8oqj1XkgfGM2--9M41WBlZGUpsT29dtdv1wV55nowk37ClEmlxyw/exec';
  var SRC_KEY = 'momo_nav_src', DB_GID = '877412256', CFG_GID = '1114691785';
  // 雲端副本裡有的分頁；其他分頁（例如 AB組合，常手動改）一律直接讀試算表
  var CLOUD_TABS = { '877412256': 1, '1114691785': 1, '1303209094': 1, '578001153': 1, '76247830': 1, '428365034': 1, '1303209095': 1 };
  var stale = null, state = { src: '', at: 0, funds: 0, date: '', msg: '' };

  function navSrc() { try { return localStorage.getItem(SRC_KEY) === 'sheet' ? 'sheet' : 'cloud'; } catch (e) { return 'cloud'; } }

  // 雲端副本在這台裝置留 10 分鐘：連續開好幾個工具時不用每頁重新下載整份淨值。
  // 登出、切換來源、更新雲端副本時一起清掉；背景比對（checkStale）照常執行，有更新的淨值一樣會提醒。
  var KEEP = 'momo_nav_cache', KEEP_MS = 10 * 6e4, CLOUD_WAIT = 20000;
  // 兩份淨值：nav＝全部歷史、nav365＝最近 365 天；k 是這台裝置暫存用的名稱
  var SNAPS = { nav: { k: ['j'], first: true, p: null }, nav365: { k: ['r', 'j'], first: true, p: null } };
  function keepDb(cb) {
    try {
      var q = indexedDB.open(KEEP, 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('s'); };
      q.onsuccess = function () { cb(q.result); }; q.onerror = q.onblocked = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function keepGet(k) {
    return new Promise(function (ok) {
      setTimeout(function () { ok(null); }, 1500);   // 讀本機暫存最多等 1.5 秒，讀不到就照常下載
      keepDb(function (db) {
        if (!db) return ok(null);
        try {
          var g = db.transaction('s').objectStore('s').get(k);
          g.onsuccess = function () { var v = g.result; db.close(); ok(v && Date.now() - v.t < KEEP_MS && v.t <= Date.now() ? v.j : null); };
          g.onerror = function () { db.close(); ok(null); };
        } catch (e) { db.close(); ok(null); }
      });
    });
  }
  function keepPut(k, j) {
    keepDb(function (db) {
      if (!db) return;
      try { var tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put({ t: Date.now(), j: j }, k); tx.oncomplete = tx.onabort = function () { db.close(); }; } catch (e) { db.close(); }
    });
  }
  function keepClear() { try { indexedDB.deleteDatabase(KEEP); } catch (e) {} }

  /** 讀 Cloudflare 上的某一份副本；登入失效會跳登入框，超過 20 秒當作讀不到 */
  function cloudGet(f) {
    var get = function (tk) {
      return Promise.race([post({ token: tk, f: f }, NAV_URL), new Promise(function (ok, no) { setTimeout(function () { no(new Error('等太久沒有回應')); }, CLOUD_WAIT); })]);
    };
    var t = getTk();
    return (t ? Promise.resolve(t) : login()).then(get).then(function (j) {
      if (j.auth === false) { setTk(''); return login().then(get); }
      return j;
    }).then(function (j) {
      if (!j.ok) throw new Error(j.error || '讀取失敗');
      return j;
    });
  }

  function snapshot(kind) {
    var s = SNAPS[kind || (kind = 'nav')];
    if (s.p) return s.p;
    var fresh = function () {
      return cloudGet(kind).then(function (j) {
        if (!j.tabs || !j.tabs[DB_GID]) throw new Error('雲端副本格式不對');
        keepPut(s.k[0], j);
        return j;
      });
    };
    // 只有剛打開頁面的第一次用暫存；在頁面上按「重新讀取」一定重新下載
    s.p = getTk() && s.first ? s.k.reduce(function (p, k) { return p.then(function (j) { return j || keepGet(k); }); }, Promise.resolve(null))
      .then(function (j) { if (j) { j.kept = true; return j; } return fresh(); }) : fresh();
    s.first = false;
    var clear = function () { s.p = null; };
    s.p.then(function () { setTimeout(clear, 20000); }, clear);   // 同一次載入共用一份，之後按「重新讀取」會重抓
    return s.p;
  }

  function ymd(v) {   // "Date(2026,11,22)" 或日期字串 → 2026-12-22
    var p = function (n) { return ('0' + n).slice(-2); }, s = String(v == null ? '' : v);
    var m = /^Date\((\d+),(\d+),(\d+)/.exec(s);
    if (m) return m[1] + '-' + p(Number(m[2]) + 1) + '-' + p(m[3]);
    m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/.exec(s);
    return m ? m[1] + '-' + p(m[2]) + '-' + p(m[3]) : '';
  }
  // 最新一天「有淨值」的日期（只有日期、還沒有數字的列不算）
  function lastDate(rows) {
    return rows.reduce(function (a, r) {
      var d = ymd(r[0]);
      return d > a && r.some(function (v, i) { return i > 0 && v != null && v !== ''; }) ? d : a;
    }, '');
  }

  function useSnapshot(j) {
    var db = j.tabs[DB_GID];
    if (state.src !== 'cloud' || state.at !== j.meta.at) { stale = null; state = { src: 'cloud', at: j.meta.at, funds: db.cols.length - 1, date: lastDate(db.rows), msg: '' }; paint(); checkStale(j); }
    return j;
  }
  function useSheet(msg, j) {
    state = { src: 'sheet', at: Date.now(), funds: j ? j.cols.length - 1 : state.funds, date: j ? lastDate(j.rows) : state.date, msg: msg || state.msg || '' };
    stale = null; paint();
  }

  /** 淨值庫分頁：先讀雲端副本，讀不到就改讀試算表 */
  function navSheet(params, live) {
    var gid = String(params.gid || ''), fromSheet = function (msg) {
      return live().then(function (j) { if (gid === DB_GID) useSheet(msg, j); return j; });
    };
    if (navSrc() === 'sheet') return fromSheet('');
    if (!CLOUD_TABS[gid]) return live();
    return snapshot().then(function (j) {
      var t = useSnapshot(j).tabs[gid];
      if (!t) return live();
      return { ok: true, cols: t.cols.slice(), rows: t.rows.map(function (r) { return r.slice(); }) };   // 給複本，避免頁面改到共用資料
    }, function (e) { return fromSheet('雲端副本讀不到（' + e.message + '），已自動改讀試算表'); });
  }

  /** 基金戰情室：最近 n 天，由舊到新 */
  function navMonitor(n) {
    n = n || 365;
    var old = function (msg) {
      return callApi('get_db_monitor', { action: 'get_db_monitor' }, CRAWLER).then(function (j) {   // 要登入
        if (j.headers && j.data) useSheet(msg, { cols: j.headers, rows: j.data });
        return j;
      });
    };
    if (navSrc() === 'sheet') return old('');
    // 近一年那份讀不到（例如還沒匯出過）就改讀全部歷史，再不行才讀試算表
    return (n <= 365 ? snapshot('nav365').catch(function () { return snapshot('nav'); }) : snapshot('nav')).then(function (j) {
      var db = useSnapshot(j).tabs[DB_GID];
      var rows = db.rows.map(function (r) { var c = r.map(function (v) { return v == null ? '' : v; }); c[0] = ymd(r[0]); return c; })
        .sort(function (a, b) { return a[0] < b[0] ? 1 : -1; }).slice(0, n).reverse();
      return { status: 'success', headers: db.cols, data: rows };
    }, function (e) { return old('雲端副本讀不到（' + e.message + '），已自動改讀試算表'); });
  }

  /** 背景比對試算表：有新基金、新淨值或最近 5 天的數字改過，就提醒副本是舊的 */
  function checkStale(j) {
    call('dbstat').then(function (s) {
      if (state.src !== 'cloud') return;
      var db = j.tabs[DB_GID], cfg = j.tabs[CFG_GID], why = [];
      var has = {}; db.cols.forEach(function (c) { has[c] = 1; });
      var hasCfg = {}; (cfg ? cfg.rows : []).forEach(function (r) { hasCfg[String(r[1] == null ? '' : r[1]).trim()] = 1; });
      var add = s.cols.slice(1).filter(function (c) { return c && !has[c]; });
      s.cfg.forEach(function (n) { if (n && !hasCfg[n] && add.indexOf(n) < 0) add.push(n); });
      if (add.length) why.push('試算表多了 ' + add.length + ' 檔基金：' + add.slice(0, 3).join('、') + (add.length > 3 ? '…' : ''));
      var live = {}; s.cols.forEach(function (c) { live[c] = 1; });
      var gone = db.cols.slice(1).filter(function (c) { return c && !live[c]; });
      if (gone.length) why.push('試算表少了 ' + gone.length + ' 檔基金：' + gone.slice(0, 3).join('、') + (gone.length > 3 ? '…' : ''));
      if (!add.length && !gone.length) {
        var by = {}; db.rows.forEach(function (r) { by[ymd(r[0])] = r; });
        var pos = {}; db.cols.forEach(function (c, i) { pos[c] = i; });
        var diff = 0;
        s.rows.forEach(function (r) {
          var o = by[ymd(r[0])] || [];
          s.cols.forEach(function (c, i) { if (i && c && r[i] != null && r[i] !== o[pos[c]]) diff++; });
        });
        if (diff) why.push('試算表最近幾天有 ' + diff + ' 筆淨值比副本新');
      }
      var sig = j.meta.sig || {}, now = s.sig || {};   // 配息紀錄這類會手動改的小分頁：比對指紋
      if (Object.keys(sig).some(function (g) { return now[g] && now[g] !== sig[g]; })) why.push('試算表的配息紀錄有更新');
      if (why.length && j.kept) { keepClear(); why = ['有新的資料，重新整理頁面就會更新']; }   // 舊的只是這台裝置的暫存，不是雲端副本
      stale = why.length ? why : null; paint();
    }).catch(function () {});   // 比對失敗不影響使用
  }

  // ── 左下角的來源標示 ──
  var pill = null, open = false, busy = '';
  function when(t) { var d = new Date(t), p = function (n) { return ('0' + n).slice(-2); }; return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function paint() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', paint, { once: true }); return; }
    if (!pill) {
      var css = document.createElement('style');
      css.textContent = '#momo-src{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:95;font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;text-align:left;color:#0c152a}' +
        '#momo-src *{box-sizing:border-box}#momo-src button{font:inherit;cursor:pointer;margin:0;width:auto}' +
        '#momo-src .p{display:block;border:1px solid #d2c696;border-radius:999px;background:#0c152a;color:#fffdf8;padding:6px 13px;font-size:13px;box-shadow:0 2px 10px rgba(12,21,42,.25)}' +
        '#momo-src.w .p{background:#fbe7c6;color:#5b3a00;border-color:#d9973a;font-weight:700}' +
        '#momo-src .b{width:min(320px,calc(100vw - 24px));margin-bottom:8px;padding:14px;background:#fffdf8;border:1px solid #e4dccb;border-radius:14px;box-shadow:0 6px 24px rgba(12,21,42,.22)}' +
        '#momo-src .b p{margin:0 0 8px;color:#44506a;font-size:13px}#momo-src .b .a{padding:8px 10px;border-radius:9px;background:#fbe7c6;color:#5b3a00}' +
        '#momo-src .o{display:block;width:100%;text-align:left;padding:9px 12px;margin-top:6px;border:1px solid #e4dccb;border-radius:10px;background:#fff;color:#0c152a}' +
        '#momo-src .o[aria-pressed=true]{border-color:#a88a3d;background:#f6f1e7;font-weight:700}#momo-src .o small{display:block;color:#5f687c;font-weight:400;font-size:12px}' +
        '#momo-src .u{display:block;width:100%;margin-top:10px;padding:10px;border:0;border-radius:999px;background:#0c152a;color:#fffdf8;font-weight:700}#momo-src button:disabled{opacity:.6;cursor:default}' +
        '@media print{#momo-src{display:none}}';
      document.head.appendChild(css);
      pill = document.createElement('div'); pill.id = 'momo-src'; document.body.appendChild(pill);
      pill.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b || b.disabled) return;
        if (b.dataset.a === 'open') { open = !open; paint(); }
        if (b.dataset.a === 'cloud' || b.dataset.a === 'sheet') { if (b.dataset.a !== navSrc() || state.src !== b.dataset.a) switchTo(b.dataset.a); }
        if (b.dataset.a === 'update') refreshCloud();
      });
    }
    var cloud = state.src === 'cloud', warn = !!(stale || state.msg);
    pill.className = warn ? 'w' : '';
    var label = (cloud ? '☁️ 雲端副本 ' + when(state.at) : '📄 試算表（即時）') + (stale ? '｜⚠️ 有新資料' : state.msg ? '｜⚠️ 自動切換' : '');
    var h = '';
    if (open) {
      h = '<div class="b" role="dialog" aria-label="資料來源">' +
        (stale ? '<p class="a">⚠️ ' + stale.map(esc).join('<br>') + '</p>' : '') + (state.msg ? '<p class="a">⚠️ ' + esc(state.msg) + '</p>' : '') +
        '<p>目前 ' + state.funds + ' 檔基金' + (state.date ? '，最新淨值 ' + esc(state.date) : '') + (cloud ? '，' + when(state.at) + ' 匯出' : '') + '</p>' +
        '<button type="button" class="o" data-a="cloud" aria-pressed="' + cloud + '">☁️ 雲端副本（快）<small>每次更新淨值後自動匯出</small></button>' +
        '<button type="button" class="o" data-a="sheet" aria-pressed="' + !cloud + '">📄 Google 試算表（即時）<small>剛新增基金時用這個，載入較慢</small></button>' +
        '<button type="button" class="u" data-a="update"' + (busy ? ' disabled' : '') + '>' + (busy ? esc(busy) : '立即更新雲端副本') + '</button></div>';
    }
    pill.innerHTML = h + '<button type="button" class="p" data-a="open" aria-expanded="' + open + '">' + esc(label) + '</button>';
  }

  function switchTo(src) {
    try { localStorage.setItem(SRC_KEY, src); } catch (e) {}
    reloadPage();
  }
  // 清掉頁面自己的暫存再重新整理，確保看到的就是選的那個來源
  function reloadPage() {
    keepClear();
    try { localStorage.removeItem('fund_radar_v48'); } catch (e) {}
    var done = false, go = function () { if (!done) { done = true; location.reload(); } };
    try { var q = indexedDB.deleteDatabase('momo_sim_snapshot'); q.onsuccess = q.onerror = q.onblocked = go; } catch (e) { go(); }
    setTimeout(go, 800);
  }
  function refreshCloud() {
    busy = '更新中，約 30 秒…'; paint();
    fetch(CRAWLER, { method: 'POST', body: JSON.stringify({ action: 'snapshotRefresh', token: getTk() }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error || '更新失敗');
        switchTo('cloud');
      })
      .catch(function (e) { busy = ''; paint(); alert('雲端副本更新失敗：' + e.message + '\n\n可以先切換成「Google 試算表（即時）」。'); });
  }

  // 健康檢查：用統一登入的 token。quiet＝true 時沒登入就回錯誤，不跳登入框（首頁用）
  function status(url, refresh, quiet) {
    function viaToken(tk) { return post({ token: tk, refresh: !!refresh }, url); }
    var t = getTk();
    return (t ? viaToken(t) : Promise.resolve({ ok: false, auth: false })).then(function (j) {
      if (j.ok || j.auth !== false) return j;
      if (quiet) throw new Error('尚未登入');
      setTk(''); return login().then(viaToken);
    }).then(function (j) { if (!j.ok) throw new Error(j.error || '讀取失敗'); return j; });
  }

  function toGviz(j) {
    return {
      table: {
        cols: (j.cols || []).map(function (l) { return { label: l }; }),
        rows: (j.rows || []).map(function (r) { return { c: r.map(function (v) { return v == null ? null : { v: v }; }) }; })
      }
    };
  }

  window.MOMO_DATA = {
    enabled: function () { return !!API; },
    call: call,
    status: status,
    toGviz: toGviz,
    navMonitor: navMonitor,
    cloud: cloudGet,
    navSource: navSrc,
    logout: function () { setTk(''); }
  };
})();
