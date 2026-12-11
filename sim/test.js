// 引擎單元測試：node sim/test.js
const assert = require('assert');
const D = require('../js/data.js');
const { Game, parseReply } = require('../js/engine.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('  ✓ ' + name); }
function skipTo(g, day, slot) { while (g.s.day < day || (g.s.day === day && g.s.slot < slot)) { const r = g.endSlot(); assert(r.ok, JSON.stringify(r)); } }
function meet(g, id, favor) { const w = g.whereIs(id); assert(w, id + ' 不在'); g.goto(w.place); const r = g.approach(id); assert(r.ok, JSON.stringify(r)); if (r.event) g.choose(0); if (favor) g.applyFavor(favor); return r; }

t('日曆：12/4 五、12/24 四、週末判定', () => {
  const g = new Game(D);
  assert.strictEqual(g.dateLabel(0), '12/4（五）');
  assert.strictEqual(g.dateLabel(20), '12/24（四）');
  assert.strictEqual(g.dayType(1), 'we'); assert.strictEqual(g.dayType(2), 'we'); assert.strictEqual(g.dayType(3), 'wd');
});
t('行程：公休、單雙週、解鎖', () => {
  const g = new Game(D);
  assert.strictEqual(g.whereIs('kaoru', 0, 0).place, 'faculty');
  assert.strictEqual(g.whereIs('kaoru', 1, 1).place, 'sakuramichi');   // 12/5 單週
  assert.strictEqual(g.whereIs('kaoru', 8, 1).place, 'shiori');        // 12/12 雙週
  assert.strictEqual(g.whereIs('kaoru', 15, 1).place, 'sakuramichi');  // 12/19
  assert.strictEqual(g.whereIs('akari', 5, 1), null);                  // 12/9 週三公休
  assert.strictEqual(g.whereIs('rei', 3, 2), null);                    // 12/7 週一公休
  assert.strictEqual(g.whereIs('rei', 4, 3), null);                    // 深夜未解鎖
  g.s.h.rei.ev.e2 = {}; assert.strictEqual(g.whereIs('rei', 4, 3).place, 'meirou');
});
t('E1：陌生人只能在初遇地點搭話', () => {
  const g = new Game(D);
  skipTo(g, 0, 1); g.goto('studentcenter');
  assert.strictEqual(g.approach('kaoru').reason, 'stranger');
  const g2 = new Game(D); g2.goto('faculty');
  const r = g2.approach('kaoru'); assert.strictEqual(r.scene.ev, 'e1');
  assert.strictEqual(g2.endSlot().reason, 'choice');
  g2.choose(0); assert.strictEqual(g2.s.h.kaoru.stage, 1); assert.strictEqual(g2.s.h.kaoru.favor, 8);
});
t('基本分 +2（每人每天一次）、AI 上限 +3、下限 −10、一時段一件事', () => {
  const g = new Game(D); meet(g, 'kaoru'); g.endSlot();          // E1：8 分，事件時段不給基本分
  assert.strictEqual(g.s.h.kaoru.favor, 8);
  meet(g, 'kaoru'); assert.strictEqual(g.s.h.kaoru.favor, 8);    // 同一天第二次見面：沒有基本分
  g.endSlot(); g.endSlot(); g.endSlot(); g.endSlot();            // 12/5 下午
  meet(g, 'kaoru'); assert.strictEqual(g.s.h.kaoru.favor, 10);   // 隔天：基本分 +2
  assert.strictEqual(g.applyFavor(2), 2); assert.strictEqual(g.applyFavor(4), 1); assert.strictEqual(g.applyFavor(3), 0);
  assert.strictEqual(g.applyFavor(-30), -13);   // 從 +3 掉到 −10
  assert.strictEqual(g.rest().reason, 'acted');
  g.endSlot(); assert.strictEqual(g.s.slot, 2);
});
t('E2 要好感 25，完成後解鎖約會與願望', () => {
  const g = new Game(D); meet(g, 'kaoru', 3); g.endSlot();
  assert.strictEqual(g.nextEvent('kaoru'), null);
  g.s.h.kaoru.favor = 25; assert.strictEqual(g.nextEvent('kaoru'), 'e2');
  assert.strictEqual(g.canBook('kaoru', 1, 0, 'sakuramichi').reason, 'stage');
  meet(g, 'kaoru'); assert.strictEqual(g.s.h.kaoru.stage, 2); assert(g.s.h.kaoru.wishKnown);
  assert(g.canBook('kaoru', 1, 0, 'sakuramichi').ok);
});
t('約會：扣錢、約會服、上限 8、冷卻、爽約 −15', () => {
  const g = new Game(D); g.s.h.kaoru.stage = 2; g.s.h.kaoru.favor = 40;
  assert(g.book('kaoru', 0, 2, 'rink').ok); assert.strictEqual(g.s.money, 17000);
  assert.strictEqual(g.book('kaoru', 3, 2, 'rink').reason, 'pending');
  skipTo(g, 0, 2);
  const w = g.whereIs('kaoru'); assert.strictEqual(w.place, 'rink'); assert.strictEqual(w.outfit, 'date');
  g.goto('rink'); g.approach('kaoru'); assert.strictEqual(g.s.h.kaoru.favor, 44); assert.strictEqual(g.applyFavor(20), 4); g.endSlot();
  assert.strictEqual(g.canBook('kaoru', 1, 2, 'sakuramichi').reason, 'cooldown');
  assert(g.book('kaoru', 2, 2, 'sakuramichi').ok);
  skipTo(g, 3, 0); assert.strictEqual(g.s.h.kaoru.favor, 48 - 15);
  assert(g.takeNotices().some(x => x.type === 'noshow'));
});
t('E3：日期窗、特別出現、錯過斷線', () => {
  const g = new Game(D); g.s.h.yukino.stage = 2; g.s.h.yukino.favor = 70;
  skipTo(g, 9, 3); assert.strictEqual(g.whereIs('yukino'), null);
  skipTo(g, 10, 3); assert.strictEqual(g.whereIs('yukino').via, 'event');
  assert(g.takeNotices().some(x => x.type === 'lure' && x.id === 'yukino'));
  assert.strictEqual(g.nextEvent('yukino'), 'e3');
  meet(g, 'yukino'); assert.strictEqual(g.s.h.yukino.stage, 3);
  const g2 = new Game(D); g2.s.h.kaho.stage = 2; g2.s.h.kaho.favor = 70;
  skipTo(g2, 18, 0); assert(g2.s.h.kaho.broken); assert.strictEqual(g2.nextEvent('kaho', 18, 3), null);
  const g3 = new Game(D); g3.s.h.chiaki.stage = 2; g3.s.h.chiaki.favor = 70;
  assert.strictEqual(g3.whereIs('chiaki', 10, 3).place, 'station');   // 平日深夜改在公司
  assert.strictEqual(g3.whereIs('chiaki', 15, 3).place, 'corridor');  // 12/19 週六深夜照常在陽台
});
t('聖誕夜：邀約窗、階段 2 答應、E4／普通／獨自', () => {
  const g = new Game(D); g.s.h.rei.stage = 3; g.s.h.akari.stage = 1; g.s.h.rei.wishKnown = true;
  assert.strictEqual(g.inviteXmas('rei').reason, 'window');
  skipTo(g, 17, 0);
  assert.strictEqual(g.inviteXmas('akari').accepted, false);
  assert.strictEqual(g.inviteXmas('rei').accepted, true);
  g.goto('ryuko'); g.s.money = 20000; assert(g.buy('pen').ok);
  skipTo(g, 20, 2); assert.strictEqual(g.whereIs('rei').place, 'meirou'); assert.strictEqual(g.whereIs('akari'), null);
  const r = g.endSlot(); assert.strictEqual(r.ended.type, 'e4'); assert.strictEqual(r.ended.gift, 'wish'); assert.strictEqual(g.s.h.rei.stage, 4);
  const g2 = new Game(D); skipTo(g2, 20, 2); assert.strictEqual(g2.resolveXmas().ended.type, 'solo');
  const g3 = new Game(D); g3.s.h.kaho.stage = 2; skipTo(g3, 18, 0); g3.inviteXmas('kaho'); skipTo(g3, 20, 2);
  assert.strictEqual(g3.resolveXmas().ended.type, 'date');
});
t('行程可見度：今天看得到認識的人，之後只看得到已知', () => {
  const g = new Game(D);
  assert.strictEqual(g.scheduleView(0).akari[1].state, 'unknown');
  skipTo(g, 0, 1); meet(g, 'akari');
  assert.strictEqual(g.scheduleView(0).akari[2].state, 'here');
  assert.strictEqual(g.scheduleView(3).akari[1].state, 'here');      // 她說過平日下午在店裡
  assert.strictEqual(g.scheduleView(1).akari[0].state, 'unknown');   // 週末上午去百貨還不知道
  assert.strictEqual(g.mapView().rink.unknown, 1);                   // 沒見過的夏帆只算「？」
});
t('存檔讀檔', () => {
  const g = new Game(D); meet(g, 'kaoru', 3); g.endSlot();
  const g2 = new Game(D, g.serialize());
  assert.deepStrictEqual(g2.s, g.s);
});
t('標頭與回覆解析', () => {
  const g = new Game(D); meet(g, 'kaoru');
  const h = g.buildHeader(); assert(/^\[\[TJS\]\]\{.*\}\[\[\/TJS\]\]\n（照格式回覆：[^）]*）$/.test(h), h);
  assert(h.includes('只演神崎薰一人') && h.includes('【薰:表情】') && h.includes('id 填 kaoru'));
  const o = JSON.parse(h.slice(7, h.indexOf('[[/TJS]]'))); assert.strictEqual(o['發送號'], 1); assert(o['時段'].includes('本時段鎖定'));
  assert(o['對象']['關係階段'].startsWith('1 認識'));
  const reply = '她抬起頭。\n【薰:smile】「你也來太早了吧。」\n【神崎薰：angry】「……幹嘛。」\n\n```tjs\n{"favor":{"id":"kaoru","n":3,"why":"聊得來"},"fact":"她說週末會去櫻道"}\n```';
  const p = parseReply(reply, D, 'kaoru');
  assert.strictEqual(p.segs.length, 3); assert.strictEqual(p.segs[1].face, 'smile'); assert.strictEqual(p.segs[2].face, 'normal');
  assert(p.issues.includes('badface'));
  const a = g.applyReply(p); assert.strictEqual(a.favor, 3); assert(a.fact);
  const p2 = parseReply('【雪乃:shy】「那個……」\n```tjs\n{"favor":{"id":"kaoru","n":5}}\n```', D, 'kaoru');
  assert(g.applyReply(p2).voided);
  assert(parseReply('只有敘述', D, 'kaoru').issues.includes('noblock'));
});
console.log(n + ' 項測試全部通過');
