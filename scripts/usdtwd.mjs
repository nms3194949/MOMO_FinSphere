// ============================================================
// MOMO財商智庫｜美元兌台幣匯率  scripts/usdtwd.mjs
// 由 GitHub Actions（每日數據快照）執行：從 FRED DEXTAUS 補上 data/usdtwd.json 最後一天之後的匯率。
// 基金屬性立體圖（tools/fund-3d.html）換算台幣／美元計價用。
// 本機測試：FRED_API_KEY=你的金鑰 node scripts/usdtwd.mjs
// ============================================================
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/usdtwd.json');
const key = process.env.FRED_API_KEY;
if (!key) throw new Error('缺少環境變數 FRED_API_KEY');

const j = JSON.parse(await readFile(FILE, 'utf8'));
const last = j.d[j.d.length - 1][0];
const url = `https://api.stlouisfed.org/fred/series/observations?series_id=DEXTAUS&api_key=${key}&file_type=json&observation_start=${last}`;
const res = await fetch(url);
if (!res.ok) throw new Error('FRED ' + res.status);
const obs = (await res.json()).observations || [];
const add = obs.filter((o) => o.date > last && isFinite(parseFloat(o.value))).map((o) => [o.date, Math.round(parseFloat(o.value) * 1e4) / 1e4]);
if (!add.length) { console.log('匯率沒有新資料（最後一天 ' + last + '）'); process.exit(0); }
j.d.push(...add);
j.asof = j.d[j.d.length - 1][0];
await writeFile(FILE, JSON.stringify(j));
console.log('匯率補上 ' + add.length + ' 天，到 ' + j.asof);
