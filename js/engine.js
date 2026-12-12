/* 櫻花都・聖誕倒數｜引擎 v0.1（M1）
 * 純邏輯，不碰 DOM、不碰網路。瀏覽器：window.XmasEngine；Node：require。
 * 所有狀態都在 game.s（可直接 JSON 存檔）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XmasEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SAVE_VERSION = 1;
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function fail(reason, msg) { return { ok: false, reason: reason, msg: msg }; }

  function Game(data, save) {
    this.D = data; this.C = data.CFG;
    this.s = save ? this._load(save) : this._fresh();
  }
  var P = Game.prototype;

  /* ---------- 建立與存檔 ---------- */
  P._fresh = function () {
    var C = this.C, h = {};
    this.D.ORDER.forEach(function (id) {
      h[id] = { favor: 0, stage: 0, ev: {}, known: {}, closedKnown: false, wishKnown: false,
        facts: [], confirmed: [], recent: [], meets: 0, lastDateDay: -99, lastBaseDay: -99, broken: false, lured: false,
        xmasDeclined: false, xmasCancelled: false };
    });
    return { v: SAVE_VERSION, day: 0, slot: 0, place: C.startPlace, money: C.startMoney, h: h,
      player: null, appts: [], gifts: [], scene: null, acted: false, notices: [], xmas: null, ended: null,
      sendNo: 0, stats: { work: 0, rest: 0, meet: 0, date: 0, event: 0 } };
  };
  P._load = function (save) {
    var s = typeof save === 'string' ? JSON.parse(save) : JSON.parse(JSON.stringify(save));
    if (s.v !== SAVE_VERSION) throw new Error('存檔版本不符：' + s.v);
    return s;
  };
  P.serialize = function () { return JSON.stringify(this.s); };

  /* ---------- 日曆 ---------- */
  P.wdOf = function (day) { return (this.C.firstWd + day) % 7; };
  P.dayType = function (day) { var w = this.wdOf(day); return (w === 0 || w === 6) ? 'we' : 'wd'; };
  P.dateLabel = function (day) {
    if (day == null) day = this.s.day;
    return this.C.month + '/' + (this.C.firstDate + day) + '（' + this.C.wdNames[this.wdOf(day)] + '）';
  };
  P.daysLeft = function () { return this.C.finalDay - this.s.day; };
  P.isFinalSlot = function () { return this.s.day === this.C.finalDay && this.s.slot === this.C.finalSlot; };
  P.inWindow = function (win, day) { if (day == null) day = this.s.day; return day >= win[0] && day <= win[1]; };
  P.hearts = function (id) { return clamp(Math.floor(this.s.h[id].favor / this.C.heartStep), 0, 5); };

  /* ---------- 她在哪 ---------- */
  P._cell = function (id, day, slot) {
    var sch = this.D.HEROINES[id].schedule, wd = this.wdOf(day);
    if (sch.closedWd && sch.closedWd.indexOf(wd) >= 0) return null;
    var c = sch[this.dayType(day)][slot];
    if (!c) return null;
    if (typeof c === 'string') c = { p: c };
    if (c.after && !this.s.h[id].ev[c.after]) return null;
    var p = c.p;
    if (c.alt) { var wk = Math.floor((day + 6) / 7); p = c.alt[(wk + c.alt.length - 1) % c.alt.length]; }
    return { place: p, spot: c.spot || null, via: 'schedule', outfit: 'daily' };
  };
  P._e3Armed = function (id, day) {
    var h = this.s.h[id];
    return h.stage === 2 && !h.ev.e3 && !h.broken && h.favor >= this.C.favorNeed.e3 && this.inWindow(this.C.e3Window, day);
  };
  /** 回傳 {place, spot, via:'schedule'|'date'|'event'|'xmas', outfit} 或 null */
  P.whereIs = function (id, day, slot) {
    var s = this.s, C = this.C;
    if (day == null) { day = s.day; slot = s.slot; }
    var E = this.D.HEROINES[id].events;
    if (day === C.finalDay && slot >= C.finalSlot)
      return s.xmas === id ? { place: E.e4.place, spot: null, via: 'xmas', outfit: 'date' } : null;
    for (var i = 0; i < s.appts.length; i++) {
      var a = s.appts[i];
      if (a.id === id && a.day === day && a.slot === slot) return { place: a.place, spot: null, via: 'date', outfit: 'date' };
    }
    if (this._e3Armed(id, day) && E.e3.special) {
      var sp = E.e3.special;
      if (sp.slots.indexOf(slot) >= 0 && (!sp.dayType || sp.dayType === this.dayType(day)))
        return { place: E.e3.place, spot: null, via: 'event', outfit: 'daily' };
    }
    return this._cell(id, day, slot);
  };
  P.presentAt = function (place, day, slot) {
    var self = this;
    return this.D.ORDER.filter(function (id) { var w = self.whereIs(id, day, slot); return w && w.place === place; });
  };

  /* ---------- 事件條件 ---------- */
  /** 此刻（或指定時段）她身上可以觸發的事件：'e1'|'e2'|'e3'|null */
  P.nextEvent = function (id, day, slot) {
    var s = this.s;
    if (day == null) { day = s.day; slot = s.slot; }
    var h = s.h[id], E = this.D.HEROINES[id].events, w = this.whereIs(id, day, slot);
    if (!w || w.via === 'date' || w.via === 'xmas') return null;
    var okSlot = function (e) { return !e.slots || e.slots.indexOf(slot) >= 0; };
    if (h.stage === 0) return (w.place === E.e1.place && okSlot(E.e1)) ? 'e1' : null;
    if (h.stage === 1) return (h.favor >= this.C.favorNeed.e2 && w.place === E.e2.place && okSlot(E.e2)) ? 'e2' : null;
    if (h.stage === 2) {
      if (!this._e3Armed(id, day)) return null;
      var e = E.e3;
      if (e.special && w.via !== 'event') return null;
      if (e.place && w.place !== e.place) return null;
      if (e.slots && e.slots.indexOf(slot) < 0) return null;
      return 'e3';
    }
    return null;
  };

  /* ---------- 已知行程 ---------- */
  P._know = function (id, day, slot) { this.s.h[id].known[this.dayType(day) + slot] = true; };
  P._reveal = function (id, placeOnly) {   // 她親口說的：placeOnly＝只講某地點的時段；null＝全部
    var sch = this.D.HEROINES[id].schedule, h = this.s.h[id];
    ['wd', 'we'].forEach(function (t) {
      sch[t].forEach(function (c, i) {
        var p = !c ? null : typeof c === 'string' ? c : (c.p || (c.alt ? c.alt[0] : null));
        var hit = placeOnly ? (p === placeOnly || (c && c.alt && c.alt.indexOf(placeOnly) >= 0)) : true;
        if (hit) h.known[t + i] = true;
      });
    });
    h.closedKnown = true;
  };
  /** 記事本行程表的一列。回傳 6 人 × 4 格：{state:'here'|'absent'|'unknown', place} */
  P.scheduleView = function (day) {
    var self = this, s = this.s, out = {};
    this.D.ORDER.forEach(function (id) {
      var h = s.h[id], row = [];
      for (var slot = 0; slot < 4; slot++) {
        var w = self.whereIs(id, day, slot);
        var known = (day === s.day && h.stage >= 1) || (w && (w.via === 'date' || w.via === 'xmas')) || !!h.known[self.dayType(day) + slot];
        if (w && w.via === 'event' && day !== s.day) { w = self._cell(id, day, slot); }  // 特別出現不預告
        row.push(!known ? { state: 'unknown' } : w ? { state: 'here', place: w.place, via: w.via } : { state: 'absent' });
      }
      out[id] = row;
    });
    return out;
  };
  /** 地圖：每個地點此刻的狀況 */
  P.mapView = function () {
    var self = this, s = this.s, out = {};
    Object.keys(this.D.PLACES).forEach(function (pid) {
      var here = s.place === pid, list = [], bang = false, unknown = 0;
      self.presentAt(pid).forEach(function (id) {
        var h = s.h[id], evk = self.nextEvent(id);
        if (evk) bang = true;
        if (h.stage >= 1 || here) list.push({ id: id, stranger: h.stage === 0, event: evk });
        else unknown++;
      });
      out[pid] = { name: self.D.PLACES[pid].name, here: here, heroines: list, bang: bang, unknown: unknown };
    });
    return out;
  };

  /* ---------- 行動 ---------- */
  P._busy = function () { return this.s.ended ? fail('ended', '遊戲已結束') : this.s.acted ? fail('acted', '這個時段已經做過一件事了') : null; };
  P.goto = function (place) {
    var s = this.s;
    if (!this.D.PLACES[place]) return fail('noplace', '沒有這個地點');
    if (s.scene) return fail('inscene', '先結束這一段');
    s.place = place;
    var self = this;
    this.presentAt(place).forEach(function (id) { self._know(id, s.day, s.slot); });
    return { ok: true, present: this.presentAt(place) };
  };
  /** 找她說話。可能進事件（先選項）或直接見面 */
  P.approach = function (id) {
    var s = this.s, b = this._busy(); if (b) return b;
    var w = this.whereIs(id), h = s.h[id];
    if (!w || w.place !== s.place) return fail('absent', '她不在這裡');
    if (this.isFinalSlot()) return fail('xmas', '聖誕夜請用 resolveXmas()');
    var evk = this.nextEvent(id);
    if (h.stage === 0 && !evk) return fail('stranger', '你還不認識她，現在不是搭話的時機');
    var C = this.C, base = C.meetBase, sc = { id: id, gained: 0, base: 0, floor: C.meetFloor, cap: C.meetCap, outfit: w.outfit, spot: w.spot };
    if (evk) { sc.type = 'event'; sc.ev = evk; sc.phase = 'choice'; base = 0; s.stats.event++; }
    else if (w.via === 'date') {
      sc.type = 'date';
      var ap = this._appt(id, s.day, s.slot); ap.met = true;
      sc.cap = ap.cost > 0 ? C.dateCapPaid : C.dateCapFree;
      base = ap.cost > 0 ? C.dateBasePaid : C.dateBaseFree;
      h.lastDateDay = s.day; s.stats.date++;
    } else { sc.type = 'meet'; s.stats.meet++; }
    // 基本分：每人每天一次（約會一定給）
    if (base && (sc.type === 'date' || h.lastBaseDay !== s.day)) { sc.base = base; h.favor = clamp(h.favor + base, 0, 100); }
    h.lastBaseDay = s.day;
    s.scene = sc; s.acted = true; h.meets++;
    this._know(id, s.day, s.slot);
    // 旁邊有熟人：她會看到
    var self = this;
    this.presentAt(s.place).forEach(function (o) {
      if (o !== id && s.h[o].stage >= 2)
        self._recent(o, self.dateLabel() + self.C.slotNames[s.slot] + '，在' + self.D.PLACES[s.place].name + '看到你和' + self.D.HEROINES[id].short + '在一起，你沒有過來');
    });
    return { ok: true, scene: sc, event: evk ? this.D.HEROINES[id].events[evk] : null };
  };
  /** 事件選項 */
  P.choose = function (i) {
    var s = this.s, sc = s.scene;
    if (!sc || sc.type !== 'event' || sc.phase !== 'choice') return fail('nochoice', '現在沒有選項');
    var e = this.D.HEROINES[sc.id].events[sc.ev], opt = e.options[i], h = s.h[sc.id];
    if (!opt) return fail('badopt', '沒有這個選項');
    h.favor = clamp(h.favor + opt.favor, 0, 100);
    h.stage += 1;
    h.ev[sc.ev] = { day: s.day, slot: s.slot, opt: i };
    h.confirmed.push(opt.fact || ('〔' + e.title + '〕已發生（選項 ' + (i + 1) + '）'));
    if (sc.ev === 'e1') this._reveal(sc.id, e.place);
    if (sc.ev === 'e2') { this._reveal(sc.id, null); h.wishKnown = true; }
    sc.phase = 'talk';
    return { ok: true, stage: h.stage, favor: opt.favor, cg: e.cg };
  };
  /** AI 回報的好感。回傳實際生效的量 */
  P.applyFavor = function (n) {
    var s = this.s, sc = s.scene;
    if (!sc || sc.phase === 'choice') return 0;
    n = Math.round(Number(n) || 0);
    var g = clamp(sc.gained + n, sc.floor, sc.cap), d = g - sc.gained, h = s.h[sc.id];
    sc.gained = g; h.favor = clamp(h.favor + d, 0, 100);
    this._checkLures();
    return d;
  };
  P.addFact = function (text) {
    var sc = this.s.scene; if (!sc || !text) return false;
    var f = this.s.h[sc.id].facts; text = String(text).slice(0, 80);
    if (f.indexOf(text) >= 0) return false;
    f.push(text); while (f.length > this.C.factsKeep) f.shift();
    return true;
  };
  P._recent = function (id, text) { var r = this.s.h[id].recent; r.push(text); while (r.length > this.C.recentKeep) r.shift(); };
  P.work = function () {
    var s = this.s, C = this.C, b = this._busy(); if (b) return b;
    if (s.place !== C.workPlace) return fail('place', '打工要在喫茶「栞」');
    if (C.workSlots.indexOf(s.slot) < 0) return fail('slot', '這個時段沒有班');
    if (this.isFinalSlot()) return fail('xmas', '今晚是聖誕夜');
    s.money += C.wage; s.acted = true; s.stats.work++;
    return { ok: true, money: s.money };
  };
  P.rest = function () { var b = this._busy(); if (b) return b; this.s.acted = true; this.s.stats.rest++; return { ok: true }; };

  /* ---------- 約定 ---------- */
  P._appt = function (id, day, slot) {
    return this.s.appts.filter(function (a) { return a.id === id && a.day === day && a.slot === slot; })[0];
  };
  P.canBook = function (id, day, slot, place) {
    var s = this.s, C = this.C, h = s.h[id], dp = this.D.DATE_PLACES[place];
    if (h.stage < C.dateMinStage) return fail('stage', '還沒熟到可以約她');
    if (!dp) return fail('place', '這裡不能約會');
    if (dp.minStage && h.stage < dp.minStage) return fail('place', '現在約這裡還太早');
    if (day < s.day || (day === s.day && slot <= s.slot)) return fail('past', '只能約之後的時段');
    if (day > C.finalDay || (day === C.finalDay && slot >= C.finalSlot)) return fail('xmas', '聖誕夜要另外邀約');
    if (s.appts.some(function (a) { return a.id === id; })) return fail('pending', '和她已經有一個約了');
    if (s.appts.some(function (a) { return a.day === day && a.slot === slot; })) return fail('clash', '那個時段你已經有約');
    if (day - h.lastDateDay < C.dateCooldown) return fail('cooldown', '才剛約過，隔幾天再約');
    if (s.money < dp.cost) return fail('money', '錢不夠');
    return { ok: true, cost: dp.cost };
  };
  P.book = function (id, day, slot, place) {
    var r = this.canBook(id, day, slot, place); if (!r.ok) return r;
    this.s.money -= r.cost;
    this.s.appts.push({ id: id, day: day, slot: slot, place: place, cost: r.cost, met: false });
    return { ok: true, cost: r.cost };
  };
  P.inviteXmas = function (id) {
    var s = this.s, h = s.h[id];
    if (!this.inWindow(this.C.inviteWindow)) return fail('window', '聖誕夜的邀約要在 12/21～12/23 提出');
    if (s.xmas) return fail('taken', '你已經約了人');
    if (h.stage < 1) return fail('stranger', '你還不認識她');
    if (h.xmasCancelled) return { ok: true, accepted: false, why: 'cancelled' };
    if (h.stage < this.C.dateMinStage) { h.xmasDeclined = true; return { ok: true, accepted: false, why: 'stage' }; }
    s.xmas = id; h.confirmed.push('你約她一起過聖誕夜，她答應了');
    return { ok: true, accepted: true, place: this.D.HEROINES[id].events.e4.place };
  };
  P.cancelXmas = function () {
    var s = this.s; if (!s.xmas) return fail('none', '沒有約');
    var h = s.h[s.xmas]; h.favor = clamp(h.favor + this.C.cancelXmas, 0, 100); h.xmasCancelled = true;
    this._recent(s.xmas, '你取消了聖誕夜的約'); s.xmas = null;
    return { ok: true };
  };

  /* ---------- 購物 ---------- */
  P.buy = function (gid) {
    var s = this.s, g = this.D.GIFTS[gid];
    if (!g) return fail('nogift', '沒有這件商品');
    if (!this.D.PLACES[s.place].shop) return fail('place', '要到流光百貨才能買');
    if (s.gifts.indexOf(gid) >= 0) return fail('owned', '已經買過了');
    if (s.money < g.price) return fail('money', '錢不夠');
    s.money -= g.price; s.gifts.push(gid);
    return { ok: true, money: s.money };
  };

  /* ---------- 時間推進 ---------- */
  P._checkLures = function () {
    var self = this, s = this.s;
    this.D.ORDER.forEach(function (id) {
      var h = s.h[id], e = self.D.HEROINES[id].events.e3;
      if (!h.lured && e.lure && self._e3Armed(id, s.day)) { h.lured = true; s.notices.push({ type: 'lure', id: id, text: e.lure }); }
    });
  };
  /** 結束這個時段，時間前進一格 */
  P.endSlot = function () {
    var s = this.s, C = this.C, self = this;
    if (s.ended) return fail('ended', '遊戲已結束');
    if (s.scene && s.scene.phase === 'choice') return fail('choice', '先選完選項');
    if (this.isFinalSlot()) return this.resolveXmas();
    if (s.scene) {
      var sc = s.scene;
      this._recent(sc.id, this.dateLabel() + C.slotNames[s.slot] + '，在' + this.D.PLACES[s.place].name +
        (sc.type === 'date' ? '約會' : sc.type === 'event' ? '（' + this.D.HEROINES[sc.id].events[sc.ev].title + '）' : '見面'));
    }
    // 爽約
    s.appts = s.appts.filter(function (a) {
      if (a.day !== s.day || a.slot !== s.slot) return true;
      if (!a.met) {
        var h = s.h[a.id]; h.favor = clamp(h.favor + C.noShow, 0, 100); h.lastDateDay = s.day;
        self._recent(a.id, self.dateLabel() + C.slotNames[s.slot] + '的約，你沒有出現');
        s.notices.push({ type: 'noshow', id: a.id, text: '你沒有赴' + self.D.HEROINES[a.id].short + '的約。' });
      }
      return false;
    });
    s.scene = null; s.acted = false;
    s.slot++;
    if (s.slot > 3) { s.slot = 0; s.day++; s.place = C.startPlace; this._newDay(); }
    this._checkLures();
    return { ok: true, day: s.day, slot: s.slot, final: this.isFinalSlot() };
  };
  P._newDay = function () {
    var s = this.s, C = this.C;
    if (s.day > C.e3Window[1]) this.D.ORDER.forEach(function (id) { var h = s.h[id]; if (h.stage < 3) h.broken = true; });
  };
  /** 12/24 傍晚：結局 */
  P.resolveXmas = function () {
    var s = this.s;
    if (!this.isFinalSlot()) return fail('notyet', '還沒到聖誕夜');
    if (s.ended) return { ok: true, ended: s.ended };
    if (!s.xmas) { s.ended = { type: 'solo' }; return { ok: true, ended: s.ended }; }
    var id = s.xmas, h = s.h[id], D = this.D, gift = 'none', gid = null;
    s.gifts.forEach(function (g) { if (D.GIFTS[g].wish === id) { gift = 'wish'; gid = g; } });
    if (gift === 'none' && s.gifts.length) { gift = 'other'; gid = s.gifts[0]; }
    var e4 = D.HEROINES[id].events.e4;
    s.scene = { id: id, type: 'xmas', phase: 'talk', gained: 0, base: 0, floor: 0, cap: 0, outfit: 'date', spot: null };
    if (h.stage === 3) { h.stage = 4; h.ev.e4 = { day: s.day, slot: s.slot, opt: 0 }; s.ended = { type: 'e4', id: id, gift: gift, giftId: gid, cg: e4.cg, place: e4.place }; }
    else s.ended = { type: 'date', id: id, gift: gift, giftId: gid, place: e4.place };
    s.place = e4.place;
    return { ok: true, ended: s.ended };
  };
  /** 聖誕夜成為戀人之後，帶她回玩家的房間（只有戀人結局可以；結局不變，只是換場景） */
  P.goHome = function () {
    var s = this.s, sc = s.scene;
    if (!s.ended || s.ended.type !== 'e4' || !sc || sc.type !== 'xmas') return fail('no', '現在不行');
    if (sc.home) return fail('already', '已經在房間了');
    sc.home = true; s.place = 'home'; s.ended.place = 'home';
    return { ok: true };
  };
  P.takeNotices = function () { var n = this.s.notices; this.s.notices = []; return n; };

  /* ---------- 給 AI 的標頭 ---------- */
  P.buildHeader = function () {
    var s = this.s, D = this.D, C = this.C, self = this, sc = s.scene;
    var o = {
      '發送號': ++s.sendNo,
      '日期': this.dateLabel(), '時段': C.slotNames[s.slot] + '（本時段鎖定，不可推進時間）',
      '倒數': '距聖誕夜 ' + this.daysLeft() + ' 天', '地點': D.PLACES[s.place].name
    };
    if (s.player) o['玩家'] = s.player;
    if (sc && sc.home) o['時段'] = '深夜（聖誕夜這一晚，不可跳到隔天早上）';
    if (sc) {
      var h = s.h[sc.id], H = D.HEROINES[sc.id];
      o['對象'] = { '名字': H.name, 'id': sc.id, '服裝': sc.outfit === 'date' ? '約會服' : '常駐服',
        '關係階段': h.stage + ' ' + D.STAGES[h.stage].name + '（不可超過這一步）', '這一步的界線': D.STAGES[h.stage].limit };
      o['場面'] = sc.home ? '聖誕夜的深夜。兩人成為戀人之後，一起回到玩家租的套房，房間裡只有兩個人。戀人之間的親密可以自然發生，直接、具體地描寫' : sc.type === 'xmas' ? (h.stage >= 4 ? '聖誕夜。她剛向玩家表白，兩人成為戀人。這是結局的尾聲' : '聖誕夜的約會。兩人還沒有表白，停在比朋友多一點的地方') : sc.type === 'date' ? '約會' : sc.type === 'event' ? '事件「' + H.events[sc.ev].title + '」剛發生，接續下去' : '日常見面';
      o['已確認事實'] = h.confirmed.concat(h.facts);
      o['最近發生'] = h.recent.slice();
      var ap = s.appts.filter(function (a) { return a.id === sc.id; })[0];
      if (ap) o['約定'] = self.dateLabel(ap.day) + C.slotNames[ap.slot] + '在' + D.PLACES[ap.place].name + '有約';
      if (s.xmas === sc.id) o['聖誕夜'] = '已約好 12/24 傍晚一起過';
      var others = this.presentAt(s.place).filter(function (x) { return x !== sc.id; });
      if (others.length) o['同場但不參與對話'] = others.map(function (x) { return D.HEROINES[x].name; });
    } else {
      o['對象'] = '無（獨處）';
    }
    // 提醒句放在訊息最後（模型最聽得進去的位置），版面規則會把它藏起來。句中不可出現全形右括號
    var tail = '';
    if (sc && sc.home) tail = '\n（照格式回覆：只演' + D.HEROINES[sc.id].name + '一人；地點是玩家的房間，兩人已是戀人，她不必再推託或改天再說；不跳到隔天早上；她的每句台詞單獨一行，寫成【' +
      D.HEROINES[sc.id].short + ':表情】「台詞」，旁白另起一段；結尾一定要附 tjs 區塊，favor 的 id 填 ' + sc.id + '。）';
    else if (sc) tail = '\n（照格式回覆：只演' + D.HEROINES[sc.id].name + '一人；地點固定在' + D.PLACES[s.place].name + '，不換地方、不進別的房間、不跳時間；玩家提出邀約時她可以期待，但不敲定時間地點；她的每句台詞單獨一行，寫成【' +
      D.HEROINES[sc.id].short + ':表情】「台詞」，旁白另起一段；結尾一定要附 tjs 區塊，favor 的 id 填 ' + sc.id + '。）';
    return '[[TJS]]' + JSON.stringify(o) + '[[/TJS]]' + tail;
  };

  /* ---------- 解析 AI 回覆 ---------- */
  /** 回傳 {segs:[{type:'say',id,face,text}|{type:'narr',text}], block:{favor,fact}|null, issues:[...] } */
  function parseReply(text, data, sceneId) {
    var names = {}, issues = [], block = null;
    data.ORDER.forEach(function (id) { var H = data.HEROINES[id]; names[H.name] = id; names[H.short] = id; names[id] = id; });
    text = String(text || '');
    var re = /```(?:tjs|json)?\s*(\{[\s\S]*?\})\s*```/g, m, last = null;
    while ((m = re.exec(text))) { if (/"favor"|"fact"/.test(m[1])) last = m; }
    if (last) {
      try { block = JSON.parse(last[1]); } catch (e) { issues.push('badjson'); }
      text = text.slice(0, last.index) + text.slice(last.index + last[0].length);
    } else issues.push('noblock');
    if (block) {
      var f = block.favor;
      if (!f || typeof f !== 'object') { block.favor = null; }
      else {
        f.n = Math.round(Number(f.n) || 0);
        if (sceneId && f.id !== sceneId) { issues.push('favor-wrong-id'); block.favor = null; }
      }
      if (block.fact != null && typeof block.fact !== 'string') block.fact = null;
    }
    var segs = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim(); if (!line) return;
      var s = /^【\s*([^:：】]+?)\s*(?:[:：]\s*([A-Za-z]+)\s*)?】\s*(.*)$/.exec(line);
      if (s && names[s[1]]) {
        var id = names[s[1]], face = (s[2] || 'normal').toLowerCase();
        if (data.FACES.indexOf(face) < 0) { face = 'normal'; issues.push('badface'); }
        if (sceneId && id !== sceneId) issues.push('absent-speaker:' + id);
        segs.push({ type: 'say', id: id, face: face, text: s[3] });
      } else segs.push({ type: 'narr', text: line });
    });
    return { segs: segs, block: block, issues: issues };
  }
  /** 把解析結果套進遊戲。不在場的人開口 → 這一則不計好感 */
  P.applyReply = function (parsed) {
    var sc = this.s.scene, out = { favor: 0, fact: false, voided: false };
    if (!sc || !parsed) return out;
    if (parsed.issues.some(function (x) { return x.indexOf('absent-speaker') === 0; })) { out.voided = true; return out; }
    if (parsed.block) {
      if (parsed.block.favor) out.favor = this.applyFavor(parsed.block.favor.n);
      if (parsed.block.fact) out.fact = this.addFact(parsed.block.fact);
    }
    return out;
  };

  return { Game: Game, parseReply: parseReply, SAVE_VERSION: SAVE_VERSION };
});
