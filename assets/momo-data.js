/*!
 * MOMO財商智庫｜自用工具資料連線 assets/momo-data.js
 * 自用工具改向 GAS「MOMO_PrivateDataAPI」讀資料（要密碼），試算表本身不再公開。
 * API 網址留空時，工具會照舊直接讀試算表（過渡期用）。
 *
 * 用法：
 *   MOMO_DATA.enabled()                              → 是否已設定 API
 *   MOMO_DATA.call('sheet', { file, sheet|gid, ... }) → { cols, rows }
 *   MOMO_DATA.toGviz(j)                              → 轉成 GViz 回傳格式（舊程式可直接沿用）
 *   MOMO_DATA.logout()                               → 這台裝置登出
 */
(function () {
  'use strict';

  // ▼ 部署 MOMO_PrivateDataAPI 後把網頁應用程式網址貼在這裡
  var API = 'https://script.google.com/macros/s/AKfycby_KUuE_Jrr3gGGXy8poK1r1uqX2c6R8p4EIDB7c7n0edvcpDEXICkuHzxtzM_zxF86/exec';
  // ▲

  var TK = 'momo_data_token';
  var pending = null;   // 同時有多個請求時只跳一次登入框

  function getTk() { try { return localStorage.getItem(TK) || ''; } catch (e) { return ''; } }
  function setTk(t) { try { t ? localStorage.setItem(TK, t) : localStorage.removeItem(TK); } catch (e) {} }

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
    logout: function () { setTk(''); }
  };
})();
