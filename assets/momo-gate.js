/*!
 * MOMO財商智庫｜自用工具密碼頁 assets/momo-gate.js
 * 放在自用頁面 <head> 的最前面（不要加 defer / async）：
 *   <script src="/MOMO_FinSphere/assets/momo-gate.js"></script>
 *
 * - 統一登入：密碼送到 GAS「MOMO_PrivateDataAPI」驗證，通過後發一把 token 存在這台裝置（一年有效），
 *   資料 API、健康檢查等都用同一把，不用再各自登入。這個檔案裡沒有密碼，也沒有密碼的雜湊值。
 * - 更換密碼：MOMO_PrivateDataAPI → 指令碼屬性 PASSWORD 改掉 → 執行 resetTokens()，所有裝置要重新登入
 * - 真正的保護在各個 API（沒有 token 讀不到資料）；這一頁只是擋住畫面，網頁原始碼在 GitHub 上看得到
 */
(function () {
  'use strict';

  var API = window.__momoApi = 'https://script.google.com/macros/s/AKfycby_KUuE_Jrr3gGGXy8poK1r1uqX2c6R8p4EIDB7c7n0edvcpDEXICkuHzxtzM_zxF86/exec';
  var TK = 'momo_data_token';     // 跟 momo-data.js 共用
  var OLD = 'momo_gate_v1';       // 舊版密碼頁的紀錄：已信任的裝置先照常使用

  window.__momoPrivate = true; // 讓 momo-site.js 知道這是自用頁：不送 GA、不加公開頁尾

  // 不讓搜尋引擎收錄
  var m = document.createElement('meta');
  m.name = 'robots'; m.content = 'noindex,nofollow';
  document.head.appendChild(m);

  // iPhone／iPad：點小字輸入框時不自動放大（iOS 仍可用兩指縮放；Android 沒這問題，不動）
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    document.addEventListener('DOMContentLoaded', function () {
      var v = document.querySelector('meta[name="viewport"]');
      if (v && !/maximum-scale/.test(v.content)) v.content += ', maximum-scale=1';
    });
  }

  function ok() {
    try {
      var m = /^(\d+)\./.exec(localStorage.getItem(TK) || '');
      if (m && Number(m[1]) > Date.now()) return true;
      var t = JSON.parse(localStorage.getItem(OLD) || 'null');
      return !!(t && t.h && t.exp > Date.now());
    } catch (e) { return false; }
  }

  window.momoGateLogout = function () {
    try { localStorage.removeItem(TK); localStorage.removeItem(OLD); } catch (e) {}
    location.reload();
  };

  if (ok()) return;

  // 未登入：先藏起整頁內容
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
        '<button type="submit">進入</button>' +
        '<div class="g-err" aria-live="polite"></div>' +
      '</form>';
    document.body.appendChild(g);
    var form = g.querySelector('form'), input = g.querySelector('input'), err = g.querySelector('.g-err');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = g.querySelector('button');
      btn.disabled = true; btn.textContent = '登入中…'; err.textContent = '';
      fetch(API, { method: 'POST', body: JSON.stringify({ op: 'login', password: input.value }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) throw new Error(j.error || '登入失敗');
          localStorage.setItem(TK, j.token);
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
