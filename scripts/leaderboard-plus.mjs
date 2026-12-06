// 基金龍虎榜（完整版）快照：從龍虎榜 GAS 抓 ?plus=1，存成 data/leaderboard-plus.json
// 網頁先讀這份靜態檔立即顯示，再向 GAS 要即時資料
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
const GAS = 'https://script.google.com/macros/s/AKfycbw1_KrYAH7Posl9hV4_i5zuSMBn8swxaREWUkKr5Uyaf1L9jYEl14QanTRp_4pkerUw/exec?plus=1';
const OUT = 'data/leaderboard-plus.json';
const res = await fetch(GAS, { redirect: 'follow' });
const d = await res.json();
// GAS 還沒加 plus 或分頁還沒產生：不覆蓋，沿用上一次
if (!d || !d.ok || !(d.full || []).length || !(d.dedupe || []).length) throw new Error('資料不完整，沿用上一次：' + JSON.stringify(d).slice(0, 200));
const keep = { asOf: d.asOf, dedupe: d.dedupe, catDedupe: d.catDedupe, full: d.full, chart: d.chart || null, trend: d.trend || [] };
const text = JSON.stringify(keep) + '\n';
const old = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
if (old && JSON.stringify({ ...JSON.parse(old), asOf: '' }) === JSON.stringify({ ...keep, asOf: '' })) console.log('龍虎榜資料沒有變動');
else { writeFileSync(OUT, text); console.log('已更新', OUT, d.full.length - 1, '列分布、', d.dedupe.length - 1, '檔上榜基金'); }
