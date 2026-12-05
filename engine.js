/* Bộ tính tín hiệu dùng chung cho web (trình duyệt) và bot giao dịch ảo (Node) */
(function () {
"use strict";
const API = {
  hist: (s, from, to) => `https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=${s}&from=${from}&to=${to}`,
  live: syms => `https://bgapidatafeed.vps.com.vn/getliststockdata/${syms.join(",")}`,
  list: name => `https://bgapidatafeed.vps.com.vn/getlistckindex/${name}`,
  index: () => `https://bgapidatafeed.vps.com.vn/getlistindexdetail/10,11,02,03`,
  ratios: syms => `https://api-finfo.vndirect.com.vn/v4/ratios/latest?filter=itemCode:51003,51006,51012,52002&where=code:${syms.join(",")}&order=reportDate&fields=code,itemCode,value`,
};
const FALLBACK = {
  VN30: "ACB BID BSR CTG FPT GAS GVR HDB HPG LPB MBB MCH MSN MWG SAB SHB SSB SSI STB TCB TCX VCB VHM VIB VIC VJC VNM VPB VPL VRE".split(" "),
  HNX30: "BVS CAP CEO DP3 DTD DVM DXP HUT IDC IDV L14 L18 LAS LHC MBS NDN NTP PLC PSD PVB PVC PVS SHS SLS TMB TNG TVD VC3 VCS VFS".split(" "),
};
const IDX_NAME = {"10":"VN-Index","11":"VN30","02":"HNX","03":"UPCoM"};

async function getJSON(url, timeout = 15000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try { const r = await fetch(url, {signal: ctl.signal, cache: "no-store"}); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({length: Math.min(n, items.length)}, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } }
  }));
  return out;
}
function vnNow() { // giờ Việt Nam
  const d = new Date(Date.now() + 7 * 3600e3);
  return {date: d.toISOString().slice(0, 10), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes()};
}
function session() {
  const n = vnNow();
  if (n.dow === 0 || n.dow === 6) return {open: false, label: "Cuối tuần, thị trường nghỉ"};
  if (n.min < 9 * 60) return {open: false, label: "Chưa mở cửa (9:00)"};
  if (n.min < 11 * 60 + 30) return {open: true, frac: (n.min - 540) / 255};
  if (n.min < 13 * 60) return {open: false, pause: true, label: "Nghỉ trưa (13:00 mở lại)", frac: 150 / 255};
  if (n.min <= 15 * 60 + 5) return {open: true, frac: Math.min(1, (150 + n.min - 780) / 255)};
  return {open: false, label: "Đã đóng cửa"};
}

/* ---------- indicators ---------- */
function sma(a, n) { const o = Array(a.length).fill(null); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function ema(a, n) { const o = Array(a.length).fill(null), k = 2 / (n + 1); let e = null; for (let i = 0; i < a.length; i++) { if (i === n - 1) { e = a.slice(0, n).reduce((x, y) => x + y, 0) / n; } else if (i >= n) e = a[i] * k + e * (1 - k); if (i >= n - 1) o[i] = e; } return o; }
function rsi(a, n = 14) {
  const o = Array(a.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < a.length; i++) {
    const d = a[i] - a[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  }
  return o;
}
function macd(a) {
  const e12 = ema(a, 12), e26 = ema(a, 26);
  const line = a.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
  const start = line.findIndex(x => x != null);
  const sig = Array(a.length).fill(null);
  if (start >= 0) { const e = ema(line.slice(start), 9); e.forEach((v, j) => sig[start + j] = v); }
  return {line, sig, hist: line.map((v, i) => v != null && sig[i] != null ? v - sig[i] : null)};
}
function atr(h, l, c, n = 14) {
  const tr = c.map((_, i) => i === 0 ? h[i] - l[i] : Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])));
  const o = Array(c.length).fill(null); let a = null;
  for (let i = 0; i < c.length; i++) { if (i === n - 1) a = tr.slice(0, n).reduce((x, y) => x + y, 0) / n; else if (i >= n) a = (a * (n - 1) + tr[i]) / n; if (i >= n - 1) o[i] = a; }
  return o;
}
function indicators(b) {
  const c = b.c;
  return {ma20: sma(c, 20), ma50: sma(c, 50), ma200: sma(c, 200), rsi: rsi(c), macd: macd(c), atr: atr(b.h, b.l, c), vavg: sma(b.v, 20)};
}

/* ---------- scoring ---------- */
// Điểm kỹ thuật tại ngày i (dùng cho cả hôm nay và kiểm chứng quá khứ)
function techScore(b, I, i, bench, volScale = 1) {
  const R = []; const c = b.c[i];
  const add = (p, t) => { if (p) R.push([p, t]); };
  const {ma20, ma50, ma200} = I;
  if (ma20[i] != null) add(c > ma20[i] ? 8 : -8, c > ma20[i] ? "Giá trên MA20" : "Giá dưới MA20");
  if (ma50[i] != null) add(ma20[i] > ma50[i] ? 8 : -8, ma20[i] > ma50[i] ? "MA20 trên MA50 (xu hướng ngắn tăng)" : "MA20 dưới MA50 (xu hướng ngắn giảm)");
  if (ma200[i] != null) add(ma50[i] > ma200[i] ? 9 : -9, ma50[i] > ma200[i] ? "MA50 trên MA200 (xu hướng dài tăng)" : "MA50 dưới MA200 (xu hướng dài giảm)");
  const h = I.macd.hist;
  if (h[i] != null && h[i - 1] != null) {
    const rising = h[i] > h[i - 1];
    let crossTxt = "";
    for (let k = 0; k < 3; k++) if (h[i - k - 1] != null && Math.sign(h[i - k]) !== Math.sign(h[i - k - 1])) { crossTxt = h[i] > 0 ? " (vừa cắt lên)" : " (vừa cắt xuống)"; break; }
    if (h[i] > 0) add(rising ? 15 : 5, (rising ? "MACD dương và đang mạnh lên" : "MACD dương nhưng yếu đi") + crossTxt);
    else add(rising ? -5 : -15, (rising ? "MACD âm nhưng đang hồi" : "MACD âm và yếu thêm") + crossTxt);
  }
  const r = I.rsi[i];
  if (r != null) {
    if (r > 75) add(-12, `RSI ${r.toFixed(0)}: quá mua, dễ điều chỉnh`);
    else if (r > 65) add(3, `RSI ${r.toFixed(0)}: mạnh, gần vùng quá mua`);
    else if (r >= 45) add(8, `RSI ${r.toFixed(0)}: động lượng khỏe`);
    else if (r < 30) add(8, `RSI ${r.toFixed(0)}: quá bán, có thể hồi`);
    else add(-4, `RSI ${r.toFixed(0)}: động lượng yếu`);
  }
  const va = I.vavg[i - 1], volr = va ? b.v[i] * volScale / va : null;
  const chg = (c / b.c[i - 1] - 1) * 100;
  if (volr != null && volr >= 1.5) {
    if (chg > 0.3) add(15, `Khối lượng gấp ${volr.toFixed(1)} lần TB, giá tăng: tiền vào`);
    else if (chg < -0.3) add(-15, `Khối lượng gấp ${volr.toFixed(1)} lần TB, giá giảm: bán mạnh`);
  }
  if (bench && i >= 20) {
    const bi = bench.idx[b.t[i]], bj = bench.idx[b.t[i - 20]];
    if (bi != null && bj != null) {
      const rs = ((c / b.c[i - 20]) - (bench.c[bi] / bench.c[bj])) * 100;
      if (rs > 3) add(10, `Mạnh hơn VN30 ${rs.toFixed(1)}% trong 20 phiên`);
      else if (rs < -3) add(-10, `Yếu hơn VN30 ${(-rs).toFixed(1)}% trong 20 phiên`);
    }
    if (bi != null && bench.ma50[bi] != null) add(bench.c[bi] > bench.ma50[bi] ? 5 : -5, bench.c[bi] > bench.ma50[bi] ? "Thị trường chung (VN30) trên MA50" : "Thị trường chung (VN30) dưới MA50");
  }
  if (i >= 21) {
    const hi = Math.max(...b.h.slice(i - 20, i)), lo = Math.min(...b.l.slice(i - 20, i));
    if (c > hi) add(10, "Vượt đỉnh 20 phiên");
    else if (c < lo) add(-10, "Thủng đáy 20 phiên");
  }
  return {score: R.reduce((s, x) => s + x[0], 0), reasons: R, volr, chg};
}
function label(score) {
  if (score >= 35) return {t: "Mua mạnh", k: "buy", i: "▲▲"};
  if (score >= 15) return {t: "Mua", k: "buy", i: "▲"};
  if (score > -15) return {t: "Theo dõi", k: "hold", i: "●"};
  if (score > -35) return {t: "Bán bớt", k: "sell", i: "▼"};
  return {t: "Bán", k: "sell", i: "▼▼"};
}
function backtest(b, I, bench) {
  const H = 10; let n = 0, win = 0, sum = 0, all = 0, allN = 0, sn = 0, swin = 0;
  const start = Math.max(60, b.c.length - 250 - H);
  for (let i = start; i < b.c.length - H; i++) {
    const s = techScore(b, I, i, bench).score, f = (b.c[i + H] / b.c[i] - 1) * 100;
    all += f; allN++;
    if (s >= 15) { n++; sum += f; if (f > 0) win++; }
    if (s <= -15) { sn++; if (f < 0) swin++; }
  }
  return {n, win, avg: n ? sum / n : null, base: allN ? all / allN : null, sn, swin};
}


function parseHist(d) {
  if (!d || !d.t || !d.t.length) return null;
  return {t: d.t.map(x => new Date(x * 1000).toISOString().slice(0, 10)), o: d.o, h: d.h, l: d.l, c: d.c, v: d.v};
}
async function fetchHist(sym, days = 420) {
  const to = Math.floor(Date.now() / 1000), from = to - 86400 * days;
  return parseHist(await getJSON(API.hist(sym, from, to)));
}
async function fetchLive(syms) {
  const out = {};
  for (let i = 0; i < syms.length; i += 50) {
    try { const d = await getJSON(API.live(syms.slice(i, i + 50)), 10000); d.forEach(x => out[x.sym] = x); } catch (e) {}
  }
  return out;
}
async function fetchRatios(syms) {
  const out = {};
  for (let i = 0; i < syms.length; i += 40) {
    try { const d = await getJSON(API.ratios(syms.slice(i, i + 40))); (d.data || []).forEach(x => { (out[x.code] ||= {})[x.itemCode] = x.value; }); } catch (e) {}
  }
  return out;
}
// Ghép giá trong phiên (VPS) vào lịch sử ngày (VNDirect)
function mergeLive(h, L) {
  if (!h) return null;
  const b = {t: [...h.t], o: [...h.o], h: [...h.h], l: [...h.l], c: [...h.c], v: [...h.v]};
  const n = vnNow(), ses = session();
  const tradingDay = n.dow > 0 && n.dow < 6 && n.min >= 9 * 60;
  if (L && L.lastPrice > 0 && tradingDay) {
    const bar = {o: +L.openPrice || L.lastPrice, h: +L.highPrice || L.lastPrice, l: +L.lowPrice || L.lastPrice, c: L.lastPrice, v: (L.lot || 0) * 10};
    const last = b.t.length - 1;
    if (b.t[last] === n.date) { for (const k of "ohlcv") b[k][last] = bar[k]; }
    else if (b.t[last] < n.date && Math.abs(L.r - b.c[last]) / b.c[last] < 0.02 && !(L.lastPrice === b.c[last] && bar.v === b.v[last])) { /* bỏ qua khi VPS vẫn là số phiên trước (ngày lễ) */ b.t.push(n.date); for (const k of "ohlcv") b[k].push(bar[k]); }
  }
  b.isToday = b.t[b.t.length - 1] === n.date && !!(ses.open || ses.pause);
  return b;
}
function buildBench(b) {
  if (!b) return null; const idx = {}; b.t.forEach((t, i) => idx[t] = i);
  return {c: b.c, ma50: sma(b.c, 50), idx, t: b.t};
}
// Chấm điểm 1 mã: h = lịch sử, L = giá VPS, f = chỉ số cơ bản, bench = VN30
function scoreRow(sym, h, L, f, bench, btCache) {
  const ses = session();
  const b = mergeLive(h, L); if (!b || b.c.length < 30) return {sym, err: true};
  const I = indicators(b), i = b.c.length - 1;
  const volScale = b.isToday && ses.frac ? 1 / Math.max(ses.frac, 0.12) : 1;
  const T = techScore(b, I, i, bench, volScale);
  const R = T.reasons;
  f = f || {};
  const pe = f["51006"], pb = f["51012"], roe = f["52002"];
  if (pe != null) {
    if (pe <= 0) R.push([-6, "Đang lỗ (P/E âm)"]);
    else if (pe < 12 && roe > 0.15) R.push([10, `P/E ${pe.toFixed(1)} thấp, ROE ${(roe * 100).toFixed(0)}% cao`]);
    else if (pe < 15 && roe > 0.12) R.push([5, `P/E ${pe.toFixed(1)} hợp lý, ROE ${(roe * 100).toFixed(0)}%`]);
    else if (pe > 25) R.push([-6, `P/E ${pe.toFixed(1)} cao`]);
  }
  let fnet = null;
  if (L && b.isToday) {
    const fv = (+L.fBVol || 0) - (+L.fSVolume || 0), tv = (L.lot || 0) * 10;
    if (tv > 0 && Math.abs(fv) / tv > 0.1) R.push([fv > 0 ? 5 : -5, fv > 0 ? "Khối ngoại mua ròng mạnh trong phiên" : "Khối ngoại bán ròng mạnh trong phiên"]);
    fnet = fv;
  }
  const score = Math.max(-100, Math.min(100, R.reduce((s, x) => s + x[0], 0)));
  R.sort((a, z) => Math.abs(z[0]) - Math.abs(a[0]));
  const price = b.c[i], prev = b.c[i - 1], atrv = I.atr[i];
  if (btCache && !btCache[sym]) btCache[sym] = backtest(b, I, bench);
  return {sym, b, I, price, chg: (price / prev - 1) * 100, prev, score, lab: label(score), reasons: R,
    rsi: I.rsi[i], volr: T.volr != null ? T.volr : null, pe, pb, roe, cap: f["51003"],
    stop: atrv ? price - 2 * atrv : null, atr: atrv, fnet, ceil: L && +L.c, floor: L && +L.f, ref: L && +L.r, isToday: b.isToday};
}

const Engine = {API, FALLBACK, IDX_NAME, getJSON, pool, vnNow, session, sma, ema, rsi, macd, atr, indicators, techScore, label, backtest,
  parseHist, fetchHist, fetchLive, fetchRatios, mergeLive, buildBench, scoreRow};
if (typeof module !== "undefined" && module.exports) module.exports = Engine; else globalThis.Engine = Engine;
})();
