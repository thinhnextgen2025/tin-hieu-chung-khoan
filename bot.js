/* Bot giao dịch ẢO (paper trading) theo tín hiệu của web.
 * Không kết nối tài khoản thật. Chạy bằng GitHub Actions mỗi ~15 phút trong giờ giao dịch.
 * Trạng thái lưu ở data/paper.json, trang paper.html đọc file này.
 * Chạy thử: node bot.js [--force]   (--force: bỏ qua kiểm tra giờ giao dịch, dùng để test)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("./engine.js");

const FILE = process.env.PAPER_FILE || path.join(__dirname, "data", "paper.json");
const FORCE = process.argv.includes("--force");
const DRY = process.argv.includes("--dry");

const RULES = {
  startCash: 100_000_000,   // vốn ảo 100 triệu
  universe: "VN30",
  buyFee: 0.0015,           // phí mua 0,15%
  sellFee: 0.0015,          // phí bán 0,15%
  sellTax: 0.001,           // thuế bán 0,1%
  slippage: 0.001,          // trượt giá 0,1% mỗi lệnh
  lot: 100,                 // lô chẵn 100 cp
  settleDays: 2,            // T+2: cổ phiếu mua về sau 2 ngày làm việc mới bán được
  buyScore: 30,             // điểm ≥ 30 mới mua
  sellScore: -15,           // điểm ≤ −15 thì bán
  maxPos: 5,                // tối đa 5 mã khi thị trường tốt
  maxPosWeak: 3,            // tối đa 3 mã khi VN30 dưới MA50
  posWeight: 0.2,           // mỗi mã tối đa 20% tài sản
  stopAtr: 2,               // cắt lỗ ban đầu = giá mua − 2 ATR
  trailAtr: 2.5,            // cắt lỗ dời lên = đỉnh từ lúc mua − 2,5 ATR
  maxChgToBuy: 5,           // không mua đuổi mã đã tăng > 5% trong phiên
  tradeFrom: 9 * 60 + 15,   // chỉ đặt lệnh 9:15–14:30 (tránh ATO/ATC)
  tradeTo: 14 * 60 + 30,
};

const r0 = x => Math.round(x);
function bizDaysBetween(a, b) { // số ngày làm việc từ a đến b (không tính a)
  let n = 0; const d = new Date(a + "T00:00:00Z"), e = new Date(b + "T00:00:00Z");
  while (d < e) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}
function load() {
  if (fs.existsSync(FILE)) return JSON.parse(fs.readFileSync(FILE, "utf8"));
  return {rules: RULES, cash: RULES.startCash, created: new Date().toISOString(), positions: {}, trades: [], intraday: [], daily: [],
    baseVnindex: null, startDate: null, cooldown: {}, signals: [], log: []};
}
function save(st) {
  fs.mkdirSync(path.dirname(FILE), {recursive: true});
  fs.writeFileSync(FILE, JSON.stringify(st, null, 1));
}

async function main() {
  const st = load();
  st.rules = RULES;
  const now = E.vnNow(), ses = E.session();
  const stamp = new Date().toISOString();
  const isWeekday = now.dow > 0 && now.dow < 6;
  if (!FORCE && (!isWeekday || now.min < 9 * 60)) { console.log("Ngoài giờ giao dịch, bỏ qua."); return; }

  // ---- dữ liệu
  let syms;
  try { syms = await E.getJSON(E.API.list(RULES.universe)); } catch (e) { syms = E.FALLBACK.VN30; }
  const held = Object.keys(st.positions);
  syms = [...new Set([...syms, ...held])];
  const hist = {};
  await E.pool(syms, 6, async s => { hist[s] = await E.fetchHist(s); });
  const benchH = await E.fetchHist("VN30").catch(() => null);
  const bench = E.buildBench(benchH);
  const live = await E.fetchLive(syms);
  const ratios = await E.fetchRatios(syms);
  let vnindex = null;
  try { const ix = await E.getJSON(E.API.index()); const v = ix.find(x => x.mc === "10"); vnindex = v && v.cIndex; } catch (e) {}
  if (!Object.keys(live).length) throw new Error("Không lấy được giá trong phiên (VPS)");

  const rows = {};
  for (const s of syms) { const r = E.scoreRow(s, hist[s], live[s], ratios[s], bench, null); if (!r.err) rows[s] = r; }
  const priceVnd = s => r0(rows[s].price * 1000);

  const tradeWindow = FORCE || (ses.open && now.min >= RULES.tradeFrom && now.min <= RULES.tradeTo);
  if (st.startDate == null && tradeWindow) { st.startDate = now.date; st.baseVnindex = vnindex; }
  const events = [];

  // ---- cập nhật vị thế, BÁN trước
  for (const [s, p] of Object.entries(st.positions)) {
    const r = rows[s]; if (!r) continue;
    const px = r.price;
    p.last = px; p.lastScore = r.score;
    p.peak = Math.max(p.peak || px, px);
    if (r.atr) p.stop = Math.max(p.stop, +(p.peak - RULES.trailAtr * r.atr).toFixed(2));
    if (!tradeWindow) continue;
    const sellable = p.buys.filter(b => bizDaysBetween(b.date, now.date) >= RULES.settleDays).reduce((a, b) => a + b.qty, 0);
    let reason = null;
    if (px <= p.stop) reason = `Chạm cắt lỗ ${p.stop.toFixed(2)}`;
    else if (r.score <= RULES.sellScore) reason = `Tín hiệu Bán (${r.score} điểm): ${r.reasons.filter(x => x[0] < 0).slice(0, 2).map(x => x[1]).join("; ")}`;
    if (!reason) continue;
    if (sellable <= 0) { events.push(`${s}: muốn bán (${reason}) nhưng hàng chưa về (T+2)`); continue; }
    if (r.floor && px <= r.floor) { events.push(`${s}: giá sàn, chưa bán được`); continue; }
    const fill = px * 1000 * (1 - RULES.slippage);
    const value = fill * sellable, fee = value * RULES.sellFee, tax = value * RULES.sellTax;
    const proceeds = value - fee - tax, cost = p.avgCost * sellable;
    st.cash += proceeds;
    st.trades.push({time: stamp, date: now.date, sym: s, side: "BÁN", qty: sellable, price: r0(fill), fee: r0(fee), tax: r0(tax), value: r0(value),
      pnl: r0(proceeds - cost), pnlPct: +((proceeds / cost - 1) * 100).toFixed(2), score: r.score, reason});
    // trừ dần các lần mua đã về
    let left = sellable;
    p.buys = p.buys.map(b => { if (left > 0 && bizDaysBetween(b.date, now.date) >= RULES.settleDays) { const k = Math.min(left, b.qty); left -= k; return {...b, qty: b.qty - k}; } return b; }).filter(b => b.qty > 0);
    p.qty -= sellable;
    if (p.qty <= 0) delete st.positions[s];
    st.cooldown[s] = now.date;
    events.push(`BÁN ${sellable} ${s} giá ${r0(fill).toLocaleString("vi-VN")}: ${reason}`);
  }

  // ---- MUA
  const equityNow = () => st.cash + Object.entries(st.positions).reduce((a, [s, p]) => a + p.qty * (p.last || p.avgCost / 1000) * 1000, 0);
  const marketOk = bench && bench.c[bench.c.length - 1] > bench.ma50[bench.ma50.length - 1];
  const maxPos = marketOk ? RULES.maxPos : RULES.maxPosWeak;
  if (tradeWindow) {
    const cands = Object.values(rows)
      .filter(r => r.score >= RULES.buyScore && !st.positions[r.sym] && st.cooldown[r.sym] !== now.date && syms.includes(r.sym))
      .sort((a, z) => z.score - a.score);
    for (const r of cands) {
      if (Object.keys(st.positions).length >= maxPos) break;
      if (r.ceil && r.price >= r.ceil) { events.push(`${r.sym}: giá trần, không mua được`); continue; }
      if (r.chg > RULES.maxChgToBuy) { events.push(`${r.sym}: đã tăng ${r.chg.toFixed(1)}% trong phiên, không mua đuổi`); continue; }
      const fill = r.price * 1000 * (1 + RULES.slippage);
      const budget = Math.min(equityNow() * RULES.posWeight, st.cash);
      const qty = Math.floor(budget / (fill * (1 + RULES.buyFee)) / RULES.lot) * RULES.lot;
      if (qty < RULES.lot) { events.push(`${r.sym}: không đủ tiền mua 1 lô`); break; }
      const value = fill * qty, fee = value * RULES.buyFee;
      st.cash -= value + fee;
      const stop = r.atr ? +(r.price - RULES.stopAtr * r.atr).toFixed(2) : +(r.price * 0.93).toFixed(2);
      st.positions[r.sym] = {qty, avgCost: (value + fee) / qty, buys: [{date: now.date, qty}], entryDate: now.date, entryPrice: r0(fill),
        entryScore: r.score, stop, peak: r.price, last: r.price, lastScore: r.score};
      const why = r.reasons.filter(x => x[0] > 0).slice(0, 3).map(x => x[1]).join("; ");
      st.trades.push({time: stamp, date: now.date, sym: r.sym, side: "MUA", qty, price: r0(fill), fee: r0(fee), tax: 0, value: r0(value), pnl: null, score: r.score, reason: `${r.score} điểm: ${why}`});
      events.push(`MUA ${qty} ${r.sym} giá ${r0(fill).toLocaleString("vi-VN")} (${r.score} điểm)`);
    }
  }

  // ---- ghi nhận tài sản
  const eq = r0(equityNow());
  if (st.startDate) {
    st.intraday = (st.intraday || []).filter(x => x.date === now.date);
    st.intraday.push({time: stamp, date: now.date, equity: eq, vnindex});
    const d = st.daily.find(x => x.date === now.date);
    if (d) Object.assign(d, {equity: eq, vnindex, cash: r0(st.cash)}); else st.daily.push({date: now.date, equity: eq, vnindex, cash: r0(st.cash)});
  }
  st.marketOk = marketOk;
  st.signals = Object.values(rows).sort((a, z) => z.score - a.score).map(r => ({sym: r.sym, score: r.score, lab: r.lab.t, price: r.price, chg: +r.chg.toFixed(2)}));
  st.lastRun = stamp;
  st.equity = eq;
  st.log = [...(st.log || []), ...events.map(e => ({time: stamp, msg: e}))].slice(-300);
  for (const k of Object.keys(st.cooldown)) if (st.cooldown[k] !== now.date) delete st.cooldown[k];
  console.log(`${stamp} tài sản ${eq.toLocaleString("vi-VN")} đ, tiền ${r0(st.cash).toLocaleString("vi-VN")} đ, ${Object.keys(st.positions).length} mã`);
  events.forEach(e => console.log(" -", e));
  if (!DRY) save(st);
}
main().catch(e => { console.error(e); process.exit(1); });
