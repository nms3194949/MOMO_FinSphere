/* 走勢圖：共用組合圖卡、保單戰情室、再平衡圖卡共用。
   在登入後的瀏覽器裡，用淨值庫和實際配息紀錄把一組基金從 100 開始算到資料日，畫在貝萊德智慧數據 A6、安聯收益成長 AM 旁邊。
   算法跟試算表的「本金年化%」「含息報酬率%」同一套：美元計價、配息領出不加回、每滿一年調回比例；
   雙配照基準日輪流（下一檔基準日前第 3／4／5 個淨值日轉出，兩個淨值日後買進），6 種轉換時點取中位數；現金算在整張裡。
   檔案裡只有基金名稱和代號，沒有組合、客戶、淨值。組合由各頁面登入後讀到再傳進來。 */
(function () {
  'use strict';
  // 淨值庫欄名（去空白）、試算表上的簡稱、1＝台幣計價、配息紀錄代號、第一筆紀錄以前的基準日（負的＝遇假日往前找淨值日）、還沒有紀錄的月份照哪張日曆（數字＝2026 年 12 月那天）
  var FUNDS = [
    ["安聯收益成長基金-AMg7月收總收益類股(美元)","安聯收益成長AMg7",0,"tlzf9",14,"a"],
    ["安聯收益成長基金-AM穩定月收類股(美元)","安聯收益成長AM",0,"tlz64",14,"a"],
    ["貝萊德全球智慧數據股票入息基金A6美元(穩定配息)","貝萊德智慧數據A6",0,"shzt9",0,"b"],
    ["瀚亞多重收益優化組合基金B配息(美元)","瀚亞多重收益優化B",0,"accp138",0,"c"],
    ["瀚亞投資─全球價值股票基金Admc1(美元穩定月配)","",0,"iof70",0,"c"],
    ["摩根投資基金-JPM多重收益(美元對沖)-A股(穩定月配)","",0,"jfzn3",7,0],
    ["百達-Quest全球永續股票-R美元月配息","",0,"pic49",0,21],
    ["施羅德環球基金系列－環球收益成長(美元)A-月配固定2","",0,"pyzw3",25,15],
    ["摩根投資基金－歐洲策略股息基金-JPM歐洲策略股息(美元對沖)-A股(每月派息)","",0,"jfzd9",0,0],
    ["景順環球高評級企業債券基金E-穩定月配息股美元","景順環球高評級E",0,"ctzp0",0,"c"],
    ["富蘭克林坦伯頓全球投資系列穩定月收益基金美元A(Mdis)","",0,"flz92",31,"c"],
    ["瑞銀(盧森堡)全球收益股票基金(美元)(月配息)","瑞銀全球收益股票",0,"sbzf7",0,"a"],
    ["高盛基金III-高盛美國高股息基金X股美元(月配息)","",0,"anzd12",2,0],
    ["施羅德環球基金系列－環球股息基金(美元)AX-月配固定","",0,"pyzm8",25,15],
    ["施羅德環球基金系列－歐洲股息基金(美元避險)A-月配固定","",0,"pyzn5",25,15],
    ["聯博-全球多元收益基金AD月配級別美元","",0,"albg6",27,"b"],
    ["安本基金-前緣市場債券基金A月配息美元","",0,"anzk36",-31,"c"],
    ["鋒裕匯理基金策略收益債券A美元(穩定月配息)","",0,"pizo5",0,"c"],
    ["施羅德環球基金系列－環球非投資等級債券(美元)A1-月配固定","",0,"pyzi3",25,15],
    ["高盛環球非投資等級債券基金X股美元(月配息)","",0,"anz89",0,0],
    ["東方匯理基金新興市場債券A美元(穩定月配息)","東方匯理新興市場債A美元",0,"pizn8",0,"c"],
    ["富蘭克林坦伯頓全球投資系列－新興國家固定收益基金美元A(Mdis)股","",0,"flzb8",0,"c"],
    ["貝萊德世界科技基金A10美元(總報酬穩定配息)","",0,"shzv9",0,"b"],
    ["安聯歐洲高息股票基金-AM穩定月收類股(美元避險)","安聯歐洲高息AM",0,"tlz76",14,"a"],
    ["安聯全球收益成長基金-AMf2固定月配類股(美元)","安聯全球收益成長AMf2",0,"tlzm4",0,"a"],
    ["貝萊德環球資產配置基金A10美元(總報酬穩定配息)","",0,"shzw8",0,"b"],
    ["瀚亞環球智慧數據股息基金B類型-美元","瀚亞環球智慧數據股息B",0,"accp230",0,"c"],
    ["M&G入息基金A(美元避險月配)F","M&G入息F",0,"mmg55",-19,18],
    ["聯博多元資產收益組合基金-AI類型(美元)","",0,"acti71",0,"b"],
    ["聯博美國多重資產收益基金-AI類型(美元)","",0,"acti94",0,"b"],
    ["聯博美國成長入息基金-AI類型(美元)","聯博美國成長入息",0,"acti100",0,"b"],
    ["霸菱優先順位資產抵押債券基金-G類美元月配息型","",0,"plb04",-31,"c"],
    ["聯博-優化波動股票基金AD月配級別美元","",0,"albi2",0,0],
    ["聯博-國際醫療基金A股美元","聯博國際醫療",0,"",0,0],
    ["貝萊德世界健康科學基金A2美元","",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-生技領航基金美元A(acc)股","",0,"",0,0],
    ["百達-生物科技-R美元","",0,"",0,0],
    ["瑞銀(盧森堡)生化股票基金(美元)","",0,"",0,0],
    ["安聯全球生技趨勢基金-新臺幣","",1,"",0,0],
    ["貝萊德世界能源基金A2美元","貝萊德世界能源A2",0,"",0,0],
    ["施羅德環球基金系列－環球能源(美元)A1-累積","施羅德環球能源A1",0,"",0,0],
    ["貝萊德世界黃金基金A2美元","貝萊德世界黃金A2",0,"",0,0],
    ["安聯全球油礦金趨勢基金","",1,"",0,0],
    ["摩根基金-環球天然資源基金-JPM環球天然資源(美元)","",0,"",0,0],
    ["元大高科技基金","元大高科技",1,"",0,0],
    ["元大台灣高股息優質龍頭基金-新台幣A類型不配息","元大高股息",1,"",0,0],
    ["元大台灣加權股價指數基金-新台幣A類型","元大台灣加權指數",1,"",0,0],
    ["安聯台灣大壩基金-A類型-新臺幣","安聯台灣大壩",1,"",0,0],
    ["安聯台灣智慧基金","安聯台灣智慧",1,"",0,0],
    ["安聯台灣科技基金","安聯台灣科技",1,"",0,0],
    ["野村優質基金-累積類型新臺幣計價","野村優質",1,"",0,0],
    ["野村中小基金-累積類型","",1,"",0,0],
    ["統一奔騰基金","統一奔騰",1,"",0,0],
    ["路博邁台灣5G股票基金T累積級別(新臺幣)","",1,"",0,0],
    ["復華華人世紀基金","",1,"",0,0],
    ["貝萊德世界科技基金A2美元","",0,"",0,0],
    ["聯博-國際科技基金A股美元","聯博國際科技A",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-科技基金美元A(acc)股","",0,"",0,0],
    ["復華全球物聯網科技基金-美元","",0,"",0,0],
    ["瀚亞美國高科技基金A類型-新臺幣","",1,"",0,0],
    ["統一全球新科技基金(新台幣)","統一全球科技",1,"",0,0],
    ["安聯AI收益成長基金-AM穩定月收類股(美元)","安聯AI收益成長AM",0,"tlzl7",0,"a"],
    ["摩根士丹利美國增長基金A","",0,"",0,0],
    ["貝萊德全球智慧數據股票入息基金A2美元","貝萊德智慧數據A2",0,"",0,0],
    ["聯博-優化波動股票基金A級別美元","聯博優化波動",0,"",0,0],
    ["貝萊德世界金融基金A2美元","",0,"",0,0],
    ["貝萊德美國價值型基金A2美元","",0,"",0,0],
    ["貝萊德美國中型企業價值基金A2美元","",0,"",0,0],
    ["PIMCO美國股票增益基金-E級類別(累積股份)","PIMCO美國股票增益",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-全球基金美元A(acc)股","",0,"",0,0],
    ["聯博-全球價值型基金A股美元","聯博全球價值",0,"",0,0],
    ["瀚亞投資─全球價值股票基金A(美元)","瀚亞全球價值股票A",0,"",0,0],
    ["野村全球基礎建設大未來基金-美元","",0,"",0,0],
    ["野村全球基礎建設大未來基金-新臺幣","",1,"",0,0],
    ["百達-機器人科技-R美元","",0,"",0,0],
    ["百達-能源轉型-R美元","",0,"",0,0],
    ["百達-水資源-HR美元","",0,"",0,0],
    ["瀚亞投資-日本動力股票基金A(美元避險)","瀚亞日本動力",0,"",0,0],
    ["施羅德環球基金系列－日本股票(美元避險)A1-累積","",0,"",0,0],
    ["摩根基金-日本股票基金-JPM日本股票(美元對沖)-","",0,"",0,0],
    ["富達基金－日本價值基金(A股累計美元避險)","",0,"",0,0],
    ["野村基金(愛爾蘭系列)-日本策略價值基金(T美元避險類股)","",0,"",0,0],
    ["貝萊德日本特別時機基金HedgedA2美元","貝萊德日本特別時機",0,"",0,0],
    ["富達基金－歐洲基金(A股累計美元避險)","",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-互利歐洲基金美元A(acc)股","",0,"",0,0],
    ["百達-Quest全球永續股票-R美元(累積)","",0,"",0,0],
    ["施羅德環球基金系列－環球計量精選價值(美元)A1-累積","施羅德計量精選價值",0,"",0,0],
    ["安本基金-印度股票基金A累積美元","",0,"",0,0],
    ["宏利環球基金-印度股票基金AA股","",0,"",0,0],
    ["施羅德環球基金系列－印度優勢(美元)A-累積","",0,"",0,0],
    ["施羅德環球基金系列－拉丁美洲(美元)A1-累積","",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-穩定月收益基金美元A(acc)股","",0,"",0,0],
    ["安聯收益成長基金-AT(累積)","",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-美元短期票券基金美元A(acc)","",0,"",0,0],
    ["M&G入息基金A(美元避險)","",0,"",0,0],
    ["PIMCO總回報債券基金-E級類別(累積股份)","",0,"",0,0],
    ["PIMCO美國非投資等級債券基金-E級類別(累積股份)","",0,"",0,0],
    ["富蘭克林坦伯頓全球投資系列-公司債基金美元A(acc)股","",0,"",0,0],
    ["安聯歐洲高息股票基金-AMg穩定月收總收益類股(月配息)-美元避險","安聯歐洲高息AMg",0,"tlz89",0,"a"],
    ["聯博-美國成長基金A股美元(累積)","",0,"",0,0],
    ["安聯AI人工智慧基金-AT累積類股","",0,"",0,0],
    ["富達基金－永續發展全球存股優勢基金(A股C月配息美元避險)","富達永續全球存股優勢",0,"ftza54",0,"c"],
    ["聯博-房貸收益基金AA(穩定月配)級別美元","聯博房貸收益AA",0,"",0,0],
    ["聯博-美國成長基金AP(總報酬月配)級別美元","聯博美國成長AP",0,"",0,0],
    ["元大日本龍頭企業基金-A新臺幣","元大日本龍頭",1,"",0,0],
    ["群益華夏盛世基金","",1,"",0,0],
    ["復華全球物聯網科技基金-新臺幣","",1,"",0,0],
    ["路博邁台灣5G股票基金T月配級別(新臺幣)","",1,"",0,0]
  ];
  var DAY = 864e5, WS = [5, 3, 1], BENCH = [['貝萊德智慧數據A6', 'A6'], ['安聯收益成長AM', 'AM']];
  // 2026 年 12 月和 2027 年各月的配息基準日（投信公告，查詢日 2026-12-25；貝萊德、瑞銀的 2027 年是推估）。只用來決定最後一次轉換在哪天，配息紀錄進來就照紀錄
  var CAL = { a: [14, 14, 12, 12, 14, 14, 14, 14, 13, 14, 14, 12, 14], b: [30, 28, 25, 30, 29, 27, 29, 29, 30, 29, 28, 29, 30], c: [31, 29, 26, 31, 30, 31, 30, 30, 31, 30, 29, 30, 31] };
  var DB = '877412256', DIV = '428365034', FXG = '1303209094';
  var ENG = null, WAIT = null;

  function squash(s) { return String(s == null ? '' : s).split(/-\s*\(配現金\)|\(配現金\)|\(本基金|\(基金之|\(配息來源|\(本公司/)[0].replace(/[\s　]+/g, ''); }
  function day(v) {                                   // 日期 → 第幾天（只看年月日，不受時區影響）
    var s = String(v == null ? '' : v), m = /^Date\((\d+),(\d+),(\d+)/.exec(s);
    if (m) return Date.UTC(+m[1], +m[2], +m[3]) / DAY;
    m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/.exec(s);
    return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) / DAY : null;
  }
  function numOf(v) { if (v == null || v === '') return null; var n = typeof v === 'number' ? v : +String(v).replace(/,/g, ''); return isFinite(n) ? n : null; }
  function iso(d) { return new Date(d * DAY).toISOString().slice(0, 10); }
  function lower(a, x) { var l = 0, h = a.length; while (l < h) { var m = (l + h) >> 1; if (a[m] < x) l = m + 1; else h = m; } return l; }   // 第一個 >= x
  function upper(a, x) { var l = 0, h = a.length; while (l < h) { var m = (l + h) >> 1; if (a[m] <= x) l = m + 1; else h = m; } return l; }   // 第一個 > x
  function mid(a) { var b = a.slice().sort(function (p, q) { return p - q; }), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; }
  function eom(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }

  /** 淨值、配息、匯率 → 計算引擎；end＝資料日（跟試算表的數字同一天） */
  function engine(db, div, fx, end) {
    var FROM = Date.UTC(2021, 5, 1) / DAY, rows = db.rows.map(function (r) { return [day(r[0]), r]; }).filter(function (x) { return x[0] != null; }).sort(function (a, b) { return a[0] - b[0]; });
    var last = 0; rows.forEach(function (x) { if (x[1].some(function (v, i) { return i && numOf(v) != null; })) last = x[0]; });
    end = Math.min(end || last, last);
    var idx = rows.map(function (x) { return x[0]; }).filter(function (d) { return d >= FROM && d <= end; }), N = idx.length;
    var pos = {}; db.cols.forEach(function (c, i) { if (i) { var k = squash(c); if (!(k in pos)) pos[k] = i; } });
    var by = {}; FUNDS.forEach(function (f) { by[f[0]] = f; if (f[1]) by[f[1]] = f; });
    var fd = [], fv = []; fx.rows.map(function (r) { return [day(r[0]), numOf(r[1])]; }).filter(function (x) { return x[0] != null && x[1]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) { fd.push(x[0]); fv.push(x[1]); });
    var rate = idx.map(function (d) { var i = upper(fd, d) - 1; return i < 0 ? NaN : fv[i]; });
    var H = div.cols.map(function (c) { return String(c || '').trim(); }), at = function (n) { return H.findIndex(function (h) { return h.indexOf(n) === 0; }); };
    var cC = at('代號'), cB = at('配息基準日'), cE = at('除息日'), cA = at('每單位分配金額');
    if (cC < 0 || cB < 0 || cE < 0 || cA < 0) throw new Error('配息紀錄的欄名不對');
    var pays = {}; div.rows.forEach(function (r) {
      var c = String(r[cC] || '').trim().toLowerCase(), d = day(r[cB]), a = numOf(r[cA]); if (d == null) d = day(r[cE]);
      if (!c || d == null || !(a > 0)) return; var m = pays[c] || (pays[c] = {}); if (!(d in m)) m[d] = a;
    });
    var ed = [5, 4, 3, 2, 1].map(function (y) { var e = new Date(end * DAY); return lower(idx, Date.UTC(e.getUTCFullYear() - y, e.getUTCMonth(), Math.min(e.getUTCDate(), eom(e.getUTCFullYear() - y, e.getUTCMonth()))) / DAY); }).concat(N - 1);

    // 簡稱寫法不同（例：施羅德環球計量精選價值）：字依序出現在全名裡、級別代號一樣，而且只對到一檔才算
    function like(name) {
      var nm = function (x) { return squash(x).toLowerCase().replace(/環球基金系列|[()（）\-－─—–]/g, ''); }, a = nm(name), g = (a.match(/[a-z]+\d*$/) || [])[0];
      var L = FUNDS.filter(function (f) { var b = nm(f[0]), i = 0; for (var k = 0; k < b.length; k++) if (b[k] === a[i]) i++; return i === a.length && (!g || new RegExp('(^|[^a-z0-9])' + g + '($|[^a-z0-9])').test(b)); });
      return L.length === 1 ? L[0] : null;
    }
    var FC = {};
    function fund(name) {                              // 一檔基金：淨值日、補滿的淨值（美元）、配息
      var f = by[name] || by[squash(name)] || like(name); if (!f) throw new Error('「' + name + '」還沒設定，這組先畫不出來');
      if (FC[f[0]]) return FC[f[0]];
      var c = pos[f[0]]; if (c == null) throw new Error('淨值庫裡找不到「' + (f[1] || f[0]) + '」');
      var d = [], v = []; rows.forEach(function (x) { var n = numOf(x[1][c]); if (n != null) { d.push(x[0]); v.push(n); } });
      var nav = idx.map(function (t, i) { var k = upper(d, t) - 1; return k < 0 ? NaN : v[k] / (f[2] ? rate[i] : 1); });
      var m = f[3] ? pays[String(f[3]).toLowerCase()] || {} : {}, rec = Object.keys(m).map(Number).filter(function (t) { return t <= end; }).sort(function (a, b) { return a - b; });
      return FC[f[0]] = { name: f[1] || f[0], payer: !!f[3], pre: f[4], cal: f[5], d: d, nav: nav, rec: rec, amt: m, tw: !!f[2] };
    }
    function payDay(f) {                               // 每單位配息放在基準日那天（或之前最近的淨值日）
      if (f.pay) return f.pay; var s = f.pay = new Float64Array(N);
      f.rec.forEach(function (t) { var j = upper(idx, t) - 1; if (j >= 0) s[j] += f.amt[t] / (f.tw ? rate[j] : 1); }); return s;
    }
    // 基準日：有紀錄的照紀錄；第一筆以前、最後一筆以後照平常的日子推，只用來決定哪天轉換，不算配息
    function recDates(f) {
      if (f.rd) return f.rd; var o = f.rec.slice(), x = new Date(f.rec[0] * DAY), y, m, t, k;
      if (f.pre) for (k = 0; k < 60; k++) {
        t = new Date(Date.UTC(2021, (f.pre < 0 ? 6 : 7) + k, 1)); if (t.getTime() / DAY > f.rec[0] - 20) break;
        y = t.getUTCFullYear(); m = t.getUTCMonth(); t = Date.UTC(y, m, Math.min(Math.abs(f.pre), eom(y, m))) / DAY; if (f.pre < 0) t = f.d[upper(f.d, t) - 1]; if (t < f.rec[0]) o.push(t);
      }
      var L = f.rec.slice(-12).map(function (q) { return new Date(q * DAY); }), dd = L.map(function (q) { return q.getUTCDate(); }), md = Math.floor(mid(dd)), late = md >= 25;
      var back = Math.floor(mid(L.map(function (q) { return eom(q.getUTCFullYear(), q.getUTCMonth()) - q.getUTCDate(); }))); x = L[L.length - 1];
      for (k = 1; k < 4; k++) {
        t = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + k, 1)); y = t.getUTCFullYear(); m = t.getUTCMonth();
        var ym = (y - 2026) * 12 + m - 11, kd = typeof f.cal === 'number' ? (ym === 0 ? f.cal : 0) : f.cal ? CAL[f.cal][ym] : 0;
        if (kd) { o.push(Date.UTC(y, m, kd) / DAY); continue; }
        t = Date.UTC(y, m, late ? eom(y, m) - back : Math.min(md, eom(y, m))) / DAY; while ((t + 4) % 7 === 0 || (t + 4) % 7 === 6) t--; o.push(t);
      }
      return f.rd = o.sort(function (a, b) { return a - b; });
    }
    var RC = {};
    function rotate(a, b, k, so) {                     // 雙配：同一時間只拿一檔
      var key = [a.name, b.name, k, so].join('|'); if (RC[key]) return RC[key];
      var first = function (l, t, eq) { return l[eq ? lower(l, t) : upper(l, t)]; }, start = Date.UTC(2021, 8, 1) / DAY;
      var cur = a, oth = b, buy = first(a.d, start, true), rec = first(recDates(a), buy, true), seq = [];
      for (;;) {
        var nr = first(recDates(oth), rec, false); if (nr == null) { seq.push([cur, buy, null]); break; }
        var p = oth.d.slice(0, lower(oth.d, nr)), z = oth.d[oth.d.length - 1];
        if (nr > z) for (var q = z + 1; q < nr; q++) { var w = (q + 4) % 7, x = new Date(q * DAY); if (w && w < 6 && !(x.getUTCMonth() === 11 && x.getUTCDate() === 25)) p.push(q); }
        var si = lower(cur.d, p[p.length - k]) + so, s = cur.d[si];
        if (s == null || s > end) { seq.push([cur, buy, null]); break; }
        if (s <= buy) s = first(cur.d, buy, false);
        seq.push([cur, buy, s]); var nb = oth.d[upper(oth.d, s) + 1]; if (nb == null || nb > end) break;
        var h = cur; cur = oth; oth = h; buy = nb; rec = nr;
      }
      var V = new Float64Array(N).fill(NaN), P = new Float64Array(N), val = 1, pq = 0;
      seq.forEach(function (g, j) {
        var f = g[0], i0 = lower(idx, g[1]), i1 = g[2] == null ? N - 1 : lower(idx, g[2]), u = val / f.nav[i0], i;
        if (j) for (i = pq; i <= i0; i++) V[i] = val;
        for (i = i0; i <= i1; i++) V[i] = u * f.nav[i];
        val = u * f.nav[i1]; pq = i1;
        f.rec.forEach(function (t) { if (g[1] <= t && (g[2] == null || t < g[2])) P[upper(idx, t) - 1] += u * f.amt[t]; });
      });
      for (var i = pq; i < N; i++) if (isNaN(V[i])) V[i] = val;
      return RC[key] = [V, P];
    }
    // 配息紀錄缺漏：開始後 45 天內沒有、中間斷超過正常間隔 1.6 倍、或最後一筆太舊 → 含息不算
    function gap(f, W) {
      if (!f.payer) return ''; var s0 = idx[ed[5 - W]], d = f.rec.filter(function (t) { return t > s0 - 60; }); if (!d.length) return f.name + ' 沒有這段期間的配息紀錄';
      if (d[0] > s0 + 45) return f.name + ' 的配息紀錄從 ' + iso(d[0]) + ' 才有';
      var g = d.slice(1).map(function (t, i) { return t - d[i]; }), m = g.length ? mid(g) : 30;
      if (g.length > 2 && g.some(function (x) { return x > 1.6 * m + 5; })) return f.name + ' 的配息紀錄中間有缺';
      return end - d[d.length - 1] > Math.max(45, 1.6 * m + 5) ? f.name + ' 的配息紀錄只到 ' + iso(d[d.length - 1]) : '';
    }
    /** set：{ pair:[a,b], pw:兩檔合計%, w:{基金:%}, cash:% } → { d, p, t } 或 { no:原因 }；t 為 null 時 tno 是原因 */
    function run(set, W) {
      var E = ed.slice(5 - W), F = Object.keys(set.w || {}).map(function (n) { return [fund(n), set.w[n]]; }), pr = set.pair ? set.pair.map(fund) : [];
      var all = pr.concat(F.map(function (x) { return x[0]; })), sh = all.filter(function (f) { return isNaN(f.nav[E[0]]); });
      if (sh.length) return { no: sh.map(function (f) { return f.name + '（淨值從 ' + iso(f.d[0]) + ' 才有）'; }).join('、') };
      var legs = pr.length ? [3, 4, 5].reduce(function (o, k) { return o.concat([rotate(pr[0], pr[1], k, 0), rotate(pr[0], pr[1], k, 1)]); }, []) : [null];
      var tot = (pr.length ? set.pw : 0) + F.reduce(function (s, x) { return s + x[1]; }, 0) + (set.cash || 0), n = E[W] - E[0] + 1, PP = [], TT = [];
      legs.forEach(function (L) {
        var M = (L ? [[L[0], L[1], set.pw]] : []).concat(F.map(function (x) { return [x[0].nav, payDay(x[0]), x[1]]; })), c0 = (set.cash || 0) / tot, v = 1, c = 0, V = new Float64Array(n), T = new Float64Array(n); V[0] = T[0] = 1;
        for (var i = 0; i < W; i++) {
          var s = E[i], e = E[i + 1], u = M.map(function (m) { return v * m[2] / tot / m[0][s]; }), k0 = c0 * v;
          for (var j = s + 1; j <= e; j++) { var x = k0; for (var q = 0; q < M.length; q++) { x += u[q] * M[q][0][j]; c += u[q] * M[q][1][j]; } V[j - E[0]] = x; T[j - E[0]] = x + c; }
          v = V[e - E[0]];
        }
        PP.push(V); TT.push(T);
      });
      var med = function (A) { var o = new Array(n); for (var i = 0; i < n; i++) o[i] = 100 * (A.length > 1 ? mid(A.map(function (a) { return a[i]; })) : A[0][i]); return o; };
      var g = all.map(function (f) { return gap(f, W); }).filter(Boolean);
      return { d: idx.slice(E[0], E[W] + 1), p: med(PP), t: g.length ? null : med(TT), tno: g.join('、') };
    }
    return { run: run, end: end, last: last, bench: BENCH.map(function (b) { var w = {}; w[b[0]] = 100; return { n: b[1], r: WS.map(function (W) { return run({ w: w }, W); }) }; }) };
  }

  /** 「AMg7 ⇄ 瀚亞 56%\n能源 10%\n現金 5%」或 [[基金全名, %], …] → run 要的組合 */
  function parseSet(x, dual) {
    var s = { w: {}, cash: 0 }, add = function (n, w) { if (/^(現金|貨幣帳戶|新[臺台]幣貨幣帳戶)$/.test(n)) s.cash += w; else s.w[n] = (s.w[n] || 0) + w; };
    if (Array.isArray(x)) { x = x.slice(); if (dual) { s.pair = [x[0][0], x[1][0]]; s.pw = x[0][1] + x[1][1]; x = x.slice(2); } x.forEach(function (r) { add(r[0], r[1]); }); return s; }
    var bad = false; String(x || '').split('\n').forEach(function (l) {
      l = l.trim(); if (!l) return; var m = l.match(/^(.*?)\s*([\d.]+)\s*%/); if (!m) { bad = true; return; }
      var p = m[1].split('⇄').map(function (q) { return q.trim(); }); if (p.length === 2) { if (s.pair) bad = true; s.pair = p; s.pw = +m[2]; } else add(m[1].trim(), +m[2]);
    });
    return bad || (!s.pair && !Object.keys(s.w).length) ? null : s;
  }

  // ── 讀資料：開到有圖的地方才下載，同一頁只算一次引擎 ──
  function load() {
    if (ENG) return Promise.resolve(ENG);
    if (WAIT) return WAIT;
    var D = window.MOMO_DATA; if (!D) return Promise.reject(new Error('資料連線沒有載入'));
    var tab = function (g) { return D.call('sheet', { file: 'db', gid: g, headers: 1 }); };
    // 資料日跟「共用組合」分頁同一天，圖的終點才會等於試算表的數字
    var asof = D.call('sheet', { file: 'crm', sheet: '共用組合', headers: 1 }).then(function (j) {
      var i = j.cols.findIndex(function (c) { return /^資料日/.test(String(c || '').trim()); }), m = 0;
      if (i >= 0) j.rows.forEach(function (r) { var v = r[i], d = typeof v === 'number' ? Math.round(v - 25569) : day(v); if (d > m) m = d; }); return m || null;
    }).catch(function () { return null; });
    WAIT = Promise.all([tab(DB), tab(DIV), tab(FXG), asof]).then(function (a) { ENG = engine(a[0], a[1], a[2], a[3]); ENG.asof = a[3]; return ENG; });
    WAIT.catch(function () { WAIT = null; });
    return WAIT;
  }

  // ── 畫圖 ──
  var SPEC = {}, NO = 0, NS = 'http://www.w3.org/2000/svg';
  // 6 個顏色兩兩都分得開（色覺辨認障礙也驗過），全部畫連續實線。同一檔、同一組在三頁都用同一個顏色
  var BST = { A6: { n: '貝萊德 A6', c: '#992277', w: 1.9 }, AM: { n: '安聯收益成長 AM', c: '#00aaaa', w: 1.9 } };
  var COL = ['#0044dd', '#dd7700', '#cc77ff', '#006600'];   // 近5年組（共用組合也用這個）、近3年組、近1年組、自選組
  var CSS = '.mc{margin:8px 0 0;min-width:0}.mc p{margin:4px 0 0}.mc .mc-b{display:flex;gap:6px 12px;flex-wrap:wrap;align-items:center}.mc .mc-g{display:inline-flex;border:1px solid #d9cfb8;border-radius:10px;overflow:hidden}' +
    '.mc .mc-g button{font:inherit;font-size:13px;line-height:1.3;min-height:36px;padding:6px 12px;border:0;background:#fff;color:#44506a;cursor:pointer}.mc .mc-g button+button{border-left:1px solid #e4dccb}.mc .mc-g button[aria-pressed=true]{background:#0c152a;color:#fff;font-weight:700}' +
    '.mc svg{display:block;width:100%;margin-top:8px;touch-action:pan-y;cursor:crosshair}.mc svg:focus-visible,.mc button:focus-visible{outline:2px solid #a88a3d;outline-offset:2px}.mc text{font-size:11px;fill:#6b7388}' +
    '.mc .mc-d{font-size:12px;color:#6b7388;margin-top:2px}.mc .mc-t{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:2px}.mc .mc-t th{font-size:12px;font-weight:600;color:#6b7388;text-align:right;padding:2px 3px;white-space:nowrap}.mc .mc-t th:first-child{text-align:left;padding-left:0}' +
    '.mc .mc-t td{padding:3px;text-align:right;border:0;border-top:1px solid #e4dccb;white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:400;background:none;color:#0c152a}.mc .mc-t td:first-child{text-align:left;padding-left:0;white-space:normal}.mc .mc-t td.no{white-space:normal;text-align:left;font-size:12px;color:#6b7388}' +
    '.mc .mc-k{font:inherit;display:flex;align-items:center;gap:7px;width:100%;min-height:30px;padding:0;border:0;background:none;color:inherit;text-align:left;cursor:pointer}.mc .mc-k svg{width:24px;height:8px;margin:0;flex:none;cursor:inherit}.mc .mc-k[aria-pressed=false]{opacity:.4;text-decoration:line-through}' +
    '.mc .mc-n{font-size:12px;color:#6b7388;line-height:1.55}.mc .mc-w{font-size:12.5px;color:#a65a0c;line-height:1.55}#momo-src{display:none}';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /** 先放一個位置，頁面把 HTML 塞進去以後呼叫 mount()。
      spec.lines：[{ n:名稱, set:parseSet 的結果, main:主要的線, chk:{ p:[5,3,1 年本金年化%], t:[含息年化%] } }]，spec.note：補充說明 */
  function slot(spec) { var id = 'mc' + (++NO); SPEC[id] = spec; return '<div class="mc" id="' + id + '"><p class="mc-n">走勢圖讀取中…</p></div>'; }
  function mount(root) {
    if (!document.getElementById('mc-css')) { var st = document.createElement('style'); st.id = 'mc-css'; st.textContent = CSS; document.head.appendChild(st); }
    var L = [].slice.call((root || document).querySelectorAll('.mc[id]')).filter(function (e) { return SPEC[e.id]; }); if (!L.length) return;
    Object.keys(SPEC).forEach(function (k) { if (!document.getElementById(k)) delete SPEC[k]; });
    load().then(function (E) { L.forEach(function (el) { var s = SPEC[el.id]; if (!s || !el.isConnected) return; delete SPEC[el.id]; try { build(el, s, E); } catch (e) { fail(el, e); } }); }, function (e) { L.forEach(function (el) { delete SPEC[el.id]; fail(el, e); }); });
  }
  function fail(el, e) { el.innerHTML = '<p class="mc-w">走勢圖這次畫不出來：' + esc(e.message) + '。其他數字不受影響，按「重新整理」再試。</p>'; }

  function build(el, spec, E) {
    var S = { w: 0, t: false, off: {}, at: null }, lines = [], cache = {};
    spec.lines.forEach(function (l) {                  // 一樣的組合合成一條線
      var k = JSON.stringify(l.set), h = l.set && lines.find(function (x) { return x.k === k; });
      if (h) { h.n += '＝' + l.n; h.main = h.main || l.main; } else lines.push({ k: k, n: l.n, set: l.set, main: l.main, chk: l.chk, c: COL[l.c || 0], w: 1.9 });
    });
    lines.forEach(function (l) { if (l.main || lines.length === 1) l.w = 2.6; });
    E.bench.forEach(function (b) { lines.push(Object.assign({ bench: b }, BST[b.n])); });
    function get(l, i) {
      var k = lines.indexOf(l) + '|' + i; if (cache[k]) return cache[k]; var r;
      if (l.bench) r = l.bench.r[i]; else if (!l.set) r = { no: '組合看不懂，畫不出來' }; else try { r = E.run(l.set, WS[i]); } catch (e) { r = { no: e.message }; }
      return cache[k] = r;
    }
    var cagr = function (v, i) { return (Math.pow(v / 100, 1 / WS[i]) - 1) * 100; };
    // 先開有資料的最長期間
    while (S.w < 2 && !lines.some(function (l) { return !l.bench && !get(l, S.w).no; })) S.w++;
    el.innerHTML = '<div class="mc-b"><span class="mc-g" role="group" aria-label="期間">' + WS.map(function (y, i) { return '<button type="button" data-w="' + i + '">' + y + ' 年</button>'; }).join('') + '</span><span class="mc-g" role="group" aria-label="看哪個"><button type="button" data-t="0">本金</button><button type="button" data-t="1">含息</button></span></div><div class="mc-c"></div><div class="mc-d" aria-live="polite"></div><table class="mc-t"></table><div class="mc-f"></div>';
    var q = function (s) { return el.querySelector(s); }, G = null;

    function rows() {                                  // 圖例兼數字表：平常是終點，滑到哪天就是那天
      var i = S.w, at = S.at, end = at == null;
      q('.mc-d').textContent = end ? '終點 ' + iso(E.end) + '，起點都是 100' : iso(G.days[at]);
      q('.mc-t').innerHTML = '<thead><tr><th>' + (S.t ? '含息' : '本金') + '</th><th>' + (end ? '終點' : '那天') + '</th><th>' + (end ? '年化' : '跟起點比') + '</th></tr></thead><tbody>' + lines.map(function (l, k) {
        var r = get(l, i), v = r.no ? null : S.t ? r.t : r.p, key = '<button type="button" class="mc-k" data-k="' + k + '" aria-pressed="' + !S.off[k] + '"><svg viewBox="0 0 24 8" aria-hidden="true"><line x1="0" x2="24" y1="4" y2="4" stroke="' + l.c + '" stroke-width="' + (l.w + 1.4) + '"/></svg><span>' + (l.main ? '<b>' + esc(l.n) + '</b>' : esc(l.n)) + '</span></button>';
        if (!v) return '<tr><td>' + key + '</td><td class="no" colspan="2">' + (r.no ? '資料不足：' + esc(r.no) : '配息紀錄不足：' + esc(r.tno)) + '</td></tr>';
        var x = v[end ? v.length - 1 : Math.min(at, v.length - 1)], y = end ? cagr(x, i) : x - 100;
        return '<tr><td>' + key + '</td><td><b>' + x.toFixed(1) + '</b></td><td>' + (y > 0.05 ? '+' : '') + (Math.abs(y) < .05 ? 0 : y).toFixed(1) + '%</td></tr>';
      }).join('') + '</tbody>';
    }
    function draw() {
      var i = S.w, W = Math.max(260, Math.min(760, Math.round(q('.mc-c').clientWidth || 320))), H = W < 420 ? 190 : 230, L = 30, R = 8, T = 10, B = 20;
      var on = lines.map(function (l, k) { var r = get(l, i); return { l: l, v: S.off[k] || r.no ? null : S.t ? r.t : r.p, d: r.d }; }).filter(function (x) { return x.v; });
      var days = E.bench[0].r[i].d, n = days.length; G = { days: days, L: L, R: R, W: W, H: H, T: T, B: B, on: on };
      var lo = 100, hi = 100; on.forEach(function (x) { x.v.forEach(function (y) { if (y < lo) lo = y; if (y > hi) hi = y; }); });
      var pad = Math.max(1, (hi - lo) * .05); lo -= pad; hi += pad;
      var step = [2, 5, 10, 20, 25, 50, 100, 200].find(function (s) { return (hi - lo) / s <= 6; }) || 500;
      var X = G.X = function (j) { return L + j * (W - L - R) / (n - 1); }, Y = G.Y = function (v) { return T + (hi - v) * (H - T - B) / (hi - lo); }, s = '';
      for (var g = Math.ceil(lo / step) * step; g <= hi; g += step) if (g !== 100) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '" stroke="#ece5d6"/><text x="' + (L - 5) + '" y="' + (Y(g) + 4).toFixed(1) + '" text-anchor="end">' + g + '</text>';
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(100).toFixed(1) + '" y2="' + Y(100).toFixed(1) + '" stroke="#b9ae94"/><text x="' + (L - 5) + '" y="' + (Y(100) + 4).toFixed(1) + '" text-anchor="end" style="fill:#0c152a;font-weight:700">100</text>';
      var lastX = -99; days.forEach(function (d, j) {           // 時間刻度：5／3 年標年份，1 年標每 3 個月
        var a = new Date(d * DAY), b = j ? new Date(days[j - 1] * DAY) : null; if (!b || a.getUTCMonth() === b.getUTCMonth() || (WS[i] > 1 ? a.getUTCMonth() !== 0 : a.getUTCMonth() % 3)) return;
        var x = X(j); if (x - lastX < 34 || x > W - R - 14) return; lastX = x; var t = WS[i] > 1 || !a.getUTCMonth() ? a.getUTCFullYear() : (a.getUTCMonth() + 1) + ' 月';
        s += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 4) + '" stroke="#b9ae94"/><text x="' + x.toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle">' + t + '</text>';
      });
      var k = Math.max(1, Math.floor(n / Math.min(420, W)));
      on.slice().sort(function (a, b) { return (a.l.bench ? 0 : a.l.main ? 2 : 1) - (b.l.bench ? 0 : b.l.main ? 2 : 1); }).forEach(function (x) {
        var p = ''; x.v.forEach(function (y, j) { if (j % k === 0 || j === n - 1) p += (p ? 'L' : 'M') + X(j).toFixed(1) + ' ' + Y(y).toFixed(1); });
        s += '<path d="' + p + '" fill="none" stroke="' + x.l.c + '" stroke-width="' + x.l.w + '" stroke-linejoin="round" stroke-linecap="round"/>';
      });
      q('.mc-c').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc('近 ' + WS[i] + ' 年' + (S.t ? '含息' : '本金') + '走勢，起點 100。' + on.map(function (x) { return x.l.n + ' 終點 ' + x.v[x.v.length - 1].toFixed(1); }).join('，')) + '">' + s + '<g class="mc-x"></g></svg>';
      S.at = null; rows(); foot();
      [].forEach.call(el.querySelectorAll('[data-w]'), function (b) { b.setAttribute('aria-pressed', String(+b.dataset.w === i)); });
      [].forEach.call(el.querySelectorAll('[data-t]'), function (b) { b.setAttribute('aria-pressed', String((b.dataset.t === '1') === S.t)); });
    }
    function foot() {
      var i = S.w, bad = [], h = '';
      lines.forEach(function (l) {                     // 終點換成年化，要跟試算表同一個數字
        var c = l.chk && l.chk[S.t ? 't' : 'p'], r = l.bench ? null : get(l, i), v = r && !r.no && (S.t ? r.t : r.p); if (!c || c[i] == null || !v) return;
        var x = cagr(v[v.length - 1], i); if (Math.abs(x - c[i]) > .15) bad.push(l.n + ' 圖上年化 ' + x.toFixed(1) + '%，試算表 ' + c[i].toFixed(1) + '%');
      });
      if (bad.length) h += '<p class="mc-w">圖和試算表對不上：' + esc(bad.join('；')) + '。可能是組合剛改過，或淨值、配息補過資料，先以試算表為準。</p>';
      h += '<p class="mc-n">' + (S.t ? '含息：剩下的本金，加上到那天為止領到的配息，配息不滾入。' : '本金：配息領出不加回，看投入的 100 剩多少。') + '美元計價，每滿一年調回比例。點名稱可以隱藏那條線。' + (spec.note ? esc(spec.note) : '') + '</p>'; q('.mc-f').innerHTML = h;
    }
    function mark(j) {
      S.at = j; var x = G.X(j), g = el.querySelector('.mc-x');
      g.innerHTML = j == null ? '' : '<line x1="' + x + '" x2="' + x + '" y1="' + G.T + '" y2="' + (G.H - G.B) + '" stroke="#6b7388" stroke-width="1"/>' + G.on.map(function (o) { return '<circle cx="' + x + '" cy="' + G.Y(o.v[j]) + '" r="4" fill="' + o.l.c + '" stroke="#fffdf8" stroke-width="2"/>'; }).join(''); rows();
    }
    var C = q('.mc-c'), find = function (e) { var b = C.firstChild.getBoundingClientRect(), x = (e.clientX - b.left) * G.W / b.width; return Math.max(0, Math.min(G.days.length - 1, Math.round((x - G.L) / (G.W - G.L - G.R) * (G.days.length - 1)))); };
    C.addEventListener('pointermove', function (e) { mark(find(e)); }); C.addEventListener('pointerdown', function (e) { mark(find(e)); });
    C.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') mark(null); });
    C.addEventListener('focusout', function () { if (S.at != null) mark(null); });
    C.addEventListener('keydown', function (e) { var n = G.days.length, st = Math.max(1, Math.round(n / 60)), a = S.at == null ? n - 1 : S.at; if (e.key === 'ArrowLeft') a -= st; else if (e.key === 'ArrowRight') a += st; else if (e.key === 'Home') a = 0; else if (e.key === 'End') a = n - 1; else return; e.preventDefault(); mark(Math.max(0, Math.min(n - 1, a))); });
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var k = b.dataset.k;
      if (b.dataset.w) S.w = +b.dataset.w; else if (b.dataset.t) S.t = b.dataset.t === '1'; else if (k != null) S.off[k] = !S.off[k]; else return;
      draw(); if (k != null) { b = el.querySelector('[data-k="' + k + '"]'); if (b) b.focus({ preventScroll: true }); }
    });
    var w0 = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = C.clientWidth; if (w && Math.abs(w - w0) > 4) { w0 = w; draw(); } }).observe(C);
    w0 = C.clientWidth; draw();
  }

  window.MomoCurve = { engine: engine, parseSet: parseSet, slot: slot, mount: mount, reset: function () { ENG = WAIT = null; }, day: day, iso: iso };
})();
