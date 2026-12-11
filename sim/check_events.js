// 劇本檢查：node sim/check_events.js
const D = require('../js/data.js'), EVT = require('../js/events.js');
const errs = EVT.apply(D);
const BG = 'faculty_day faculty_eve studentcenter_day sakuramichi_day sakuramichi_night sakurazaka_day sakurazaka_night shiori_day shiori_night ryuko_day ryuko_night tsukishiro_day tsukishiro_night meirou_room meirou_lobby home_day home_night corridor_night balcony_night shrine_day shrine_night rink_day rink_night station_day station_night'.split(' ');
const DAILY = D.FACES, DATE = ['normal', 'smile', 'shy'];
let pages = 0, chars = 0;
for (const id of D.ORDER) for (const k of ['e1', 'e2', 'e3', 'e4']) {
  const e = D.HEROINES[id].events[k];
  const all = e.pages.filter(p => !p.variant).concat(e.variants || [], e.gift ? [e.gift.wish, e.gift.other] : []);
  if (e.pages[0].bg == null && !e.pages[0].cg) errs.push(id + '.' + k + ' 第一頁沒有背景');
  if (!e.pages.some(p => p.cg === e.cg)) errs.push(id + '.' + k + ' 沒用到 ' + e.cg);
  for (const p of all) {
    pages++; chars += p.text.length;
    if (p.bg && !BG.includes(p.bg)) errs.push(id + '.' + k + ' 背景不存在：' + p.bg);
    if (p.who && p.who !== id) errs.push(id + '.' + k + ' 說話者不對：' + p.who);
    const faces = k === 'e4' ? DATE : DAILY;
    if (p.who && !faces.includes(p.face)) errs.push(id + '.' + k + ' 表情不能用：' + p.face);
    if (p.text.length > 160) errs.push(id + '.' + k + ' 一頁太長（' + p.text.length + ' 字）');
  }
  if (k !== 'e4') e.options.forEach((o, i) => { if (!o.text || !o.fact) errs.push(id + '.' + k + ' 選項 ' + (i + 1) + ' 缺文字'); });
}
const pg = EVT.e4Pages(D, 'yukino', 1, 'wish');
if (pg.length !== 5 || !pg[1].text.includes('留下來') || !pg[4].text.includes('玻璃球')) errs.push('e4Pages 組合錯誤');
if (!EVT.endingPages(D, 'date', 'kaho')[0].text.includes('夏帆')) errs.push('endingPages 替換錯誤');
console.log(errs.length ? errs.join('\n') : '劇本檢查通過：' + pages + ' 頁、' + chars + ' 字');
process.exit(errs.length ? 1 : 0);
