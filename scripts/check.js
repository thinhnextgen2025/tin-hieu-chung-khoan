// Kiểm tra nhanh: tải VN30, tính điểm, in bảng xếp hạng và kiểm chứng
const E = require("../engine.js");
(async () => {
  const syms = await E.getJSON(E.API.list("VN30")).catch(() => E.FALLBACK.VN30);
  const hist = {}; await E.pool(syms, 6, async s => { hist[s] = await E.fetchHist(s); });
  const bench = E.buildBench(await E.fetchHist("VN30"));
  const live = await E.fetchLive(syms), ratios = await E.fetchRatios(syms), bt = {};
  const rows = syms.map(s => E.scoreRow(s, hist[s], live[s], ratios[s], bench, bt)).filter(r => !r.err).sort((a, z) => z.score - a.score);
  console.log("Phiên:", JSON.stringify(E.session()), "| ngày dữ liệu cuối:", rows[0] && rows[0].b.t.at(-1), "| số mã:", rows.length);
  for (const r of rows) console.log(r.sym.padEnd(4), String(r.score).padStart(4), r.lab.t.padEnd(9), r.price, r.chg.toFixed(2) + "%", "RSI", r.rsi && r.rsi.toFixed(0), "| " + r.reasons.slice(0, 3).map(x => (x[0] > 0 ? "+" : "") + x[0] + " " + x[1]).join(" · "));
  let n = 0, w = 0, s = 0, b = 0;
  for (const r of rows) { const t = bt[r.sym]; n += t.n; w += t.win; s += (t.avg || 0) * t.n; b += t.base; }
  console.log(`Kiểm chứng: ${n} tín hiệu Mua, thắng ${(w / n * 100).toFixed(0)}%, TB 10 phiên ${(s / n).toFixed(2)}%, nền ${(b / rows.length).toFixed(2)}%`);
})().catch(e => { console.error(e); process.exit(1); });
