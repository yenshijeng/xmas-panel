// 自動玩家：驗證時間預算。node sim/autoplay.js [每組次數=200]
// 玩家鎖定 N 位女主（所有組合都跑），看到 12/24 時有幾位走到階段 3（心動）以上。
const D = require('../js/data.js');
const { Game } = require('../js/engine.js');
const C = D.CFG;

function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

// 玩家類型：talk＝每次見面 AI 給的好感分佈（不含基本分）；opt＝事件選項；waste＝隨便晃掉一個時段的機率
const PROFILES = {
  '熟練': { talk: [3, 3, 3, 2], opt: 'best', waste: 0 },
  '一般': { talk: [1, 2, 2, 3, 3], opt: 'mixed', waste: 0.1 },
  '隨興': { talk: [0, 1, 2, 2, 3], opt: 'random', waste: 0.25 }
};

function need(g, id) {
  const h = g.s.h[id];
  if (h.broken || h.stage >= 3) return 0;
  if (h.stage <= 1) return Math.max(0, C.favorNeed.e2 - h.favor) + 25;
  return Math.max(0, C.favorNeed.e3 - h.favor);
}
function futureOpps(g, id) {   // 日期窗結束前她還有幾個時段遇得到
  let n = 0; const s = g.s;
  for (let d = s.day; d <= C.e3Window[1]; d++) for (let sl = 0; sl < 4; sl++) { if (d === s.day && sl <= s.slot) continue; if (g.whereIs(id, d, sl)) n++; }
  return n;
}

function playSlot(g, targets, prof, r) {
  const s = g.s;
  // 聖誕夜邀約與禮物（不花時段）
  if (g.inWindow(C.inviteWindow) && !s.xmas) {
    const c = targets.filter(id => s.h[id].stage >= 2 && !s.h[id].xmasCancelled).sort((a, b) => s.h[b].stage - s.h[a].stage || s.h[b].favor - s.h[a].favor)[0];
    if (c && (s.h[c].stage >= 3 || s.day === C.inviteWindow[1])) g.inviteXmas(c);
  }
  if (s.xmas && s.h[s.xmas].wishKnown) {
    const gid = Object.keys(D.GIFTS).find(k => D.GIFTS[k].wish === s.xmas);
    if (!s.gifts.includes(gid) && s.money >= D.GIFTS[gid].price) { g.goto('ryuko'); g.buy(gid); }
  }
  // 候選：有約 > 事件 > 需要好感的見面（先把快完成的線走完）
  let best = null;
  const appt = s.appts.find(a => a.day === s.day && a.slot === s.slot);
  if (!appt && r() < prof.waste) { g.rest(); return; }
  if (appt) best = { id: appt.id, score: 200 };
  else for (const id of targets) {
    const w = g.whereIs(id); if (!w) continue;
    const ev = g.nextEvent(id), h = s.h[id];
    let score;
    if (ev) score = ev === 'e3' ? 100 : ev === 'e2' ? 80 : 70;
    else if (h.stage === 0) continue;
    else { const n = need(g, id); score = n > 0 ? 60 - Math.min(n, 30) - futureOpps(g, id) * 0.3 : 2; if (h.lastBaseDay === s.day) score = Math.min(score, 12); }
    if (!best || score > best.score) best = { id, score };
  }
  const wantMoney = s.money < 22000 && targets.some(id => s.h[id].stage < 4);
  if (best && best.score >= 10) act(g, best.id, prof, r);
  else if (wantMoney && C.workSlots.includes(s.slot)) { g.goto(C.workPlace); g.work(); }
  else if (best) act(g, best.id, prof, r);
  else g.rest();

  // 約會：替需要好感的對象，把接下來沒人可找的時段補上
  for (const id of targets) {
    const h = s.h[id];
    if (h.stage !== 2 || need(g, id) <= 0 || s.appts.some(a => a.id === id)) continue;
    outer: for (let d = s.day; d <= Math.min(s.day + 4, C.finalDay - 1); d++) for (let sl = 0; sl < 4; sl++) {
      if (d === s.day && sl <= s.slot) continue;
      if (targets.some(t => g.whereIs(t, d, sl) && (need(g, t) > 0 || g.nextEvent(t, d, sl)))) continue;
      const place = s.money >= 18000 ? 'rink' : 'sakuramichi';
      if (g.book(id, d, sl, place).ok) break outer;
    }
  }
}
function act(g, id, prof, r) {
  const w = g.whereIs(id); g.goto(w.place);
  const res = g.approach(id); if (!res.ok) { g.rest(); return; }
  if (res.event) {
    const opts = res.event.options;
    let i = 0;
    if (prof.opt === 'random') i = Math.floor(r() * opts.length);
    else if (prof.opt === 'mixed') i = r() < 0.6 ? 0 : Math.min(1, opts.length - 1);
    g.choose(i);
  }
  const bonus = g.s.scene.cap === C.dateCapPaid ? 1 : 0;
  g.applyFavor(pick(r, prof.talk) + bonus);
}

function run(targets, prof, seed) {
  const g = new Game(D), r = rng(seed);
  while (!g.s.ended) { if (g.isFinalSlot()) { g.resolveXmas(); break; } playSlot(g, targets, prof, r); g.endSlot(); }
  const st = targets.map(id => g.s.h[id].stage);
  return { reached: st.filter(x => x >= 3).length, ended: g.s.ended.type, gift: g.s.ended.gift, stats: g.s.stats, money: g.s.money, stages: st, g };
}
function combos(arr, k) { if (k === 0) return [[]]; if (arr.length < k) return []; const [h, ...t] = arr; return combos(t, k - 1).map(c => [h, ...c]).concat(combos(t, k)); }

if (require.main === module) {
  const N = Number(process.argv[2]) || 200;
  console.log('每個組合跑 ' + N + ' 次。「達成數」＝到 12/24 時走到心動（階段 3）以上的人數。\n');
  for (const [pname, prof] of Object.entries(PROFILES)) {
    console.log('【' + pname + '玩家】');
    console.log('鎖定人數 | 平均達成 | 全數達成率 | 達成人數分佈(0..N) | E4結局率 | 平均打工/空過時段');
    for (let k = 1; k <= 6; k++) {
      const cs = combos(D.ORDER, k); let sum = 0, all = 0, e4 = 0, work = 0, rest = 0, cnt = 0; const dist = Array(k + 1).fill(0);
      cs.forEach((t, ci) => { for (let i = 0; i < N; i++) { const o = run(t, prof, 1000 * ci + i + k * 7919); sum += o.reached; dist[o.reached]++; if (o.reached === k) all++; if (o.ended === 'e4') e4++; work += o.stats.work; rest += o.stats.rest; cnt++; } });
      console.log('   ' + k + '     |  ' + (sum / cnt).toFixed(2) + '    |   ' + (100 * all / cnt).toFixed(0).padStart(3) + '%     | ' + dist.map(x => (100 * x / cnt).toFixed(0) + '%').join(' ') + ' | ' + (100 * e4 / cnt).toFixed(0) + '% | ' + (work / cnt).toFixed(1) + ' / ' + (rest / cnt).toFixed(1));
    }
    console.log('');
  }
  // 單人線：每位女主各自最快哪一天到階段 3
  console.log('【單人線】一般玩家只追一人：E2、E3 完成的平均日期，與 E3 達成率');
  for (const id of D.ORDER) {
    let e2 = 0, e3 = 0, ok = 0, n2 = 0;
    for (let i = 0; i < N; i++) { const o = run([id], PROFILES['一般'], 31 * i + 5); const ev = o.g.s.h[id].ev; if (ev.e2) { e2 += ev.e2.day; n2++; } if (ev.e3) { e3 += ev.e3.day; ok++; } }
    const lab = d => '12/' + (4 + Math.round(d));
    console.log('  ' + D.HEROINES[id].short.padEnd(2, '　') + '：E2 ' + (n2 ? lab(e2 / n2) : '—') + '、E3 ' + (ok ? lab(e3 / ok) : '—') + '、達成 ' + (100 * ok / N).toFixed(0) + '%');
  }
}
module.exports = { run, PROFILES };
