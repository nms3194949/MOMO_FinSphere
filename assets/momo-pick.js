// 採用版本的選單：再平衡圖卡頁和保單戰情室共用。選了寫回試算表「三版本組合」，總覽和還鎖著的圖卡由後台一起更新
// 只有登入後的後台（op=pick）能寫；後台還沒支援時只能看不能選。資料都是頁面登入後讀到的，這個檔案沒有客戶資料
window.MomoPick = (() => {
  const K = ['近5年', '近3年', '近1年', '自選'], ST = {}, OPT = {};   // ST：每張保單點了哪一個、按下去的結果
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const key = h => String(h).replace(/\s/g, '').replace(/（/g, '(').replace(/）/g, ')');
  const get = (o, h) => { const q = key(h), k = Object.keys(o || {}).find(x => key(x).startsWith(q)); return k ? String(o[k] == null ? '' : o[k]).trim() : ''; };
  const num = s => { if (/不足/.test(s)) return null; const m = String(s).replace(/,/g, '').match(/-?[\d.]+/); return m ? +m[0] : null; };
  const list = t => String(t || '').split('\n').map(x => x.trim().match(/^(.*?)\s*(-?[\d.]+)%$/)).filter(Boolean).map(m => ({ n: m[1].trim().replace(/^貨幣帳戶$/, '現金'), p: +m[2] }));
  const id = t => list(t).map(x => x.n.split('⇄').map(y => y.trim()).sort().join('⇄') + x.p).sort().join('|');
  const nt = x => 'NT$' + Math.round(x).toLocaleString('en-US'), pc = x => x == null ? '資料不足' : x.toFixed(1) + '%';
  // 版本列（三版本組合）和自選（總覽的「建議」欄）整理成同一種格式
  const ofVer = r => ({ set: get(r, '組合'), pay: num(get(r, '配息率%')), mon: num(get(r, '每月配息NT$')), c: ['5', '3', '1'].map(y => num(get(r, y + '年本金年化%'))), f: ['5', '3'].map(y => num(get(r, y + '年本金最大跌幅%'))), w: num(get(r, '壓力後水位%(3年')) });
  const ofOwn = o => ({ set: get(o, '建議組合'), pay: num(get(o, '建議整張配息率%')), mon: num(get(o, '建議每月配息')), c: ['5', '3', '1'].map(y => num(get(o, `建議${y}年本金年化%`))), f: ['5', '3'].map(y => num(get(o, `建議本金最大跌幅%(${y}年`))), w: num(get(o, '建議壓力後水位%')) });
  function diff(a, b) {   // a 現在採用、b 點的那一個
    const L = [], pt = (t, x, y, bad) => { if (x == null || y == null) return; const d = Math.round((y - x) * 10) / 10; if (d) L.push(`${t} ${pc(x)} → ${pc(y)}，<b class="${bad(d) ? 'mp-r' : 'mp-g'}">${d > 0 ? '高' : '低'} ${Math.abs(d).toFixed(1)} 點</b>`); };
    if (a.mon != null && b.mon != null) { const d = b.mon - a.mon; L.push(Math.abs(d) < 1 ? '每月配息一樣' : `每月配息 ${nt(a.mon)} → ${nt(b.mon)}，<b class="${d < 0 ? 'mp-r' : 'mp-g'}">${d > 0 ? '多' : '少'} ${nt(Math.abs(d))}</b>`); }
    ['5', '3', '1'].forEach((y, i) => pt(`${y} 年本金年化`, a.c[i], b.c[i], d => d < 0));
    if (a.f[0] != null && b.f[0] != null) { const d = Math.round((b.f[0] - a.f[0]) * 10) / 10; if (d) L.push(`5 年本金最大跌幅 ${pc(a.f[0])} → ${pc(b.f[0])}，<b class="${d < 0 ? 'mp-r' : 'mp-g'}">${d < 0 ? '深' : '淺'} ${Math.abs(d).toFixed(1)} 點</b>`); }
    pt('壓力後水位', a.w, b.w, d => d > 0);
    const A = {}, B = {}; list(a.set).forEach(x => { A[x.n] = x.p; }); list(b.set).forEach(x => { B[x.n] = x.p; });
    const out = Object.keys(A).filter(n => !(n in B)), inn = Object.keys(B).filter(n => !(n in A)), nm = n => esc(n.replace(/⇄/g, ' ⇄ '));
    if (out.length) L.push('拿掉：' + out.map(n => `${nm(n)} ${A[n]}%`).join('、')); if (inn.length) L.push('換成：' + inn.map(n => `${nm(n)} ${B[n]}%`).join('、'));
    const mv = Object.keys(A).filter(n => n in B && A[n] !== B[n]); if (mv.length) L.push('比例改變：' + mv.map(n => `${nm(n)} ${A[n]}% → ${B[n]}%`).join('、'));
    return L;
  }
  const css = `.mp{display:grid;gap:8px;margin-top:8px}.mp label{display:grid;grid-template-columns:22px minmax(0,1fr);gap:2px 8px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:#fff;cursor:pointer;line-height:1.5}.mp label.on{border-color:var(--gold);background:var(--gold-bg)}.mp input{width:18px;height:18px;margin:3px 0 0;accent-color:#a88a3d}.mp .mp-h{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center;font-size:15px;font-weight:700}.mp .mp-h em{font-style:normal;font-size:11.5px;padding:0 8px;border-radius:999px;background:var(--g-bg);color:var(--g)}.mp .mp-n{grid-column:2;font-size:13px;color:var(--ink-2)}.mp .mp-n b{color:var(--ink)}.mp-d{margin:4px 0 0;padding-left:18px;font-size:13px;line-height:1.65}.mp .mp-n b.mp-r{color:var(--r)}.mp .mp-n b.mp-g{color:var(--g)}.mp-go{font:inherit;font-size:15px;font-weight:700;width:100%;min-height:46px;margin-top:10px;border-radius:12px;border:0;background:#0c152a;color:#fff;cursor:pointer}.mp-go:disabled{opacity:.55;cursor:default}.mp-m{border-radius:12px;padding:10px 12px;margin-top:8px;font-size:13.5px;line-height:1.6;background:var(--g-bg);color:var(--g)}.mp-m.bad{background:var(--r-bg);color:var(--r)}.mp-m.lag{background:var(--o-bg);color:#7d430a}.mp-s{font-size:12.5px;color:var(--ink-2);margin:8px 0 0;line-height:1.6}`;
  /* o：{ policy, pick（試算表現在的值）, v（近5年…→ 那一列）, own（自選用的總覽欄位）, can, lag（哪些還沒跟上）, card（有沒有圖卡）, stay（總覽標示維持）, send(body), done(結果), reload() → 重新讀到的現在值 } */
  function html(o) {
    OPT[o.policy] = o; const s = ST[o.policy] || (ST[o.policy] = {}), now = K.find(k => String(o.pick || '').replace(/\s/g, '').startsWith(k)) || '';
    const D = {}; K.slice(0, 3).forEach(k => { if (o.v[k]) D[k] = ofVer(o.v[k]); }); if (o.own) { const x = ofOwn(o.own); if (x.set) D['自選'] = x; }
    const base = D[now] || D['近5年'], sel = s.sel && D[s.sel] ? s.sel : now, dis = !o.can || s.busy ? ' disabled' : '';
    const row = k => {
      const x = D[k]; if (!x) return '';
      const same = K.slice(0, 3).filter(q => q !== k && D[q] && id(D[q].set) === id(x.set)), tip = [k === '近1年' ? '資料短，只當參考' : '', k === '自選' ? '照「保單檢視總覽」的組合，不看三個版本' : '', same.length ? `跟${same.join('、')}是同一組` : ''].filter(Boolean).join('；');
      const L = sel === k && k !== now && base ? diff(base, x) : null;
      return `<label class="${sel === k ? 'on' : ''}"><input type="radio" name="mp" value="${k}"${sel === k ? ' checked' : ''}${dis}><span class="mp-h">${k}${k === now ? '<em>採用中</em>' : ''}</span>
        <span class="mp-n">配息率 <b>${pc(x.pay)}</b>，每月 <b>${x.mon == null ? '資料不足' : nt(x.mon)}</b></span><span class="mp-n">本金年化 5／3／1 年：${x.c.map(y => y == null ? '不足' : y.toFixed(1)).join('／')}%</span>${x.f[0] == null && x.f[1] == null ? '' : `<span class="mp-n">本金最大跌幅 5／3 年：${x.f.map(y => y == null ? '不足' : y < -25 ? `<b class="mp-r">${y.toFixed(1)}</b>` : y.toFixed(1)).join('／')}%</span>`}${tip ? `<span class="mp-n">${tip}</span>` : ''}
        ${L ? `<span class="mp-n"><b>跟${now ? '現在的' + now : '近5年'}比</b><ul class="mp-d">${L.length ? L.map(y => `<li>${y}</li>`).join('') : '<li>數字和組合都一樣</li>'}</ul></span>` : ''}</label>`;
    };
    const what = o.stay ? '只改試算表的「採用版本」。這張在總覽標示維持，組合不會動。' : `會一起更新試算表的「採用版本」、「保單檢視總覽」這張保單的建議${o.card === false ? '' : '，還有還沒發的圖卡'}。不會發送，已經發出去的圖卡不會改。`;
    const go = sel && sel !== now ? `<button type="button" class="mp-go" data-to="${sel}"${s.busy ? ' disabled' : ''}>${s.busy ? '更新中，約 10 秒…' : '改用' + sel}</button><p class="mp-s">${what}</p>` : '';
    const lag = o.can && now && o.lag && o.lag.length ? `<div class="mp-m lag">試算表現在採用${now}，${o.lag.join('和')}還沒跟上。</div>${go ? '' : `<button type="button" class="mp-go" data-to="${now}"${s.busy ? ' disabled' : ''}>${s.busy ? '更新中，約 10 秒…' : `把${o.lag.join('和')}更新成${now}`}</button>`}` : '';
    return `<div class="mp-box" data-p="${esc(o.policy)}"><style>${css}</style>${s.msg ? `<div class="mp-m${s.bad ? ' bad' : ''}" role="status">${s.msg}</div>` : ''}${lag}<div class="mp" role="radiogroup" aria-label="採用版本">${K.map(row).join('')}</div>${go}
      ${o.can ? '' : '<p class="mp-s">要換版本，先在試算表「三版本組合」的「採用版本」選，再按「重新整理」。</p>'}</div>`;
  }
  const draw = p => document.querySelectorAll('.mp-box').forEach(e => { if (e.dataset.p === p && OPT[p]) e.outerHTML = html(OPT[p]); });
  function say(r, to, was) {
    const L = [r.was === r.now ? `已經照${esc(to)}更新。` : `已改用${esc(to)}，試算表也改好了。`], o = r.overview || {}, c = r.card || {}; let bad = false;
    if (o.state === 'done') L.push('總覽已更新。'); else if (o.state === 'fail') { bad = true; L.push(`總覽沒更新：${esc(o.why)}。`); } else if (o.state === 'keep') L.push('總覽標示維持，組合沒有動。');
    if (c.state === 'done') L.push('圖卡已換成新比例，還鎖著沒發。'); else if (c.state === 'same') L.push('圖卡本來就是這個比例，沒有改。'); else if (c.state === 'sent') L.push(esc(c.why) + '。');
    else if (c.state === 'stop') { bad = true; L.push(`圖卡沒更新：${esc(c.why)}。圖卡還鎖著，不會發出去。`); } else if (c.state === 'fail') { bad = true; L.push(`圖卡沒更新：${esc(c.why)}。`); }
    return [L.join(''), bad];
  }
  async function go(p, to) {
    const o = OPT[p], s = ST[p]; if (!o || s.busy) return; s.busy = true; s.msg = ''; draw(p);
    try {
      let r; try { r = await o.send({ op: 'pick', policy: p, to, from: String(o.pick || '') }); } catch (e) { r = null; }
      if (!r) {   // 沒收到回覆：不知道有沒有寫進去，重新讀試算表再說
        const now = await o.reload().catch(() => null); s.bad = now !== to; s.sel = ''; s.msg = now == null ? '連線中斷，不確定有沒有改成。請按「重新整理」看試算表現在的值。' : now === to ? `連線中斷過，但試算表已經是${esc(to)}。總覽和圖卡請看下面有沒有提示。` : `連線中斷，沒有改成。試算表還是${esc(now || '空白')}。`;
      } else if (!r.ok) {
        s.bad = true; s.sel = ''; const now = r.now == null ? null : r.now; s.msg = `${esc(r.error || '沒有改成')}。${now == null ? '請按「重新整理」看現在的值。' : `現在採用${esc(now || '空白')}。`}`;
        if (r.auth !== false && (now == null || now !== o.pick)) await o.reload().catch(() => {});
      } else { [s.msg, s.bad] = say(r, to); s.sel = ''; s.busy = false; o.done(r); }
    } finally { s.busy = false; draw(p); }
  }
  document.addEventListener('change', e => { const b = e.target.closest && e.target.closest('.mp-box'); if (!b || e.target.name !== 'mp') return; const s = ST[b.dataset.p]; s.sel = e.target.value; s.msg = ''; draw(b.dataset.p); const q = [...document.querySelectorAll('.mp-box')].find(x => x.dataset.p === b.dataset.p), i = q && q.querySelector('input:checked'); if (i) i.focus({ preventScroll: true }); });
  document.addEventListener('click', e => { const g = e.target.closest && e.target.closest('.mp-go'); if (g && !g.disabled) go(g.closest('.mp-box').dataset.p, g.dataset.to); });
  return { html, same: (a, b) => id(a) === id(b), clear: () => Object.keys(ST).forEach(k => { if (!ST[k].busy) delete ST[k]; }) };
})();
