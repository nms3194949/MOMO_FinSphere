// 上傳名片／認領名片（LIFF）。身分由後端向 LINE 驗證；這裡只負責畫面和照片處理
(function () {
  'use strict';
  var C = window.CARD, LIFF = 'https://liff.line.me/' + C.LIFF_ID, me = null, f = null, busy = false;
  document.body.className = 'up'; document.body.innerHTML = '<header></header><main></main>';
  var head = document.querySelector('header'), main = document.querySelector('main');

  // ── 小工具 ──（文字一律用 textContent，不會被當成 HTML）
  function h(tag, a, kids) {
    var e = document.createElement(tag); a = a || {};
    Object.keys(a).forEach(function (k) { k === 'text' ? e.textContent = a[k] : k.slice(0, 2) === 'on' ? e[k] = a[k] : k in e && k !== 'list' ? e[k] = a[k] : e.setAttribute(k, a[k]); });
    [].concat(kids || []).forEach(function (x) { if (x) e.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    return e;
  }
  function page(title, kids) { head.textContent = title; main.replaceChildren.apply(main, kids.filter(Boolean)); scrollTo(0, 0); }
  function note(t, c) { return h('p', { className: c || 'muted', text: t }); }
  function btn(t, fn, c) { return h('button', { type: 'button', className: c || '', text: t, onclick: fn }); }
  function pic(id, w) { return id ? 'https://lh3.googleusercontent.com/d/' + id + '=w' + (w || 800) : ''; }
  function label(c) { return c.name + (c.note ? '（' + c.note + '）' : ''); }
  function until(c) { return !c.expire ? '沒有期限' : (c.expired ? '已於 ' + c.expire + ' 到期' : '效期到 ' + c.expire); }
  function chat(text) { location.href = 'https://line.me/R/oaMessage/%40347atadw/?' + encodeURIComponent(text); }
  function fail(e, again) {
    page(C.mode === 'claim' ? '領取名片' : '上傳名片', [note(e.message || '連線不穩，請再試一次', 'err'), again && e.code !== 'LOGIN' && btn('再試一次', again), liff.isInClient && liff.isInClient() && btn('關閉', function () { liff.closeWindow(); }, 'soft')]);
  }
  function api(name, data) {
    var b = Object.assign({ api: name, at: liff.getAccessToken() || '', it: liff.getIDToken && liff.getIDToken() || '' }, data);
    return fetch(C.API, { method: 'POST', body: JSON.stringify(b) }).then(function (r) { return r.json(); }, function () { throw new Error('連線不穩，請再試一次'); })
      .then(function (j) { if (!j.ok) { var e = new Error(j.message); e.code = j.code; throw e; } return j; });
  }

  // ── 1. 選擇要做什麼 ──
  function home() {
    page('上傳名片', [note('讀取中…')]);
    api('cardMe').then(function (j) { me = j; showHome(); }).catch(function (e) { fail(e, home); });
  }
  function showHome() {
    var q = me.quota, can = q.kind !== 'none';
    var info = { admin: '管理員，沒有張數限制', paid: '可新增 ' + q.left + ' 張，效期到 ' + q.expire, trial: '免費試用 1 張，' + q.days + ' 天', none: '目前沒有新增額度' }[q.kind];
    if (can && !me.cards.length) return form(null);
    page('上傳名片', [
      h('h2', { text: '新增' }), note(info),
      can ? btn('＋ 建立新名片', function () { form(null); }) : btn('購買或續約', function () { chat('購買名片'); }),
      me.admin && btn('＋ 幫客戶建立', function () { form(null, true); }, 'soft'),
      me.cards.length > 0 && h('h2', { text: '修改已有的名片' })
    ].concat(me.cards.map(function (c) {
      return h('button', { type: 'button', className: 'item', onclick: function () { form(c); } }, [
        h('img', { src: pic(c.front, 240), alt: '' }),
        h('span', {}, [h('b', { text: label(c) }), h('span', { className: c.expired ? 'bad' : 'muted', text: (c.wait ? '等客戶領取｜' : '') + until(c) })])]);
    })));
  }

  // 朋友收到時，正反面都用正面的比例；LINE 規定高度最多是寬度的 3 倍
  function frontAR() {
    var a = f.size_front ? f.size_front.w / f.size_front.h : 0, m = f.card && /^(\d+):(\d+)$/.exec(f.card.ratio || '');
    if (!a && m) a = m[1] / m[2];
    return a ? Math.max(a, 1 / 3) : 0;
  }
  function small(side) { var z = f['size_' + side]; return z && z.w < 800 ? note('這張圖偏小（寬 ' + z.w + ' px），朋友看到時可能會模糊，建議換清楚一點的。', 'warn') : null; }
  function shot(src, alt) { return h('img', { className: 'shot', src: src, alt: alt, style: 'aspect-ratio:' + (frontAR() || 'auto') }); }

  // ── 2. 填資料（新增和修改同一個畫面）──
  function form(c, other) {
    f = { card: c, other: !!other, name: c ? c.name : '', note: c ? c.note : '', front: null, back: null, noBack: false, rid: Date.now().toString(36) + Math.random().toString(36).slice(2), term: '365' };
    draw();
  }
  function keep() { ['name', 'note', 'term', 'day'].forEach(function (k) { var e = document.getElementById('i-' + k); if (e) f[k] = e.value; }); }
  function plus(n) { var d = new Date(Date.now() + 288e5 + n * 864e5); return d.toISOString().slice(0, 10); }

  function slot(side, title) {
    var c = f.card, src = f[side] || (side === 'back' && f.noBack ? '' : c && c[side] ? pic(c[side]) : '');
    var locked = c && c.swap === 'pay';
    var file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: function () { var x = file.files[0]; file.value = ''; if (x) { keep(); openCrop(x, side); } } });
    var pick = function () { file.click(); };
    return h('div', {}, [h('h2', { text: title }), h('div', { className: 'slot' }, [file,
      src ? h('img', { src: src, alt: title }) : locked ? note('沒有放') : btn('＋ 選照片或拍照', pick, 'add'),
      src && !locked && h('div', { className: 'row' }, [
        f['raw_' + side] && btn('重新裁切', function () { keep(); openCrop(f['raw_' + side], side); }, 'soft'),
        btn('換一張', pick, 'soft'),
        side === 'back' && btn('拿掉', function () { keep(); f.back = null; f.raw_back = null; f.size_back = null; f.noBack = !!(c && c.back); draw(); }, 'soft')])]), src && small(side)]);
  }

  function draw() {
    var c = f.card, admin = me.admin, back = me.cards.length || me.quota.kind === 'none';
    var rule = !c ? '' : { admin: '', free: '建立後 24 小時內可以免費換圖。', credit: '換圖會用掉 1 次，目前剩 ' + me.swaps + ' 次；到期日不變。', pay: '姓名、備註可以免費修改。要換圖請先購買換圖，一次 NT$ ' + me.price.REPLACE + '，到期日不變。' }[c.swap];
    page(c ? '修改名片' : f.other ? '幫客戶建立名片' : '建立新名片', [
      rule && note(rule), slot('front', '正面'), slot('back', '背面（可不放）'),
      c && c.swap === 'pay' && btn('購買換圖', function () { chat('更換名片'); }, 'soft'),
      h('label', {}, ['姓名', h('input', { id: 'i-name', value: f.name, maxLength: 40, autocomplete: f.other ? 'off' : 'name' })]),
      h('label', {}, ['備註，例如公司名稱（可不填）', h('input', { id: 'i-note', value: f.note, maxLength: 40, autocomplete: 'off' })]),
      admin && !c && h('label', {}, ['效期', h('select', { id: 'i-term', onchange: function () { keep(); draw(); } }, [['365', '一年'], ['7', '7 天'], ['15', '15 天'], ['30', '30 天'], ['', '沒有期限'], ['day', '自己選日期']].map(function (o) { return h('option', { value: o[0], text: o[1], selected: f.term === o[0] }); }))]),
      admin && !c && f.term === 'day' && h('label', {}, ['到期日', h('input', { id: 'i-day', type: 'date', value: f.day || plus(365), min: plus(0) })]),
      h('p', { id: 'err', className: 'err', role: 'alert' }),
      btn('預覽', preview), back && btn('返回', showHome, 'link')]);
  }

  // ── 3. 預覽 ──
  function preview() {
    keep();
    var c = f.card, name = f.name.trim(), msg = !f.front && !c ? '請先放正面照片' : !name ? '請填姓名' : '';
    if (msg) { document.getElementById('err').textContent = msg; if (!name && (f.front || c)) document.getElementById('i-name').focus(); return; }
    var changed = f.front || f.back || f.noBack;
    if (c && !changed && name === c.name && f.note.trim() === c.note) { document.getElementById('err').textContent = '還沒有修改任何內容'; return; }
    var back = f.back || (f.noBack ? '' : c && c.back ? pic(c.back) : '');
    var save = btn(c ? '確認修改' : '確認建立', send);
    page('確認內容', [note('朋友收到的名片會長這樣：'),
      shot(f.front || pic(c.front), '名片正面'), small('front'), back && shot(back, '名片背面'), back && small('back'),
      back && f.size_back && Math.abs(f.size_back.w / f.size_back.h / (frontAR() || 1) - 1) > 0.03 && note('背面和正面比例不同，旁邊會補米白色。想填滿的話，回去重新裁切背面，選「同正面」。'),
      h('div', { className: 'box' }, [h('b', { text: name + (f.note.trim() ? '（' + f.note.trim() + '）' : '') }), note(c ? until(c) : expireText()),
        c && changed && c.swap === 'credit' && note('換圖會用掉 1 次')]),
      h('p', { id: 'err', className: 'err', role: 'alert' }), save, btn('回去修改', function () { if (!busy) draw(); }, 'link')]);

    function send() {
      if (busy) return;
      busy = true; save.disabled = true; save.textContent = '上傳中，約需幾秒…'; document.getElementById('err').textContent = '';
      var d = { name: name, note: f.note.trim(), rid: f.rid };
      if (c) d.key = c.key; else if (me.admin) { d.other = f.other; d.expire = expireDate(); }
      if (f.front) d.front = f.front.split(',')[1];
      if (f.back) d.back = f.back.split(',')[1]; else if (f.noBack) d.back = 'none';
      api('cardSave', d).then(function (j) { busy = false; done(j, !!c); }).catch(function (e) {
        busy = false; save.disabled = false; save.textContent = '再試一次'; document.getElementById('err').textContent = e.message;
      });
    }
  }
  function expireDate() { return f.term === 'day' ? f.day || plus(365) : f.term ? plus(Number(f.term)) : ''; }
  function expireText() { var d = me.admin ? expireDate() : me.quota.expire; return d ? '效期到 ' + d : '沒有期限'; }

  // ── 4. 完成 ──
  function shareUrl(c) {
    return '?row=' + c.row + '&name=' + encodeURIComponent(c.name) + '&img1=' + encodeURIComponent(pic(c.front, 1080)) + '&ratio=' + encodeURIComponent(c.ratio) + (c.back ? '&img2=' + encodeURIComponent(pic(c.back, 1080)) : '');
  }
  function done(j, edited) {
    var c = j.card;
    if (j.claim) return claimLink(c, j.claim);
    page(j.claimed ? '領取名片' : '上傳名片', [
      h('p', { className: 'ok', text: j.claimed ? '✅ 名片已經是你的了' : edited ? '✅ 修改完成' : '✅ 名片建立完成' }),
      h('p', { className: 'muted', style: 'text-align:center', text: label(c) + '｜' + (c.expire ? '效期到 ' + c.expire : '沒有期限') }),
      h('img', { className: 'shot', src: f && f.front || pic(c.front), alt: '名片正面' }),
      edited && note('已經分享出去的名片，會維持當時的圖片；要給朋友新的，請重新分享。'),
      btn('馬上分享', function () { location.href = location.pathname + shareUrl(c); }),
      btn('回到我的名片', function () { C.mode = 'upload'; home(); }, 'soft')]);
  }

  // 管理員：把認領連結傳給客戶
  function claimLink(c, k) {
    var url = LIFF + '?mode=claim&k=' + k, out = h('p', { className: 'muted', role: 'status' });
    page('傳給客戶', [h('p', { className: 'ok', text: '✅ 名片建立完成' }), note('把領取連結傳給「' + c.name + '」。他點一下，名片就會綁到他的 LINE；連結只能用一次。'),
      h('img', { className: 'shot', src: f && f.front || pic(c.front), alt: '名片正面' }),
      liff.isApiAvailable('shareTargetPicker') && btn('用 LINE 傳給客戶', function () {
        liff.shareTargetPicker([{ type: 'flex', altText: '你的數位名片做好了，點一下領取', contents: { type: 'bubble', size: 'kilo',
          hero: { type: 'image', url: pic(c.front, 1080), size: 'full', aspectMode: 'fit', aspectRatio: c.ratio, backgroundColor: '#f6f1e7' },
          body: { type: 'box', layout: 'vertical', backgroundColor: '#f6f1e7', paddingAll: '16px', spacing: 'md', contents: [
            { type: 'text', text: c.name + '，你的數位名片做好了', color: '#0c152a', weight: 'bold', size: 'md', wrap: true },
            { type: 'text', text: '點下面的按鈕領取，就能分享給朋友。', color: '#5c5a52', size: 'sm', wrap: true },
            { type: 'button', style: 'primary', color: '#0c152a', action: { type: 'uri', label: '領取名片', uri: url } }] } } }])
          .then(function (r) { out.textContent = r ? '✅ 已傳送' : '還沒傳送'; }).catch(function (e) { out.textContent = '沒有傳送成功：' + e.message; });
      }),
      btn('複製連結', function () {
        var t = h('input', { value: url, readOnly: true });
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { out.textContent = '✅ 已複製'; }, function () { out.replaceWith(t); t.select(); });
      }, 'soft'), out, btn('回到名片列表', home, 'link')]);
  }

  function claim() {
    page('領取名片', [note('領取中…')]);
    api('cardClaim', { k: C.k }).then(function (j) { done(j); }).catch(function (e) { fail(e, claim); });
  }

  // ── 裁切與轉正 ──
  function openCrop(file, side) {
    var url = URL.createObjectURL(file), im = new Image();
    im.onerror = function () { URL.revokeObjectURL(url); document.getElementById('err').textContent = '這張照片讀不出來，請換一張（可以先截圖再上傳）'; };
    im.onload = function () { crop(im, file, side, function () { URL.revokeObjectURL(url); }); };
    im.src = url;
  }
  function crop(im, file, side, end) {
    var scale = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), quarter = 0, tilt = 0, r = { x: 0, y: 0, w: 1, h: 1 }, box = {}, ar = 0;
    var cv = h('canvas'), corners = ['nw', 'ne', 'sw', 'se'], frame = h('div', { id: 'frame' }, corners.map(function (k) { return h('i', { 'data-k': k, style: (k[0] === 'n' ? 'top:0;' : 'top:100%;') + (k[1] === 'w' ? 'left:0' : 'left:100%') }); }));
    var stage = h('div', { id: 'stage' }, [cv, frame]);
    var range = h('input', { type: 'range', min: -15, max: 15, step: 0.5, value: 0, oninput: function () { tilt = Number(range.value); paint(); if (ar) { r.w = Math.min(r.w, 1 - r.x, (1 - r.y) / tall()); r.h = r.w * tall(); place(); } } });
    // 固定比例：tall() 是框的高／寬（換算成佔整張圖的比例）
    function tall() { return cv.width / cv.height / ar; }
    function setAR(v) { ar = v; r = { x: 0, y: 0, w: 1, h: 1 }; if (ar) { r.w = Math.min(1, 1 / tall()); r.h = r.w * tall(); r.x = (1 - r.w) / 2; r.y = (1 - r.h) / 2; } place(); }
    var same = side === 'back' ? frontAR() : 0;
    var kinds = [same && ['同正面', same], ['自由', 0], ['名片', 5 / 3], ['直式', 3 / 5], ['方形', 1]].filter(Boolean);
    var picks = kinds.map(function (k, i) { return btn(k[0], function () { setAR(k[1]); mark(i); }, 'pick'); });
    function mark(n) { picks.forEach(function (b, i) { b.setAttribute('aria-pressed', i === n ? 'true' : 'false'); }); }
    var ui = h('div', { id: 'crop', role: 'dialog', 'aria-label': '裁切照片' }, [h('b', { text: '拖曳四個角，框住名片' }), stage, h('div', { className: 'row', role: 'group', 'aria-label': '裁切比例' }, picks),
      h('label', {}, ['微調歪斜', range]),
      h('div', { className: 'row' }, [btn('轉 90°', function () { quarter = (quarter + 1) % 4; paint(); setAR(ar); }, 'soft'), btn('取消', close, 'soft'), btn('完成', ok, 'go')])]);
    document.body.appendChild(ui); addEventListener('resize', place);

    function paint() {
      var a = (quarter * 90 + tilt) * Math.PI / 180, w = im.naturalWidth * scale, hh = im.naturalHeight * scale, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a));
      cv.width = Math.round(w * c + hh * s); cv.height = Math.round(w * s + hh * c);
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      g.translate(cv.width / 2, cv.height / 2); g.rotate(a); g.drawImage(im, -w / 2, -hh / 2, w, hh); place();
    }
    function place() {
      var W = stage.clientWidth - 28, H = stage.clientHeight - 28, k = Math.min(W / cv.width, H / cv.height);
      box = { w: cv.width * k, h: cv.height * k }; box.x = (stage.clientWidth - box.w) / 2; box.y = (stage.clientHeight - box.h) / 2;
      cv.style.cssText = 'left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h + 'px';
      frame.style.cssText = 'left:' + (box.x + r.x * box.w) + 'px;top:' + (box.y + r.y * box.h) + 'px;width:' + r.w * box.w + 'px;height:' + r.h * box.h + 'px';
    }
    var drag = null, lim = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
    frame.onpointerdown = function (e) { e.preventDefault(); frame.setPointerCapture(e.pointerId); drag = { k: e.target.dataset.k || '', x: e.clientX, y: e.clientY, r: Object.assign({}, r) }; };
    frame.onpointermove = function (e) {
      if (!drag) return;
      var dx = (e.clientX - drag.x) / box.w, dy = (e.clientY - drag.y) / box.h, o = drag.r, k = drag.k, m = 0.12;
      if (!k) { r.x = lim(o.x + dx, 0, 1 - o.w); r.y = lim(o.y + dy, 0, 1 - o.h); }
      else if (ar) {                                  // 固定比例：對角不動，寬高一起變
        var t = tall(), L = k[1] === 'w', T = k[0] === 'n', W = o.w + (L ? -dx : dx), hh = (o.h + (T ? -dy : dy)) / t;
        W = Math.abs(W - o.w) > Math.abs(hh - o.w) ? W : hh;
        W = Math.min(Math.max(W, m, m / t), L ? o.x + o.w : 1 - o.x, (T ? o.y + o.h : 1 - o.y) / t);
        r = { x: L ? o.x + o.w - W : o.x, y: T ? o.y + o.h - W * t : o.y, w: W, h: W * t };
      } else {
        if (k[1] === 'w') { r.x = lim(o.x + dx, 0, o.x + o.w - m); r.w = o.x + o.w - r.x; } else r.w = lim(o.w + dx, m, 1 - o.x);
        if (k[0] === 'n') { r.y = lim(o.y + dy, 0, o.y + o.h - m); r.h = o.y + o.h - r.y; } else r.h = lim(o.h + dy, m, 1 - o.y);
      }
      place();
    };
    frame.onpointerup = frame.onpointercancel = function () { drag = null; };
    function close() { removeEventListener('resize', place); ui.remove(); end(); }
    function ok() {
      var sw = r.w * cv.width, sh = r.h * cv.height, k = Math.min(1, 1600 / Math.max(sw, sh)), out = h('canvas');
      out.width = Math.max(1, Math.round(sw * k)); out.height = Math.max(1, Math.round(sh * k));
      out.getContext('2d').drawImage(cv, r.x * cv.width, r.y * cv.height, sw, sh, 0, 0, out.width, out.height);
      f[side] = out.toDataURL('image/jpeg', 0.9); f['raw_' + side] = file; f['size_' + side] = { w: out.width, h: out.height }; if (side === 'back') f.noBack = false;
      close(); draw();
    }
    paint(); setAR(same); mark(0);
  }

  // ── 開始 ──
  if (!window.liff) return page('上傳名片', [note('網路不穩，請關掉再打開一次', 'err')]);
  page(document.title, [note('開啟中…')]);
  liff.init({ liffId: C.LIFF_ID }).then(function () {
    if (!liff.isLoggedIn()) return page(document.title, [note('登入 LINE 後就能繼續'), btn('用 LINE 登入', function () { liff.login({ redirectUri: location.href }); })]);
    return C.mode === 'claim' ? claim() : home();
  }).catch(function (e) { fail({ message: 'LINE 開啟失敗，請關掉再打開一次（' + (e.message || e) + '）' }); });
})();
