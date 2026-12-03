// ============================================================
// MOMO財商智庫｜市場天氣＋資金流向  scripts/mri-weather.mjs
// 每日快照在 mri.mjs 之後執行，寫進 indicators/mri.html 的 SNAP:MRIWX：
//   1. 市場天氣：MRI（風險軸）× S&P 500 季節性（報酬軸）四象限，近 30 個交易日軌跡、回測表
//   2. 資金流向：各市場、美股類股本月至今 vs 過去 25 年同期（資料來自 momo-blog 每日季節性）
// 季節性表 data/spx-seasonality.json 用 1998–2025 年 S&P 500 算好（每年初重算一次即可）
// ============================================================
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const F = (p) => path.join(ROOT, p);
const FLOW_URL = 'https://raw.githubusercontent.com/nms3194949/momo-blog/main/src/data/daily.json';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sg = (x, dp = 1) => (x == null || !isFinite(x) ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(dp));

const MRI_HI = 60;
const WX = {
  sun:   { name: '晴',   icon: '☀️', fill: '#e3f1e6', ink: '#1f6b3a', note: '歷史同期偏強，各類資產沒有一起跌' },
  chop:  { name: '震盪', icon: '🌬️', fill: '#fbe6cc', ink: '#8a4a12', note: '歷史同期偏強，但資產開始一起動：漲勢擁擠、急跌機率較高' },
  cloud: { name: '多雲', icon: '🌥️', fill: '#ecebe6', ink: '#4a4a46', note: '歷史同期偏弱，但分散配置還有效' },
  storm: { name: '雷雨', icon: '⛈️', fill: '#f6d9d9', ink: '#8f1d1d', note: '歷史同期偏弱，股、債、金又一起跌' }
};
const BT = { sample: '2015/08～2026/11', days: 2821, rows: [
  ['sun', 27, 1.19, -2.3, 13], ['chop', 18, 1.32, -3.3, 20], ['cloud', 35, 0.88, -2.3, 13], ['storm', 20, 0.77, -2.9, 20] ], all: [1.02, -2.6, 16] };

const doy = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5); };
const kind = (mri, ex) => (ex >= 0 ? (mri >= MRI_HI ? 'chop' : 'sun') : (mri >= MRI_HI ? 'storm' : 'cloud'));

const mri = JSON.parse(await readFile(F('data/mri.json'), 'utf8'));
const SEAS = JSON.parse(await readFile(F('data/spx-seasonality.json'), 'utf8'));
let flow;
try {
  const r = await fetch(FLOW_URL); if (!r.ok) throw new Error('HTTP ' + r.status);
  flow = await r.json(); if (!flow.assets) throw new Error('格式不對');
  await writeFile(F('data/seasonal-flow.json'), JSON.stringify(flow, null, 1));
} catch (e) { console.warn('季節性資料讀取失敗，沿用上一次：' + e.message); flow = JSON.parse(await readFile(F('data/seasonal-flow.json'), 'utf8')); }

const seasAt = (iso) => { const i = Math.min(365, doy(iso)) - 1; return { ex: SEAS.ex[i], win: SEAS.win[i] }; };
const H = mri.history.slice(-30).map(([d, v]) => ({ d, v, ...seasAt(d) }));
const now = H[H.length - 1], k = kind(now.v, now.ex), W = WX[k];

// ---------- 四象限圖 ----------
function quad() {
  const L = 62, T = 14, w = 476, h = 300, R = L + w, B = T + h, mx = L + w / 2, my = T + h * (1 - MRI_HI / 100);
  const xr = Math.max(1.5, ...H.map((p) => Math.abs(p.ex))) * 1.1;
  const X = (ex) => mx + (Math.max(-xr, Math.min(xr, ex)) / xr) * (w / 2), Y = (v) => T + h * (1 - Math.max(0, Math.min(100, v)) / 100);
  const box = (x, y, bw, bh, kk) => `<rect x="${x}" y="${y.toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" fill="${WX[kk].fill}"/>`;
  const lab = (x, y, kk, anchor = 'start') => `<text x="${x}" y="${y}" font-size="18" font-weight="800" fill="${WX[kk].ink}" text-anchor="${anchor}">${WX[kk].icon} ${WX[kk].name}</text>`;
  const pts = H.map((p) => `${X(p.ex).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const dots = H.slice(0, -1).map((p, i) => `<circle cx="${X(p.ex).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="${i % 5 === 0 ? 3 : 2}" fill="#9aa0ab" opacity="${(0.35 + 0.6 * i / H.length).toFixed(2)}"><title>${p.d}：MRI ${p.v.toFixed(1)}，季節性 ${sg(p.ex, 2)} 個百分點</title></circle>`).join('');
  const first = H[0], cx = X(now.ex), cy = Y(now.v);
  return `<svg class="wx-quad" viewBox="0 0 560 376" role="img" aria-labelledby="wx-q-t"><title id="wx-q-t">市場天氣四象限：今天 ${now.d} 落在「${W.name}」，MRI ${now.v.toFixed(1)}，S&amp;P 500 季節性 ${sg(now.ex, 2)} 個百分點</title>`
    + box(L, T, w / 2, my - T, 'storm') + box(mx, T, w / 2, my - T, 'chop') + box(L, my, w / 2, B - my, 'cloud') + box(mx, my, w / 2, B - my, 'sun')
    + lab(L + 10, T + 26, 'storm') + lab(R - 10, T + 26, 'chop', 'end') + lab(L + 10, B - 12, 'cloud') + lab(R - 10, B - 12, 'sun', 'end')
    + `<line x1="${L}" x2="${R}" y1="${my.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#0c152a" stroke-dasharray="4 4" opacity=".35"/><line x1="${mx}" x2="${mx}" y1="${T}" y2="${B}" stroke="#0c152a" stroke-dasharray="4 4" opacity=".35"/>`
    + `<text x="${L - 8}" y="${(my + 4).toFixed(1)}" font-size="13" fill="#7a8296" text-anchor="end">${MRI_HI}</text><text x="${L - 8}" y="${T + 10}" font-size="13" fill="#7a8296" text-anchor="end">100</text><text x="${L - 8}" y="${B}" font-size="13" fill="#7a8296" text-anchor="end">0</text>`
    + `<text x="18" y="${(T + h / 2).toFixed(1)}" font-size="14" fill="#4a5163" text-anchor="middle" transform="rotate(-90 18 ${(T + h / 2).toFixed(1)})">MRI 共振（風險）</text>`
    + `<text x="${L}" y="${B + 22}" font-size="14" fill="#4a5163">← 歷史同期偏弱</text><text x="${R}" y="${B + 22}" font-size="14" fill="#4a5163" text-anchor="end">歷史同期偏強 →</text><text x="${mx}" y="${B + 44}" font-size="14" fill="#4a5163" text-anchor="middle">S&amp;P 500 季節性（之後 20 個交易日，和平常相比）</text>`
    + `<polyline points="${pts}" fill="none" stroke="#9aa0ab" stroke-width="1.4" stroke-dasharray="4 4"/>` + dots
    + `<text x="${(X(first.ex) + (X(first.ex) > mx ? -8 : 8)).toFixed(1)}" y="${(Y(first.v) - 8).toFixed(1)}" font-size="13" fill="#7a8296" text-anchor="${X(first.ex) > mx ? 'end' : 'start'}">30 個交易日前</text>`
    + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="16" fill="none" stroke="#a88a3d" stroke-width="2" opacity=".45"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="#a88a3d" stroke="#fff" stroke-width="2"><title>今天 ${now.d}</title></circle>`
    + `<text x="${(cx + (cx > mx ? -20 : 20)).toFixed(1)}" y="${(cy + 4).toFixed(1)}" font-size="13" font-weight="800" fill="#0c152a" text-anchor="${cx > mx ? 'end' : 'start'}">今天</text></svg>`;
}

// ---------- 資金流向：本月至今 − 歷史同期平均 ----------
function flowBlock() {
  const A = (flow.assets || []).filter((a) => a.mtd != null && a.histAvg != null);
  const isSector = (a) => /類股$/.test(a.label);
  const row = (a, max) => {
    const gap = a.mtd - a.histAvg, wpx = Math.min(50, Math.abs(gap) / max * 50);
    const cls = a.status === '超前' ? 'up' : a.status === '落後' ? 'dn' : 'mid';
    return `<div class="fl-r"><span class="fl-n">${esc(a.label)}</span><span class="fl-b"><i class="${cls}" style="${gap >= 0 ? 'left:50%' : 'right:50%'};width:${wpx.toFixed(1)}%"></i></span>`
      + `<span class="fl-v ${cls}">${sg(gap)}</span><span class="fl-s">本月 ${sg(a.mtd)}%｜同期 ${sg(a.histAvg)}%｜第 ${a.rank}/${a.rankOf}</span></div>`;
  };
  const grp = (title, list) => {
    if (!list.length) return '';
    const max = Math.max(3, ...list.map((a) => Math.abs(a.mtd - a.histAvg)));
    return `<h3>${title}</h3><div class="fl">${list.sort((a, b) => (b.mtd - b.histAvg) - (a.mtd - a.histAvg)).map((a) => row(a, max)).join('')}</div>`;
  };
  const up = A.filter((a) => a.status === '超前').map((a) => a.label), dn = A.filter((a) => a.status === '落後').sort((a, b) => a.rank / a.rankOf - b.rank / b.rankOf).reverse().slice(0, 3).map((a) => a.label);
  const asOf = (A[0] && A[0].asOf) || flow.updated || '';
  const lead = `截至 ${esc(asOf)}，${up.length ? `走得比歷史同期快的是 ${esc(up.join('、'))}` : '沒有市場明顯走得比歷史同期快'}；落後最多的是 ${esc(dn.join('、'))}。`;
  return `<p class="answer-s">${lead}</p>`
    + grp('各國股市與黃金', A.filter((a) => !isSector(a)))
    + grp('美股類股', A.filter(isSector))
    + `<p class="hint">月初前幾個交易日差距小、變動大，看方向就好。長條是「本月至今報酬 − 過去 ${flow.year_range ? flow.year_range.end - flow.year_range.start + 1 : 25} 年同期平均」（百分點）：往右代表資金流入得比往年同期多，往左代表比往年同期少。綠色為超前、紅色為落後、灰色為正常範圍。完整說明見 <a href="/momo-blog/daily/">每日市場季節性</a>。</p>`;
}

const btRows = BT.rows.map(([kk, share, f20, mdd, p5]) => `<tr${kk === k ? ' class="now"' : ''}><td>${WX[kk].icon} ${WX[kk].name}</td><td>${share}%</td><td>${sg(f20, 2)}%</td><td>${sg(mdd)}%</td><td>${p5}%</td></tr>`).join('');
const block = `
      <section class="wx" aria-labelledby="wx-t">
        <h2 id="wx-t">市場天氣：共振 × 季節性</h2>
        <div class="wx-card k-${k}">
          <div class="wx-head"><span class="wx-ic">${W.icon}</span><div><strong>${W.name}</strong><p>${W.note}</p><p class="asof">資料日期 <time datetime="${now.d}">${now.d}</time></p></div></div>
          <div class="wx-k"><div><span>MRI 共振（風險）</span><b>${now.v.toFixed(1)}</b><em>${now.v >= MRI_HI ? '高於' : '低於'} ${MRI_HI}</em></div>
          <div><span>S&amp;P 500 季節性</span><b>${now.ex >= 0 ? '偏強' : '偏弱'} ${sg(now.ex, 2)}</b><em>過去 28 年同期上漲比例 ${now.win}%</em></div></div>
        </div>
        <figure class="wx-fig">${quad()}<figcaption>虛線是近 30 個交易日的移動軌跡，金色圓點是今天。縱軸 MRI 是主軸（風險），橫軸季節性是參考（歷史同期偏強或偏弱）。</figcaption></figure>
        <h3>四種天氣的歷史表現（S&amp;P 500）</h3>
        <div class="tw"><table class="bt"><thead><tr><th>天氣</th><th>佔全部日子</th><th>之後 20 日平均報酬</th><th>之後 20 日最大回撤平均</th><th>20 日內跌超過 5% 的比例</th></tr></thead><tbody>${btRows}<tr class="all"><td>全部</td><td>100%</td><td>${sg(BT.all[0], 2)}%</td><td>${sg(BT.all[1])}%</td><td>${BT.all[2]}%</td></tr></tbody></table></div>
        <p class="hint">樣本 ${BT.sample}，共 ${BT.days.toLocaleString()} 個交易日；季節性只用每一天「之前」的年份計算。共振高的兩格（震盪、雷雨）急跌比例明顯較高，季節性主要影響報酬高低，而且不同年份的效果並不穩定。相鄰日子的結果會重疊，數字是歷史統計，不代表未來表現，也不是買賣訊號；投資有風險，請審慎評估。</p>
      </section>
      <section class="wx-flow" aria-labelledby="flow-t">
        <h2 id="flow-t">資金流向：各市場比歷史同期快還是慢</h2>
        ${flowBlock()}
      </section>`;

const css = `
    .wx-card{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;align-items:center;background:#fffdf8;border:1px solid #e6dfcf;border-radius:16px;padding:18px 20px;margin:12px 0}
    .wx-head{display:flex;gap:14px;align-items:center}.wx-ic{font-size:44px;line-height:1}
    .wx-head strong{font-size:28px;color:#0c152a}.wx-head p{margin:2px 0;color:#4a5163}.wx-head .asof{font-size:13px;color:#7a8296}
    .wx-k{display:grid;grid-template-columns:1fr 1fr;gap:10px}.wx-k div{background:#f4f0e6;border-radius:12px;padding:10px 12px}
    .wx-k span{display:block;font-size:12px;color:#7a8296}.wx-k b{display:block;font-size:20px;color:#0c152a}.wx-k em{font-style:normal;font-size:12px;color:#7a8296}
    .k-storm{border-color:#d64545}.k-chop{border-color:#e8873a}.k-sun{border-color:#2f9e5a}
    .wx-fig{margin:8px 0 4px}.wx-quad{width:100%;height:auto;display:block}.wx-fig figcaption{font-size:13px;color:#7a8296}
    .bt tr.now td{background:#fbf3e2;font-weight:700}
    .answer-s{background:#fffdf8;border-left:3px solid #a88a3d;padding:10px 14px;border-radius:0}
    .fl{display:grid;gap:6px;margin:6px 0 14px}.fl-r{display:grid;grid-template-columns:130px 1fr 56px;gap:4px 10px;align-items:center}
    .fl-n{font-size:14px;color:#0c152a}.fl-b{position:relative;height:12px;background:#f4f0e6;border-radius:6px}.fl-b::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#c9c1ae}
    .fl-b i{position:absolute;top:0;bottom:0;border-radius:6px}.fl-b i.up{background:#2f9e5a}.fl-b i.dn{background:#d64545}.fl-b i.mid{background:#9aa0ab}
    .fl-v{font-size:13px;font-weight:700;text-align:right}.fl-v.up{color:#1f6b3a}.fl-v.dn{color:#a12d2d}.fl-v.mid{color:#4a5163}
    .fl-s{grid-column:2/4;font-size:12px;color:#7a8296;margin-top:-4px}
    @media (max-width:640px){.wx-card{grid-template-columns:1fr}.fl-r{grid-template-columns:96px 1fr 48px}}
`;

let page = await readFile(F('indicators/mri.html'), 'utf8');
if (!page.includes('<!-- SNAP:MRIWX:START -->'))
  page = page.replace('<!-- SNAP:MRIPAGE:END -->', '<!-- SNAP:MRIPAGE:END -->\n    <!-- SNAP:MRIWX:START --><!-- SNAP:MRIWX:END -->');
if (!page.includes('/* MRIWX */')) page = page.replace('</style>', `  /* MRIWX */${css}  </style>`);
if (!page.includes('href="#wx-t"')) page = page.replace('<a href="#hist-t">歷史走勢</a>', '<a href="#wx-t">市場天氣</a><a href="#flow-t">資金流向</a><a href="#hist-t">歷史走勢</a>');
page = page.replace(/(<!-- SNAP:MRIWX:START -->)[\s\S]*?(<!-- SNAP:MRIWX:END -->)/, `$1${block}\n    $2`);
await writeFile(F('indicators/mri.html'), page);
console.log(`市場天氣：${now.d}｜${W.name}｜MRI ${now.v}｜季節性 ${now.ex}`);
