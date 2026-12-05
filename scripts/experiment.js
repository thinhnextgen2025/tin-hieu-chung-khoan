// Thử nghiệm: so sánh vài kiểu luật trên VN30, 2 năm, lợi nhuận 5/10/20 phiên sau
const E = require("../engine.js");
(async () => {
  const syms = E.FALLBACK.VN30;
  const hist = {}; await E.pool(syms, 6, async s => { hist[s] = await E.fetchHist(s, 900); });
  const bench = E.buildBench(await E.fetchHist("VN30", 900));
  const rules = {
    "Mọi ngày (nền)": () => true,
    "Điểm >= 15": c => c.s >= 15, "Điểm >= 30": c => c.s >= 30, "Điểm <= -15": c => c.s <= -15,
    "RSI<30 trong xu hướng dài tăng": c => c.I.rsi[c.i] < 30 && c.I.ma50[c.i] > c.I.ma200[c.i],
    "RSI<30 bất kỳ": c => c.I.rsi[c.i] < 30,
    "Xu hướng: giá>MA50>MA200": c => c.b.c[c.i] > c.I.ma50[c.i] && c.I.ma50[c.i] > c.I.ma200[c.i],
    "Xu hướng + TT tốt": c => c.b.c[c.i] > c.I.ma50[c.i] && c.I.ma50[c.i] > c.I.ma200[c.i] && c.mk,
    "Điểm >= 15 + TT tốt": c => c.s >= 15 && c.mk,
    "Vượt đỉnh 20 phiên + KL>1.5": c => c.i > 21 && c.b.c[c.i] > Math.max(...c.b.h.slice(c.i - 20, c.i)) && c.b.v[c.i] > 1.5 * c.I.vavg[c.i - 1],
    "Điểm <= -30 (bắt đáy)": c => c.s <= -30,
  };
  const H = [5, 10, 20], acc = {};
  for (const k in rules) acc[k] = H.map(() => ({n: 0, w: 0, s: 0}));
  for (const sym of syms) {
    const b = hist[sym]; if (!b) continue; const I = E.indicators(b);
    for (let i = 210; i < b.c.length - 20; i++) {
      const s = E.techScore(b, I, i, bench).score, bi = bench.idx[b.t[i]];
      const mk = bi != null && bench.c[bi] > bench.ma50[bi];
      const c = {b, I, i, s, mk};
      for (const k in rules) if (rules[k](c)) H.forEach((h, j) => { const f = (b.c[i + h] / b.c[i] - 1) * 100; const a = acc[k][j]; a.n++; a.s += f; if (f > 0) a.w++; });
    }
  }
  console.log("Từ", hist.FPT.t[210], "đến", hist.FPT.t.at(-21));
  for (const k in acc) console.log(k.padEnd(32), acc[k].map((a, j) => `${H[j]}p: n=${a.n} thắng ${(a.w / a.n * 100 || 0).toFixed(0)}% TB ${(a.s / a.n || 0).toFixed(2)}%`).join(" | "));
})();
