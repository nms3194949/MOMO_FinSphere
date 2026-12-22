/*!
 * MOMO財商智庫｜基金屬性立體圖 計算核心 assets/fund-3d-calc.js
 * 瀏覽器與 Node 共用（Node 用來驗算）。
 *
 * 口徑：
 *   - 淨值只看本金（配息提領、不再投入）→ 本金年化報酬 = 期末淨值 / 期初淨值 的年化
 *   - 週報酬取每週最後一個交易日（缺值往前補）
 *   - 波動度 = 週報酬標準差 × √52；標準差 = 月報酬標準差 × √12
 *   - 最大回撤用週資料；相關係數 = 和對標基金的週報酬相關係數
 *   - 配息率 = Config C 欄（配息率%）
 *   - 投資組合：買進持有，可設「每季把股票型（不配息）超過上限的部分，依原比例移回配息基金」
 */
(function (root) {
  'use strict';
  var DAY = 864e5;
  var toT = function (d) { return Date.parse(String(d).slice(0, 10) + 'T00:00:00Z'); };
  var toD = function (t) { return new Date(t).toISOString().slice(0, 10); };
  var num = function (v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    var x = parseFloat(String(v).replace(/,/g, ''));
    return isFinite(x) ? x : NaN;
  };
  // Database 的日期欄可能是字串或 GViz 的 Date(…)
  function normDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return toD(Date.UTC(1899, 11, 30) + v * DAY);   // 試算表序號
    var s = String(v), m;
    if ((m = /^Date\((\d+),(\d+),(\d+)/.exec(s))) return toD(Date.UTC(+m[1], +m[2], +m[3]));
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) { var tz = Date.parse(s); if (isFinite(tz)) return toD(tz + 8 * 36e5); }   // GAS 的 Date 轉成 UTC 字串 → 換回台北日期
    if ((m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s))) return toD(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    var t = Date.parse(s); return isFinite(t) ? toD(t) : null;
  }

  var TWD_NAMES = ['安聯台灣大壩', '安聯台灣智慧', '安聯台灣科技', '野村中小', '野村優質', '元大高科技', '統一奔騰', '群益華夏盛世', '安聯全球油礦金趨勢', '復華華人世紀', '安聯全球生技趨勢'];
  function ccy(name) {
    if (/南非幣/.test(name)) return 'ZAR';
    if (/歐元/.test(name)) return 'EUR';
    if (/新臺幣|新台幣|臺幣|台幣/.test(name)) return 'TWD';
    if (/\(美元\)|美元/.test(name)) return 'USD';
    for (var i = 0; i < TWD_NAMES.length; i++) if (name.indexOf(TWD_NAMES[i]) >= 0) return 'TWD';
    return 'USD';
  }
  function category(name, rate) {
    if (/台灣|台股|奔騰|野村優質|野村中小|元大高科技/.test(name)) return '台股';
    if (/債|票券|房貸|PIMCO收益增長|策略收益/.test(name)) return '債券';
    if (/多重|收益成長|多元|平衡|資產收益|月收益|入息基金A|M&G入息/.test(name)) return '多重資產';
    if (/科技|醫療|健康|生技|生物|生化|能源|黃金|資源|金融|水資源|機器人|AI|人工智慧|5G|物聯網|油礦/.test(name)) return '產業主題';
    return '股票';
  }
  function shortName(name) {
    return String(name)
      .replace(/\s*-\s*\((配現金|配股數)\)/g, '').replace(/\((配現金|配股數)\)/g, '')
      .replace(/富蘭克林坦伯頓全球投資系列\s*[-－]?/, '富蘭克林')
      .replace(/施羅德環球基金系列\s*[－-]/, '施羅德')
      .replace(/摩根投資基金\s*[－-]\s*/, '').replace(/摩根基金\s*[-－]\s*/, '')
      .replace(/\s+/g, ' ').trim();
  }

  // ── 讀資料 ──
  // dbRows: [header, ...rows]（日期在第 1 欄，順序不拘）；fxRows: [header, ...]；cfgRows: Config
  function prepare(dbRows, fxRows, cfgRows) {
    var hdr = dbRows[0].map(function (h) { return String(h == null ? '' : h).trim(); });
    var body = [];
    for (var i = 1; i < dbRows.length; i++) {
      var d = normDate(dbRows[i][0]); if (d) body.push([d, dbRows[i]]);
    }
    body.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    // 同一天重複的只留最後一筆
    var dates = [], rows = [];
    body.forEach(function (x) { if (dates.length && dates[dates.length - 1] === x[0]) rows[rows.length - 1] = x[1]; else { dates.push(x[0]); rows.push(x[1]); } });
    var funds = [];
    for (var c = 1; c < hdr.length; c++) {
      if (!hdr[c] || hdr.indexOf(hdr[c]) !== c) continue;
      var a = new Float64Array(dates.length);
      for (var r = 0; r < dates.length; r++) { var v = num(rows[r][c]); a[r] = v > 0 ? v : NaN; }
      funds.push({ name: hdr[c], raw: a });
    }
    // 資料日：最近一天有 85% 以上（近期有資料的）基金都更新了
    var n = dates.length, active = funds.filter(function (f) { for (var r = Math.max(0, n - 30); r < n; r++) if (!isNaN(f.raw[r])) return true; return false; });
    var end = n - 1;
    for (; end > 0; end--) {
      var cnt = 0; active.forEach(function (f) { if (!isNaN(f.raw[end])) cnt++; });
      if (cnt >= active.length * 0.85) break;
    }
    // 匯率（往前補）
    var fxMap = {};
    (fxRows || []).slice(1).forEach(function (r) { var d = normDate(r[0]), v = num(r[1]); if (d && v > 0) fxMap[d] = v; });
    var fx = new Float64Array(n), last = NaN, fxDates = Object.keys(fxMap).sort(), k = 0;
    for (var r2 = 0; r2 < n; r2++) {
      while (k < fxDates.length && fxDates[k] <= dates[r2]) { last = fxMap[fxDates[k]]; k++; }
      fx[r2] = last;
    }
    // 配息率
    var rate = {};
    (cfgRows || []).slice(1).forEach(function (r) {
      var nm = String(r[1] == null ? '' : r[1]).trim(); if (!nm) return;
      var v = num(String(r[2] == null ? '' : r[2]).replace('%', ''));
      if (typeof r[2] === 'number' && r[2] < 1) v = r[2] * 100;   // 0.0846 這種格式
      rate[nm] = isFinite(v) ? v / 100 : 0;
    });
    funds.forEach(function (f) {
      f.ccy = ccy(f.name); f.rate = rate[f.name] || 0; f.cat = category(f.name, f.rate); f.short = shortName(f.name);
      f.first = null; for (var r = 0; r <= end; r++) if (!isNaN(f.raw[r])) { f.first = dates[r]; break; }
    });
    return { dates: dates.slice(0, end + 1), fx: fx.subarray(0, end + 1), funds: funds, end: dates[end], latestRow: dates[n - 1] };
  }

  // ── 週資料（依計價基準換匯，缺值往前補）──
  function weekly(P, base) {
    var dates = P.dates, n = dates.length, wkIdx = [];
    for (var r = 0; r < n; r++) {
      var w = Math.floor((toT(dates[r]) / DAY + 3) / 7);
      var nx = r + 1 < n ? Math.floor((toT(dates[r + 1]) / DAY + 3) / 7) : -1;
      if (nx !== w) wkIdx.push(r);
    }
    var mIdx = [];
    for (var r3 = 0; r3 < n; r3++) if (r3 + 1 >= n || dates[r3 + 1].slice(0, 7) !== dates[r3].slice(0, 7)) mIdx.push(r3);
    var W = { base: base, t: wkIdx.map(function (r) { return toT(dates[r]); }), d: wkIdx.map(function (r) { return dates[r]; }),
      mt: mIdx.map(function (r) { return toT(dates[r]); }), s: {}, m: {} };
    P.funds.forEach(function (f) {
      var ff = new Float64Array(n), last = NaN;
      for (var r = 0; r < n; r++) {
        if (!isNaN(f.raw[r])) last = f.raw[r];
        var v = last, x = P.fx[r];
        if (!isNaN(v)) {
          if (base === 'USD' && f.ccy === 'TWD') v = v / x;
          else if (base === 'TWD' && f.ccy === 'USD') v = v * x;
        }
        ff[r] = v;
      }
      W.s[f.name] = Float64Array.from(wkIdx, function (r) { return ff[r]; });
      W.m[f.name] = Float64Array.from(mIdx, function (r) { return ff[r]; });
    });
    return W;
  }

  function sliceStart(ts, startT) { var i = 0; while (i < ts.length && ts[i] < startT) i++; return i; }
  function rets(v) { var o = []; for (var i = 1; i < v.length; i++) if (v[i - 1] > 0 && v[i] > 0) o.push(v[i] / v[i - 1] - 1); else o.push(NaN); return o; }
  function sd(a) { var b = a.filter(isFinite); if (b.length < 3) return NaN; var m = b.reduce(function (s, x) { return s + x; }, 0) / b.length; return Math.sqrt(b.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (b.length - 1)); }
  function corr(a, b) {
    var xs = [], ys = [];
    for (var i = 0; i < a.length; i++) if (isFinite(a[i]) && isFinite(b[i])) { xs.push(a[i]); ys.push(b[i]); }
    if (xs.length < 10) return NaN;
    var mx = xs.reduce(function (s, x) { return s + x; }, 0) / xs.length, my = ys.reduce(function (s, x) { return s + x; }, 0) / ys.length, sxy = 0, sxx = 0, syy = 0;
    for (var j = 0; j < xs.length; j++) { var dx = xs[j] - mx, dy = ys[j] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxy / Math.sqrt(sxx * syy);
  }

  // 一條價值序列（週 + 月）→ 因子
  function factorsOf(wv, mv, wt, benchR) {
    var n = wv.length; if (n < 10 || !(wv[0] > 0) || !(wv[n - 1] > 0)) return null;
    var yrs = (wt[n - 1] - wt[0]) / (365.25 * DAY);
    var cagr = Math.pow(wv[n - 1] / wv[0], 1 / yrs) - 1;
    var r = rets(wv), vol = sd(r) * Math.sqrt(52);
    var peak = -Infinity, mdd = 0;
    for (var i = 0; i < n; i++) { if (wv[i] > peak) peak = wv[i]; var dd = wv[i] / peak - 1; if (dd < mdd) mdd = dd; }
    var std = sd(rets(mv)) * Math.sqrt(12);
    var i1 = sliceStart(wt, wt[n - 1] - 365 * DAY), r1 = wv[n - 1] / wv[i1] - 1;
    return { cagr: cagr, vol: vol, mdd: mdd, std: std, corr: benchR ? corr(r, benchR) : NaN, r1: r1, _r: r };
  }

  // years：視窗年數；bench：對標基金名稱
  function fundFactors(P, W, years, bench) {
    var endT = W.t[W.t.length - 1], startT = endT - years * 365 * DAY;
    var i0 = sliceStart(W.t, startT), m0 = sliceStart(W.mt, startT - 20 * DAY);
    var wt = W.t.slice(i0);
    var bv = bench && W.s[bench] ? W.s[bench].subarray(i0) : null;
    var benchR = bv && bv[0] > 0 ? rets(bv) : null;
    var out = [];
    P.funds.forEach(function (f) {
      if (!f.first || toT(f.first) > startT + 21 * DAY) return;   // 歷史不夠長
      var wv = W.s[f.name].subarray(i0), mv = W.m[f.name].subarray(m0);
      var x = factorsOf(wv, mv, wt, benchR); if (!x) return;
      delete x._r;
      out.push(Object.assign({ name: f.name, short: f.short, cat: f.cat, ccy: f.ccy, yld: f.rate, first: f.first }, x));
    });
    return { list: out, start: W.d[i0], end: W.d[W.d.length - 1], benchOk: !!benchR };
  }

  // pf: { name, items:[{fund, w}], harvest: 0.2 或 0 }
  function portfolioFactors(P, W, years, bench, pf) {
    var endT = W.t[W.t.length - 1], startT = endT - years * 365 * DAY;
    var i0 = sliceStart(W.t, startT), m0 = sliceStart(W.mt, startT - 20 * DAY);
    var byName = {}; P.funds.forEach(function (f) { byName[f.name] = f; });
    var items = (pf.items || []).filter(function (it) { return it.w > 0; });
    var missing = items.filter(function (it) { var f = byName[it.fund]; return !f || !f.first || toT(f.first) > startT + 21 * DAY; });
    if (!items.length || missing.length) return { error: missing.length ? '資料不夠長或找不到：' + missing.map(function (m) { return shortName(m.fund); }).join('、') : '沒有基金' };
    var tw = items.reduce(function (s, it) { return s + it.w; }, 0);
    var fs = items.map(function (it) { return byName[it.fund]; });
    var w0 = items.map(function (it) { return it.w / tw; });
    var isDiv = fs.map(function (f) { return f.rate > 0; });
    var divW = w0.reduce(function (s, w, i) { return s + (isDiv[i] ? w : 0); }, 0);
    // 用每日資料（照週的口徑）模擬：週序列上做每季（13 週）檢查
    var ws = fs.map(function (f) { return W.s[f.name].subarray(i0); });
    var n = ws[0].length, units = w0.map(function (w, i) { return w / ws[i][0]; });
    var val = new Float64Array(n), cap = pf.harvest || 0, moves = 0;
    for (var t = 0; t < n; t++) {
      var parts = ws.map(function (s, i) { return units[i] * s[t]; });
      var tot = parts.reduce(function (s, x) { return s + x; }, 0);
      val[t] = tot;
      if (cap > 0 && divW > 0 && divW < 1 && t > 0 && t % 13 === 0) {
        var stock = parts.reduce(function (s, x, i) { return s + (isDiv[i] ? 0 : x); }, 0);
        if (stock / tot > cap) {
          var excess = stock - cap * tot, k = excess / stock; moves++;
          parts.forEach(function (x, i) {
            if (!isDiv[i]) units[i] -= units[i] * k;
            else units[i] += excess * (w0[i] / divW) / ws[i][t];
          });
        }
      }
    }
    // 月序列：用週序列內插不準，直接用月底日期對應的週值
    var mt = W.mt.slice(m0), mv = new Float64Array(mt.length), wt = W.t.slice(i0);
    for (var j = 0, p = 0; j < mt.length; j++) { while (p + 1 < wt.length && wt[p + 1] <= mt[j]) p++; mv[j] = wt[p] <= mt[j] + 3 * DAY ? val[p] : NaN; }
    var mvv = Array.from(mv).filter(function (x, idx) { return isFinite(x) && (idx === 0 || true); });
    var bv = bench && W.s[bench] ? W.s[bench].subarray(i0) : null;
    var x = factorsOf(val, Float64Array.from(mvv), wt, bv && bv[0] > 0 ? rets(bv) : null);
    if (!x) return { error: '資料不足' };
    delete x._r;
    var yld = items.reduce(function (s, it, i) { return s + w0[i] * fs[i].rate; }, 0);
    // 期末配息率（以原始本金計）：各基金配息金額跟著單位數走，配息率以期末淨值計
    var yEnd = items.reduce(function (s, it, i) { return s + units[i] * ws[i][n - 1] * fs[i].rate; }, 0);
    return Object.assign({ name: pf.name, short: pf.name, cat: '投資組合', ccy: W.base, yld: yld, yldEnd: yEnd, harvestMoves: moves, isPf: true, items: items }, x);
  }

  var api = { prepare: prepare, weekly: weekly, fundFactors: fundFactors, portfolioFactors: portfolioFactors, shortName: shortName, category: category, ccy: ccy, normDate: normDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.F3D = api;
})(this);
