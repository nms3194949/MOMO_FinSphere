// 配息入帳紀錄快照：從 GAS 抓最新資料，存成 assets/dividend-news.json
// 首頁先讀這份靜態檔（立即顯示），再向 GAS 要即時資料
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const GAS = 'https://script.google.com/macros/s/AKfycbwZigk7WKYouppEKrx6sAS6sepldPt4qnNHGj4JOaizocceyJ5HR9cV78sW0Db5vTBf4w/exec?api=getDividendNews';
const OUT = 'assets/dividend-news.json';

const res = await fetch(GAS, { redirect: 'follow' });
const data = await res.json();
if (!data || !data.success) throw new Error('GAS 沒有回傳資料：' + JSON.stringify(data).slice(0, 200));
// 只留首頁要顯示的欄位（不含年化配息率、年均成長率）
const items = (data.items || []).filter((it) => /^\d{2}\/\d{2}$/.test(it.date) && Number(it.amount) > 0);
// 資料看起來不對（例如 Sheet 正在改格式）就不覆蓋，沿用上一次的快照
if (!/月$/.test(String(data.month || '')) || !items.length || items.length < (data.items || []).length)
  throw new Error('資料格式不對，沿用上一次的快照：' + JSON.stringify(data).slice(0, 200));
const keep = { success: true, month: data.month, items: items.map((it) => ({ date: it.date, amount: Number(it.amount) })),
  total: data.total, ytdTotal: data.ytdTotal, year: data.year };
const text = JSON.stringify(keep, null, 1) + '\n';
if (existsSync(OUT) && readFileSync(OUT, 'utf8') === text) console.log('配息資料沒有變動');
else { writeFileSync(OUT, text); console.log('已更新', OUT, keep.month, keep.items.length, '筆'); }
