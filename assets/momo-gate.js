/*!
 * MOMO財商智庫｜自用工具密碼頁 assets/momo-gate.js
 * 放在自用頁面 <head> 的最前面（不要加 defer / async）：
 *   <script src="/MOMO_FinSphere/assets/momo-gate.js"></script>
 *
 * - 統一登入：密碼送到 GAS「MOMO_PrivateDataAPI」驗證，通過後發一把 token 存在這台裝置（一年有效），
 *   資料 API、健康檢查等都用同一把，不用再各自登入。這個檔案裡沒有密碼，也沒有密碼的雜湊值。
 * - 每次登入都會登記成一台裝置（可取名字），到「登入裝置」頁（tools/devices.html）可以單獨登出某一台
 * - 打開自用頁時會在背景問一次後台：這台被登出了就清掉 token、回到密碼頁（同一個分頁 3 分鐘內只問一次）
 * - 更換密碼：MOMO_PrivateDataAPI → 指令碼屬性 PASSWORD 改掉 → 執行 resetTokens()，所有裝置要重新登入
 * - 登出、被遠端登出、或打開時沒有登入：把自用工具存在這台裝置的資料一起清掉（清單在下面 PRIVATE）
 *   新的自用頁如果會把讀到的資料存在裝置上，把名稱加進 PRIVATE；自己存的組合和設定不要加
 * - 不擋畫面、只借用登出與清除功能的頁面：<script src="…/momo-gate.js" data-lib></script>
 * - 真正的保護在各個 API（沒有 token 讀不到資料）；這一頁只是擋住畫面，網頁原始碼在 GitHub 上看得到
 */
(function () {
  'use strict';

  var API = window.__momoApi = 'https://script.google.com/macros/s/AKfycby_KUuE_Jrr3gGGXy8poK1r1uqX2c6R8p4EIDB7c7n0edvcpDEXICkuHzxtzM_zxF86/exec';
  var TK = 'momo_data_token';     // 跟 momo-data.js 共用
  var CHK = 'momo_tk_checked';    // sessionStorage：上次跟後台確認 token 還有效的時間
  try { localStorage.removeItem('momo_gate_v1'); } catch (e) {}   // 舊版密碼頁的紀錄，已停用

  // ── 自用工具存在這台裝置的「讀來的資料」，登出時全部清掉（唯一的清單，momo-data.js 等都呼叫這裡）──
  // 不清：使用者自己存的組合、偏好設定（momo_sim_presets_v1、momo_f3d_v1、常用工具、顯示方式…）
  var PRIVATE = {
    ls: ['cmv2_last',                              // 全球資金輪動
      'fund_radar_v48', 'fund_radar_th_v1',        // 基金戰情室
      'momo_pw_sum', 'momo_me_health',             // 專用工具首頁的今日狀態
      'momo_policy_loan_v1',                       // 保單借款試算：帶入的保單金額
      'momo-ts3', 'momo-exp3'],                    // 權證工具箱的暫存時間
    db: ['momo_nav_cache', 'momo_season_snapshot', 'momo_sim_snapshot', 'momo-warrant'],
    cache: /^momo-warrant/                         // Cache Storage
  };
  window.momoClearDevice = function () {
    PRIVATE.ls.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    var jobs = PRIVATE.db.map(function (n) {
      return new Promise(function (done) {
        try { var q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = done; } catch (e) { done(); }
      });
    });
    if (window.caches) jobs.push(caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return PRIVATE.cache.test(k); }).map(function (k) { return caches.delete(k); }));
    }).catch(function () {}));
    return Promise.race([Promise.all(jobs), new Promise(function (done) { setTimeout(done, 1500); })]);   // 最多等 1.5 秒
  };

  var LIB = document.currentScript && document.currentScript.hasAttribute('data-lib');
  if (!LIB) window.__momoPrivate = true; // 讓 momo-site.js 知道這是自用頁：不送 GA、不加公開頁尾

  // 不讓搜尋引擎收錄
  if (!LIB) {
  var m = document.createElement('meta');
  m.name = 'robots'; m.content = 'noindex,nofollow';
  document.head.appendChild(m);
  }

  // iPhone／iPad：點小字輸入框時不自動放大（iOS 仍可用兩指縮放；Android 沒這問題，不動）
  if (!LIB && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))) {
    document.addEventListener('DOMContentLoaded', function () {
      var v = document.querySelector('meta[name="viewport"]');
      if (v && !/maximum-scale/.test(v.content)) v.content += ', maximum-scale=1';
    });
  }

  // iOS 要有觸控監聽，按鈕的按壓效果（:active）才會作用；沒有載入 momo-site.js 的自用頁也需要
  document.addEventListener('touchstart', function () {}, { passive: true });

  // 給後台登記用：瀏覽器資訊（iPad 新版會假裝成 Mac，用觸控點數分辨）
  window.momoDeviceInfo = function (name) {
    var ua = navigator.userAgent || '';
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ua = ua.replace('Macintosh', 'iPad; Macintosh');
    return { name: name || '', ua: ua };
  };

  function token() { try { return localStorage.getItem(TK) || ''; } catch (e) { return ''; } }
  function ok() {
    var m = /^(\d+)\./.exec(token());
    return !!(m && Number(m[1]) > Date.now());
  }

  // 登出這台：先通知後台把這台從清單移除，再清掉 token
  window.momoGateLogout = function () {
    var t = token();
    try { localStorage.removeItem(TK); sessionStorage.removeItem(CHK); } catch (e) {}
    var cleared = momoClearDevice();
    var go = function () { cleared.then(function () { location.reload(); }); };
    if (!t) return go();
    var timer = setTimeout(go, 4000);
    fetch(API, { method: 'POST', body: JSON.stringify({ op: 'logout', token: t }) })
      .catch(function () {}).then(function () { clearTimeout(timer); go(); });
  };

  if (LIB) return;

  if (ok()) {
    // 背景確認：這台是不是已經被別的裝置登出了
    var last = 0; try { last = Number(sessionStorage.getItem(CHK) || 0); } catch (e) {}
    if (Date.now() - last > 3 * 6e4) {
      var t0 = token();
      fetch(API, { method: 'POST', body: JSON.stringify({ op: 'verify', token: t0 }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.ok) { try { sessionStorage.setItem(CHK, String(Date.now())); } catch (e) {} return; }
          if (j.auth === false && token() === t0) {
            try { localStorage.removeItem(TK); sessionStorage.removeItem(CHK); } catch (e) {}
            momoClearDevice().then(function () { location.reload(); });
          }
        })
        .catch(function () {});   // 連不到後台時不動，資料 API 本身仍會擋
    }
    return;
  }

  // 未登入：清掉上次登入留下的資料，並告訴頁面先不要讀寫資料（登入後會重新載入）
  window.momoLocked = true;
  momoClearDevice();

  // 先藏起整頁內容
  var hide = document.createElement('style');
  hide.id = 'momo-gate-hide';
  hide.textContent = 'html{visibility:hidden!important;background:#f6f1e7!important}' +
    '#momo-gate{visibility:visible!important;position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:#f6f1e7;font:16px/1.7 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;color:#0c152a}' +
    '#momo-gate *{box-sizing:border-box}' +
    '#momo-gate .g-box{width:100%;max-width:340px;background:#fffdf8;border:1px solid #e4dccb;border-radius:16px;padding:28px 22px;text-align:center}' +
    '#momo-gate img{width:56px;height:56px;border-radius:50%;display:block;margin:0 auto 10px}' +
    '#momo-gate h1{font-size:19px;margin:0 0 4px}' +
    '#momo-gate p{margin:0 0 16px;color:#7a8296;font-size:14px}' +
    '#momo-gate input{width:100%;padding:12px 14px;border:1px solid #e4dccb;border-radius:10px;font-size:16px;background:#fff;color:#0c152a}' +
    '#momo-gate input:focus{outline:2px solid #d2c696;border-color:#d2c696}' +
    '#momo-gate button{width:100%;margin-top:10px;padding:12px;border:0;border-radius:999px;background:#0c152a;color:#fffdf8;font-size:16px;font-weight:700;cursor:pointer}' +
    '#momo-gate .g-dev{margin-top:8px;font-size:15px!important}' +
    '#momo-gate .g-err{color:#b4562b;font-size:14px;min-height:22px;margin-top:8px}';
  document.head.appendChild(hide);

  function mount() {
    if (document.getElementById('momo-gate')) return;
    var g = document.createElement('div');
    g.id = 'momo-gate';
    g.innerHTML =
      '<form class="g-box" autocomplete="on">' +
        '<img src="/icon-192.png" alt="">' +
        '<h1>MOMO專用工具</h1>' +
        '<p>輸入資料 API 密碼，這台裝置會記住一年</p>' +
        '<input type="password" name="password" autocomplete="current-password" placeholder="密碼" required autofocus>' +
        '<input type="text" name="device" autocomplete="off" maxlength="40" placeholder="裝置名稱（選填，例如：朋友的筆電）" class="g-dev">' +
        '<button type="submit">進入</button>' +
        '<div class="g-err" aria-live="polite"></div>' +
      '</form>';
    document.body.appendChild(g);
    var form = g.querySelector('form'), input = g.querySelector('input[name=password]'), dev = g.querySelector('.g-dev'), err = g.querySelector('.g-err');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = g.querySelector('button');
      btn.disabled = true; btn.textContent = '登入中…'; err.textContent = '';
      fetch(API, { method: 'POST', body: JSON.stringify({ op: 'login', password: input.value, device: window.momoDeviceInfo(dev.value.trim()) }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) throw new Error(j.error || '登入失敗');
          localStorage.setItem(TK, j.token);
          try { sessionStorage.setItem(CHK, String(Date.now())); } catch (e) {}
          location.reload();                       // 重新載入，讓頁面帶著 token 讀資料
        })
        .catch(function (e) {
          btn.disabled = false; btn.textContent = '進入';
          err.textContent = e instanceof TypeError ? '連線失敗，請稍後再試' : e.message;
          input.select();
        });
    });
    setTimeout(function () { input.focus(); }, 50);
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
