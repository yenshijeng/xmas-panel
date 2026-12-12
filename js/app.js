/* 櫻花都・聖誕倒數｜面板介面 v0.3（M3）
 * 舞台（背景、立繪、分頁對話框）、地圖、記事本、相冊、商店、約定、結局。
 * 規則全部在 engine.js，這裡只負責畫面與流程。
 */
(function () {
  'use strict';
  var D = window.XmasData, EVT = window.XmasEvents, ENG = window.XmasEngine, Store = window.XmasStore, Host = window.XmasHost, C = D.CFG;
  EVT.apply(D);
  var IMG = 'img/', G = null;
  var U = { mode: 'title', pages: [], pi: 0, done: null, log: [], outfit: 'daily', cgOn: false, hinted: false, album: {}, tab: 'her', schDay: 0, waitAt: 0, timer: 0, lock: false, face: 'normal', conv: '', bak: '', role: '', lseq: 0, sent: null, last: null };
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function yen(n) { return '¥' + Number(n).toLocaleString('en-US'); }
  function H(id) { return D.HEROINES[id]; }
  function faceUrl(id, outfit) { return IMG + 'face/xmas_face_' + id + '_' + (outfit === 'date' ? 'date' : 'daily') + '.webp'; }
  function nameOf(id) { return G.s.h[id].stage >= 1 ? H(id).short : '？？？'; }

  /* ================= 存檔 ================= */
  /* 一個對話一份進度：鍵名帶對話編號。展示模式（沒有對話）用固定鍵名 */
  function skey() { return U.conv ? 'save:' + U.conv : 'save'; }
  function enc(json) { return btoa(unescape(encodeURIComponent(json))); }
  function dec(code) { return decodeURIComponent(escape(atob(code))); }
  function save() {
    if (!G) return;
    var json = JSON.stringify({ v: 1, role: U.role, at: Date.now(), eng: G.s, log: U.log.slice(-60), hinted: U.hinted, lseq: U.lseq, sent: U.sent, last: U.last });
    Store.set(skey(), json); Host.bak(U.conv, enc(json)); cloudSoon();
  }
  function loadSave() {
    var raw = Store.get(skey());
    if (!raw && U.bak) { try { raw = dec(U.bak); } catch (e) { raw = null; } }   // 儲存空間被封鎖時，用宿主頁保管的備份
    try { var o = JSON.parse(raw || 'null'); if (o && o.v === 1 && o.eng) return o; } catch (e) {}
    return null;
  }
  function dropSave() { Store.del(skey()); U.bak = ''; Host.bak(U.conv, ''); RW.load().then(function () { RW.clear(); }); }

  /* ================= 回溯／重說／改寫 ================= */
  /* 共用模組 LTRewind（正本在 xiuxian-panel，這裡不改）。每次送出前、套用回覆前各拍一張進度快照（最近 10 回合）。
     玩家在原生聊天頁回溯（刪掉後面的訊息）→ 進度退回被刪掉的第一則訊息送出之前；
     重說或改寫最後一則回覆 → 退回那則回覆套用之前，改套新的回覆。
     U.sent＝最近一次送出的發送號與當時的場景；U.last＝最近一次套用的回覆。兩個都跟著存檔與快照走 */
  var RW = window.LTRewind;
  function sceneKey() { var s = G.s, sc = s.scene; return sc ? s.day + ':' + s.slot + ':' + sc.id : ''; }
  RW.init({
    get: function () { return G ? { eng: G.s, hinted: U.hinted, sent: U.sent, last: U.last, ln: U.lseq } : null; },
    set: function (sn) {
      if (!sn || !sn.eng) return;
      var no = G ? G.s.sendNo : 0;
      if (U.mode === 'wait') Host.cancel();
      sn.eng.sendNo = Math.max(no, sn.eng.sendNo || 0);                    // 發送號只往上加，不重複使用
      var log = U.log.filter(function (e) { return !(e.n > sn.ln); });      // 對話紀錄也退回去
      closeModal(); showCG(null); $('choices').className = ''; U.lock = false;
      resume({ eng: sn.eng, log: log, hinted: U.hinted, lseq: U.lseq, sent: sn.sent, last: sn.last });
      save();
    },
    store: { get: function (k) { try { return JSON.parse(Store.get(k) || 'null'); } catch (e) { return null; } }, set: function (k, v) { Store.set(k, JSON.stringify(v)); }, del: function (k) { Store.del(k); } },
    key: function () { return 'rw:' + (U.conv || 'none'); },
    toast: function (m) { toast(/換過了/.test(m) ? '這則回覆換過了，改用新的回覆' : /超過/.test(m) ? '聊天紀錄回溯得太遠，遊戲進度沒辦法跟著退回' : '聊天紀錄回溯了，遊戲進度已退回那個時間點', 4200); },
    max: 10
  });
  Host.onTl = function (d) { if (G && U.mode !== 'title' && String(d.conv || '') === U.conv) RW.timeline(d); };
  /* 宿主通報對話編號：第一次＝綁定；之後變了＝玩家換了對話，回標題讓他選繼續或重來 */
  Host.onConv = function (d) {
    var id = String(d.id || '');
    if (!id) return;
    if (d.role) U.role = String(d.role);
    cloudHost(d.cloud || '');
    if (id === U.conv) { if (!U.bak) U.bak = d.bak || ''; return; }
    cloudFlush();                                                           // 上一個對話還排著的進度先送出去
    var first = !U.conv; U.conv = id; U.bak = d.bak || '';
    clearTimeout(CS.t); CS.t = 0; CS.remote = null; CS.st = '';
    if (first && G) { save(); return; }
    if (U.mode === 'wait') Host.cancel();
    G = null; closeModal(); sprites([]); title();
  };
  function albumAdd(cg) { if (!cg || U.album[cg]) return; U.album[cg] = 1; Store.set('album', JSON.stringify(U.album)); }

  /* ================= 雲端存檔 ================= */
  /* 共用模組 LTCloud（正本在 sim-panel，這裡不改）。後端與規格見專案「共用模組/雲端存檔_規格_v0.1.md」。
     身分＝同步碼（一位玩家一組，和其他面板遊戲共用）；雲端鍵＝conv:<對話編號>；每個請求都帶這張卡的 roleId，不能跨卡讀檔。
     雲端那一份＝{v, role, save（本機存檔的 JSON 字串）, album（相冊）}。相冊載入時是合併，不會變少。
     自動上傳：每次存檔後 10 秒送一次（期間的多次存檔合併），切到背景或離開頁面時立刻送。
     衝突（別的裝置上傳過）：不覆蓋，跳視窗讓玩家選用哪一份 */
  var CST = { get: function (k) { var v = null; try { v = JSON.parse(Store.get(k) || 'null'); } catch (e) {} return Promise.resolve(v); },
    set: function (k, v) { Store.set(k, JSON.stringify(v)); return Promise.resolve(); }, del: function (k) { Store.del(k); return Promise.resolve(); } };
  var CL = window.LTCloud && !Host.demo ? LTCloud.create({ game: 'xmas', store: CST, role: function () { return U.role; } }) : null;
  var CS = { st: '', msg: '', t: 0, busy: false, remote: null, auto: true, hostCode: '' };
  function ck() { return 'conv:' + U.conv; }
  function cloudOn() { return !!(CL && CL.code()); }
  function cloudReady() { return cloudOn() && !!U.conv && !!U.role && !!G && U.mode !== 'title'; }
  function when(ms) { var d = new Date(ms), p = function (n) { return (n < 10 ? '0' : '') + n; }; return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function cloudLabel() { return (G.s.player ? G.s.player['名字'] : '你') + '・' + G.dateLabel() + ' ' + C.slotNames[G.s.slot]; }
  function cloudPack() { return JSON.stringify({ v: 1, role: U.role, save: Store.get(skey()) || '', album: U.album }); }
  function cloudMark(st, msg) { CS.st = st; CS.msg = msg || ''; var e = $('c-st'); if (e) e.textContent = cloudText(); }
  function cloudText() {
    if (!cloudOn()) return '';
    return ({ '': CS.auto ? '自動上傳已開啟' : '自動上傳已關閉', wait: '有新進度，稍後上傳', up: '上傳中…', ok: '已同步', err: '上次上傳失敗：' + CS.msg + '（下次存檔會再試）', conflict: '雲端和這台的進度不一樣，還沒決定用哪一份' })[CS.st];
  }
  function cloudSoon(now) {
    if (!CS.auto || !cloudReady() || CS.st === 'conflict') return;
    clearTimeout(CS.t); if (CS.st !== 'up') cloudMark('wait');
    CS.t = setTimeout(function () { CS.t = 0; cloudPut(false); }, now ? 50 : (window.LT_CLOUD_DELAY || 10000));
  }
  /* 上傳目前進度。manual＝玩家按的（會跳提示）；keep＝離開頁面時用 keepalive */
  function cloudPut(manual, keep) {
    if (!cloudReady()) { if (manual) toast(cloudOn() ? '進到遊戲裡才能上傳' : '還沒有開啟雲端存檔'); return; }
    if (CS.busy) { if (!manual) CS.t = setTimeout(function () { CS.t = 0; cloudPut(false); }, 3000); return; }
    var k = ck(), role = U.role, data = cloudPack(), label = cloudLabel();
    CS.busy = true; cloudMark('up');
    CL.ver(k, role).then(function (base) { return CL.put(k, { base: base, label: label, data: data }, { role: role, keep: keep }); }).then(function (r) {
      CS.busy = false;
      if (r.ok) { CL.setVer(k, r.body.ver, role); if (k === ck()) { CS.remote = null; cloudMark('ok'); } if ($('c-list')) cloudList(); if (manual) toast('已上傳到雲端：' + label); return; }
      if (k !== ck()) return;
      if (r.err === 'conflict' && !r.body.remote) { CL.setVer(k, 0, role).then(function () { cloudSoon(true); }); return; }   // 雲端那份被刪掉了：當新存檔重送
      if (r.err === 'conflict') { CS.remote = r.body.remote; cloudMark('conflict'); if (manual) cloudConflict(); else toast('雲端有別的裝置上傳的進度，請到 記事本 → 系統 → 雲端存檔 選擇', 5000); return; }
      cloudMark('err', LTCloud.msg(r.err)); if (manual) toast(LTCloud.msg(r.err));
    }, function () { CS.busy = false; cloudMark('err', LTCloud.msg('net')); });
  }
  /* 把雲端的一份套用到這個對話 */
  function cloudLoad(key) {
    if (CS.busy) return; CS.busy = true; toast('從雲端讀取中…');
    CL.get(key).then(function (r) {
      CS.busy = false;
      if (!r.ok) { toast(r.err === 'not_found' ? '雲端沒有這份存檔' : LTCloud.msg(r.err)); return; }
      var d = null, o = null;
      try { d = JSON.parse(r.body.data); o = JSON.parse(d.save); new ENG.Game(D, o.eng); } catch (e) { o = null; }
      if (!d || !o || o.v !== 1) { toast('雲端這份存檔讀不出來'); return; }
      if (d.role && U.role && d.role !== U.role) { toast('這是另一張卡的存檔，不能載入'); return; }
      for (var c in (d.album || {})) albumAdd(c);
      if (U.mode === 'wait') Host.cancel();
      var same = key === ck();                                             // 同一個對話在別台的進度：聊天內容相同，最近送出與套用的紀錄照用
      if (!same) { o.sent = null; o.last = null; }
      Store.set(skey(), same ? d.save : JSON.stringify(o)); RW.load().then(function () { RW.clear(); });
      clearTimeout(CS.t); CS.t = 0; CS.remote = null;
      CL.setVer(ck(), key === ck() ? r.body.ver : 0).then(function () {
        closeModal(); showCG(null); $('choices').className = ''; U.lock = false; sprites([]);
        cloudMark(same ? 'ok' : ''); resume(o);
        if (same) Host.bak(U.conv, enc(d.save)); else save();          // 同一份就不再上傳，免得另一台下次存檔被當成衝突
        toast('已從雲端載入：' + (r.body.label || ''));
      });
    }, function () { CS.busy = false; toast(LTCloud.msg('net')); });
  }
  /* 打開有存檔的對話、或剛設定同步碼時：雲端沒有就上傳；有而且版本和這台上次同步的不同＝別的裝置玩過，讓玩家選 */
  function cloudCheck() {
    if (!cloudReady()) return;
    var k = ck();
    CL.list().then(function (r) {
      if (!r.ok || k !== ck() || !cloudReady()) return;
      var x = (r.body.items || []).filter(function (i) { return i.key === k; })[0];
      CL.ver(k).then(function (base) {
        if (!x) { if (base) CL.setVer(k, 0); cloudMark(''); cloudSoon(true); return; }
        if (x.ver === base) { cloudMark('ok'); return; }
        CS.remote = x; cloudMark('conflict'); if (U.mode === 'idle' || U.mode === 'talk') cloudConflict();
      });
    });
  }
  function cloudConflict() {
    var x = CS.remote; if (!x) return;
    var sv = loadSave(), mine = cloudLabel() + (sv && sv.at ? '（' + when(sv.at) + ' 存檔）' : '');
    phone('☁', '雲端和這台的進度不一樣，要用哪一份？\n\n雲端：' + (x.label || '（沒有說明）') + '（' + when(x.updated) + ' 上傳）\n這台：' + mine, [
      { t: '用雲端的進度', f: function () { cloudLoad(ck()); } },
      { t: '用這台的進度（覆蓋雲端）', f: function () { CL.setVer(ck(), x.ver).then(function () { CS.remote = null; CS.st = ''; cloudSoon(true); toast('會用這台的進度覆蓋雲端'); }); } },
      { t: '先不要決定', ghost: true }]);
  }
  function cloudSetCode(c) {
    clearTimeout(CS.t); CS.t = 0; CS.remote = null; CS.st = '';
    return CL.setCode(c).then(function () { CS.hostCode = CL.code(); Host.post({ t: 'cloud', code: CL.code() }); });
  }
  /* 宿主頁保管的同步碼（第三方儲存被清掉、或在別的面板遊戲設定過時用得上）：面板沒有就採用，面板有而不同就寫回去 */
  function cloudHost(h) {
    if (!CL) return;
    CL.load().then(function (c) {
      var hc = LTCloud.norm(h);
      if (!c && hc) CL.setCode(hc).then(function () { if (U.mode === 'title' && !G) title(); else cloudCheck(); });
      else if (c && hc !== c) Host.post({ t: 'cloud', code: c });
    });
  }
  function openCloud() {
    var m = $('modal'), c = CL ? CL.code() : '', html;
    if (!CL) html = '<p class="hint">展示模式不能用雲端存檔。</p>';
    else if (!c) html = '<p class="hint">開啟後，進度會自動上傳到雲端；換手機或電腦時，輸入同一組同步碼就能接著玩。不用註冊，也不會存你的名字或信箱。</p>' +
      '<button class="btn main" data-a="c-new">開啟雲端存檔（產生同步碼）</button>' +
      '<h4 style="margin-top:6cqw">已經有同步碼</h4><input id="c-in" class="cin" maxlength="24" placeholder="XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off"><button class="btn" data-a="c-set">使用這組同步碼</button>';
    else html = '<h4>同步碼</h4><p class="ccode">' + esc(LTCloud.fmt(c)) + '</p><p class="hint">同步碼像鑰匙，不要給別人。請複製或抄下來，換裝置時要用。</p>' +
      '<div class="acts" style="display:flex;gap:2cqw;margin:2cqw 0 4cqw"><button class="btn" data-a="c-copy">複製同步碼</button><button class="btn" data-a="c-auto">' + (CS.auto ? '關閉自動上傳' : '開啟自動上傳') + '</button></div>' +
      '<p class="hint" id="c-st">' + esc(cloudText()) + '</p>' +
      '<h4 style="margin-top:5cqw">這個對話</h4><div class="acts" style="display:flex;gap:2cqw;margin:2cqw 0 4cqw">' + (G && U.mode !== 'title' ? '<button class="btn" data-a="c-up">立刻上傳</button>' : '') + '<button class="btn" data-a="c-down">從雲端載入</button></div>' +
      '<h4>雲端上的存檔</h4><div id="c-list"><p class="hint">讀取中…</p></div>' +
      '<h4 style="margin-top:6cqw">這台裝置</h4><p class="hint">移除後這台不再上傳，雲端上的存檔還在。</p><button class="btn" data-a="c-off">在這台移除同步碼</button>';
    m.innerHTML = '<div class="m-hd"><h2>雲端存檔</h2><button class="x" data-a="close">✕</button></div><div class="m-bd">' + html + '</div>';
    m.style.background = ''; m.className = 'on';
    if (c) cloudList();
  }
  function cloudList() {
    CL.list().then(function (r) {
      var box = $('c-list'); if (!box) return;
      if (!r.ok) { box.innerHTML = '<p class="hint">' + esc(LTCloud.msg(r.err)) + '</p>'; return; }
      var it = r.body.items || [];
      box.innerHTML = it.length ? it.map(function (x) {
        return '<div class="crow"><span>' + esc(x.label || '（沒有說明）') + (x.key === ck() ? '<b>這個對話</b>' : '') + '<small>' + when(x.updated) + '</small></span><button class="btn" data-cl="' + esc(x.key) + '">載入</button><button class="btn ghost" data-cd="' + esc(x.key) + '">刪除</button></div>';
      }).join('') : '<p class="hint">這張卡在雲端還沒有存檔。</p>';
    });
  }
  function cloudAct(a, el) {
    if (!CL) return;
    if (a === 'c-new') cloudSetCode(LTCloud.genCode()).then(function () { openCloud(); toast('已開啟。請把同步碼複製或抄下來'); cloudCheck(); });
    else if (a === 'c-set') { var nc = LTCloud.norm($('c-in').value); if (!nc) return toast('同步碼格式不對（16 個英數字）'); cloudSetCode(nc).then(function () { openCloud(); if (G && U.mode !== 'title') cloudCheck(); else title(true); }); }
    else if (a === 'c-copy') { var t = LTCloud.fmt(CL.code()); try { navigator.clipboard.writeText(t).then(function () { toast('已複製同步碼'); }, function () { toast('複製失敗，請手動抄下來'); }); } catch (e) { toast('複製失敗，請手動抄下來'); } }
    else if (a === 'c-auto') { CS.auto = !CS.auto; Store.set('cloud.auto', CS.auto ? '1' : '0'); if (CS.auto) cloudSoon(true); else { clearTimeout(CS.t); CS.t = 0; if (CS.st === 'wait') CS.st = ''; } openCloud(); }
    else if (a === 'c-up') { if (CS.st === 'conflict') cloudConflict(); else cloudPut(true); }
    else if (a === 'c-down') phone('☁', '要用雲端的進度取代這台、這個對話的進度嗎？', [{ t: '載入雲端的進度', f: function () { cloudLoad(ck()); } }, { t: '取消', ghost: true, f: openCloud }]);
    else if (a === 'c-off') phone('☁', '要在這台裝置移除同步碼嗎？雲端上的存檔還在，之後輸入同一組同步碼就能再用。', [{ t: '移除', f: function () { cloudSetCode('').then(function () { toast('已移除同步碼'); if (U.mode === 'title' && !G) title(); }); } }, { t: '取消', ghost: true, f: openCloud }]);
  }
  function cloudFlush() { if (CS.t && CS.st === 'wait') { clearTimeout(CS.t); CS.t = 0; cloudPut(false, true); } }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') cloudFlush(); });
  window.addEventListener('pagehide', cloudFlush);

  /* ================= 背景、CG、立繪 ================= */
  var bgNow = '', bgFlip = false;
  function placeBg(place, slot, spot) {
    var P = D.PLACES[place], b = P.bg;
    if (spot && P.spots && P.spots[spot]) return { name: P.spots[spot], tint: '' };
    if (place === 'corridor') return { name: b.night, tint: slot < 2 ? 'morning' : '' };
    if (slot === 3) return { name: b.night || b.day, tint: b.night ? '' : 'night' };
    if (slot === 2) return { name: b.eve || b.day, tint: (b.eve || b.night === b.day) ? '' : 'eve' };
    return { name: b.day, tint: '' };
  }
  function setBg(name, tint) {
    $('tint').className = 'layer ' + (tint || '');
    if (name === bgNow) return;
    bgNow = name;
    var url = 'url(' + IMG + 'bg/xmas_bg_' + name + '.webp)';
    var a = $(bgFlip ? 'bg' : 'bg2'), b = $(bgFlip ? 'bg2' : 'bg');
    a.style.backgroundImage = url; a.style.opacity = 1; b.style.opacity = 0; bgFlip = !bgFlip;
    $('blur').style.backgroundImage = url;
  }
  function showCG(cg, back) {
    var el = $('cg');
    if (!cg) { el.className = 'layer'; U.cgOn = false; return; }
    el.style.backgroundImage = 'url(' + IMG + 'cg/' + cg + '.webp)';
    el.className = 'layer ' + (back ? 'back' : 'on');
    U.cgOn = !back;
    $('blur').style.backgroundImage = el.style.backgroundImage;
  }
  var DATE_FACE = { normal: 'normal', smile: 'smile', shy: 'shy', pout: 'normal', surprise: 'shy', sig: 'smile' };
  function sprFile(o) {
    var f = o.outfit === 'date' ? DATE_FACE[o.face] || 'normal' : o.face || 'normal';
    return IMG + 'char/xmas_char_' + o.id + '_' + (o.outfit === 'date' ? 'date' : 'daily') + '_' + f + '.webp';
  }
  /** list：[{id, outfit, face, cls}]，最多兩位。同一人換表情時新圖疊上去淡入 */
  function sprites(list) {
    var box = $('sprites'), n = list.length;
    list.forEach(function (o, i) {
      var key = sprFile(o) + '|' + (o.cls || '') + '|' + n + '|' + i;
      var old = box.querySelector('img[data-k="' + key + '"]');
      if (old && !old.dataset.dead) return;
      var m = D.SPR[o.id + '_' + (o.outfit === 'date' ? 'date' : 'daily')], head = n === 1 ? 27 : 21, w = head / m[1], h = w * 1.5;
      var x = n === 1 ? 50 : (i ? 73 : 27), y = n === 1 ? 20 : 26;
      var img = new Image();
      img.dataset.k = key; img.dataset.id = o.id; img.className = o.cls || ''; img.alt = '';
      img.style.cssText = 'width:' + w.toFixed(2) + 'cqw;left:' + (x - m[2] * w).toFixed(2) + 'cqw;top:' + (y - m[0] * h).toFixed(2) + 'cqw';
      img.onload = function () {
        img.classList.add('on');
        [].slice.call(box.querySelectorAll('img')).forEach(function (e) {
          if (e !== img && e.dataset.id === o.id && !e.dataset.dead) { e.dataset.dead = '1'; setTimeout(function () { e.remove(); }, 300); }
        });
      };
      img.src = sprFile(o);
      box.appendChild(img);
    });
    [].slice.call(box.querySelectorAll('img')).forEach(function (e) {
      if (!e.dataset.dead && !list.some(function (o) { return o.id === e.dataset.id; })) { e.dataset.dead = '1'; e.classList.remove('on'); setTimeout(function () { e.remove(); }, 300); }
    });
  }

  /* ================= 對話框與分頁 ================= */
  function say(name, text, kind) {
    var n = $('d-name'), t = $('d-text');
    n.textContent = name || ''; n.className = kind === 'you' ? 'you' : '';
    t.className = name ? '' : 'narr'; void t.offsetWidth; t.classList.add('fade');
    t.textContent = text; t.scrollTop = 0;
  }
  function logAdd(who, text, kind) { U.log.push({ w: who || '', t: text, k: kind || '', n: ++U.lseq }); if (U.log.length > 80) U.log.shift(); }
  function chunks(text, max) {
    var out = [], cur = '';
    text.split(/(?<=[。！？!?…]」?|」)/).forEach(function (s) {
      if (cur && (cur + s).length > max) { out.push(cur); cur = ''; }
      cur += s;
    });
    if (cur) out.push(cur);
    return out;
  }
  function play(pages, done) {
    // 一頁最多約四行；太長的自動拆頁（CG 與表情沿用）
    var out = [];
    pages.forEach(function (p) {
      var parts = p.text.length > 84 ? chunks(p.text, 84) : [p.text];
      parts.forEach(function (t, i) { var o = {}; for (var k in p) o[k] = p[k]; o.text = t; if (i) { delete o.bg; delete o.cg; } out.push(o); });
    });
    U.mode = 'pages'; U.pages = out; U.pi = 0; U.done = done;
    $('chips').innerHTML = ''; showPage(); bar();
  }
  function showPage() {
    var p = U.pages[U.pi];
    if (p.bg) { showCG(null); setBg(p.bg, ''); }
    if (p.cg) { showCG(p.cg); sprites([]); albumAdd(p.cg); }
    if (p.who && !U.cgOn) { U.face = p.face || 'normal'; sprites([{ id: p.who, outfit: U.outfit, face: U.face }]); }
    var name = p.you ? '你' : p.who ? (p.anon ? '？？？' : H(p.who).short) : '';
    say(name, p.text, p.you ? 'you' : '');
    if (!p.nolog) logAdd(name, p.text, p.you ? 'you' : '');
    var pg = $('d-pg'); pg.textContent = U.pages.length > 1 ? (U.pi + 1) + ' / ' + U.pages.length : '';
    pg.className = U.pi < U.pages.length - 1 ? 'more' : '';
  }
  function next() {
    if (U.mode !== 'pages' || U.lock) return;
    if (U.pi < U.pages.length - 1) { U.pi++; showPage(); return; }
    var d = U.done; U.done = null; U.pages = []; $('d-pg').textContent = ''; $('d-pg').className = '';
    if (d) d();
  }

  /* ================= 頂欄與提示 ================= */
  function top() {
    var s = G.s, left = G.daysLeft();
    $('c-date').textContent = G.dateLabel();
    $('c-slot').textContent = s.scene && s.scene.home ? '深夜' : C.slotNames[s.slot];
    $('c-left').innerHTML = left > 0 ? '距聖誕夜<br><b>' + left + '</b> 天' : '<b>聖誕夜</b>';
    $('c-money').textContent = yen(s.money);
    var mv = G.mapView(), bang = Object.keys(mv).some(function (p) { return mv[p].bang && !mv[p].here; });
    document.querySelector('[data-open="map"]').className = bang && U.mode === 'idle' ? 'bang' : '';
    $('snow').className = 'layer' + (s.day === C.finalDay ? ' on' : '');
  }
  var toastT = 0;
  function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, ms || 2400); }
  function heart(n) { var h = $('heart'); h.textContent = n > 0 ? '♥' : '💔'; h.style.color = '#e8848f'; h.className = ''; void h.offsetWidth; h.className = 'up'; }
  function phone(icon, text, btns) {
    var m = $('modal');
    m.innerHTML = '<div class="phone"><div class="ic">' + icon + '</div><p>' + esc(text) + '</p>' +
      btns.map(function (b, i) { return '<button class="btn' + (b.ghost ? ' ghost' : '') + '" data-i="' + i + '">' + esc(b.t) + '</button>'; }).join('') + '</div>';
    m.className = 'on';
    [].slice.call(m.querySelectorAll('button')).forEach(function (el) { el.onclick = function () { closeModal(); var f = btns[+el.dataset.i].f; if (f) f(); }; });
  }
  function closeModal() { var m = $('modal'); m.className = ''; m.innerHTML = ''; m.style.background = ''; }

  /* ================= 底部按鈕 ================= */
  function bar() {
    var b = $('bar'), s = G.s, html = '';
    clearInterval(U.timer);
    if (U.mode === 'idle') {
      if (G.isFinalSlot()) {
        html = s.xmas ? '<button class="main grow" data-a="xmas">前往' + D.PLACES[H(s.xmas).events.e4.place].short + '赴約 ▸</button>'
          : '<button class="main grow" data-a="solo">一個人過聖誕夜 ▸</button>';
      } else {
        html = '<button data-a="map">🗺 去別的地方</button>';
        if (s.place === C.workPlace && C.workSlots.indexOf(s.slot) >= 0) html += '<button data-a="work">打工 +' + yen(C.wage) + '</button>';
        if (D.PLACES[s.place].shop) html += '<button data-a="shop">🎁 買禮物</button>';
        html += '<button class="main grow" data-a="rest">度過這個時段 ▸</button>';
      }
    } else if (U.mode === 'pages') {
      html = '<button class="grow" data-a="next">點對話框繼續 ▼</button>';
    } else if (U.mode === 'choice') {
      html = '<div class="wait">請選擇你的回應</div>';
    } else if (U.mode === 'talk') {
      html = '<input id="inp" maxlength="500" placeholder="對' + H(s.scene.id).short + '說些什麼，或描述你的動作" enterkeyhint="send"><button data-a="send">送出</button>' +
        (s.ended && s.ended.type === 'e4' && !s.scene.home ? '<button data-a="home" title="帶她回你的房間">🏠</button>' : '') +
        '<button class="main" data-a="end">' + (s.ended ? '迎接早晨 ▸' : '結束這段 ▸') + '</button>';
    } else if (U.mode === 'wait') {
      html = '<div class="wait"><span id="w-t" class="dots">等待' + H(s.scene.id).short + '的回覆</span></div><span id="w-b"></span>';
    }
    b.innerHTML = html;
    if (U.mode === 'talk') { var inp = $('inp'); inp.onkeydown = function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } }; }
    if (U.mode === 'wait') U.timer = setInterval(waitTick, 1000);
    top();
  }
  function waitTick() {
    var sec = Math.round((Date.now() - U.waitAt) / 1000), t = $('w-t'), wb = $('w-b');
    if (!t) return;
    if (sec >= 20) t.textContent = '等待回覆 ' + sec + ' 秒' + (sec >= 60 ? '（可能卡住了）' : '');
    if (sec >= 40 && !wb.innerHTML) {
      wb.innerHTML = (Host.demo ? '' : '<button data-a="chat">核對回覆</button> ') + '<button data-a="giveup">結束等待</button>';
      wb.style.cssText = 'display:flex;gap:2cqw';
    }
  }

  /* ================= 待機：在某個地點、還沒做事 ================= */
  function idle() {
    var s = G.s;
    U.mode = 'idle'; U.outfit = 'daily'; showCG(null); $('choices').className = '';
    if (s.acted && !s.scene) { advance(); return; }
    if (G.isFinalSlot()) return xmasIdle();
    var here = G.presentAt(s.place), P = D.PLACES[s.place], lines = [P.desc];
    var spot = here.map(function (id) { return G.whereIs(id).spot; }).filter(Boolean)[0];
    var b = placeBg(s.place, s.slot, spot); setBg(b.name, b.tint);
    sprites(here.slice(0, 2).map(function (id) { return { id: id, outfit: G.whereIs(id).outfit, face: 'normal', cls: s.h[id].stage === 0 ? 'shade' : 'dim' }; }));
    var known = here.filter(function (id) { return s.h[id].stage >= 1; }), strangers = here.length - known.length;
    if (known.length) lines.push(known.map(function (id) { return H(id).short; }).join('和') + '在這裡。');
    if (strangers) lines.push(known.length ? '還有一個不認識的女生。' : '有個不認識的女生。');
    if (!here.length) lines.push(s.place === 'home' ? '今天要去哪裡呢？' : '這個時段，這裡沒有你要找的人。');
    s.appts.forEach(function (a) {
      if (a.day === s.day && a.slot === s.slot && !a.met && a.place !== s.place) lines.push('〔約定〕這個時段和' + H(a.id).short + '約在' + D.PLACES[a.place].short + '。');
    });
    say('', lines.join('\n'));
    $('d-pg').textContent = ''; $('d-pg').className = '';
    $('chips').innerHTML = here.map(function (id) {
      var h = s.h[id], evk = G.nextEvent(id), w = G.whereIs(id), stranger = h.stage === 0;
      return '<button class="chip' + (evk ? ' bang' : '') + (stranger ? ' stranger' : '') + '" data-id="' + id + '"><img src="' + faceUrl(id, w.outfit) + '" alt="">' +
        (stranger ? '？？？' : H(id).short) + '<small>' + (w.via === 'date' ? '約會' : stranger ? (evk ? '搭話' : '不認識') : '找她') + '</small></button>';
    }).join('');
    bar();
  }

  /* ================= 見面與事件 ================= */
  function approach(id) {
    if (U.mode !== 'idle') return;
    var wasStranger = G.s.h[id].stage === 0, r = G.approach(id);
    if (!r.ok) { toast(r.reason === 'stranger' ? '你還不認識她。也許該在別的地方、別的時機認識。' : r.msg); return; }
    U.outfit = r.scene.outfit; $('chips').innerHTML = '';
    if (r.event) { runEvent(id, r.scene.ev, wasStranger); save(); return; }
    var g = EVT.GREET[id], set = r.scene.type === 'date' ? g.date : g[Math.min(3, Math.max(1, G.s.h[id].stage))], line = pick(set);
    U.face = line[0];
    sprites([{ id: id, outfit: U.outfit, face: U.face }]);
    logAdd(H(id).short, line[1]);
    talk(H(id).short, line[1]);
    save();
  }
  function runEvent(id, key, anon) {
    var e = H(id).events[key], lastWho = -1;
    e.pages.forEach(function (p, i) { if (p.who) lastWho = i; });
    var pages = e.pages.map(function (p, i) { var o = {}; for (var k in p) o[k] = p[k]; if (anon && p.who && i < lastWho) o.anon = true; return o; });
    if (!pages[0].who) sprites([]);
    play(pages, function () { choices(id, key); });
  }
  function choices(id, key) {
    var e = H(id).events[key], box = $('choices');
    U.mode = 'choice';
    box.innerHTML = e.options.map(function (o, i) { return '<button data-i="' + i + '">' + esc(o.text) + '</button>'; }).join('');
    box.className = 'on'; bar();
    [].slice.call(box.children).forEach(function (el) {
      el.onclick = function () {
        var i = +el.dataset.i, opt = e.options[i], r = G.choose(i);
        if (!r.ok) return;
        box.className = ''; albumAdd(e.cg);
        if (r.favor > 0) heart(1);
        logAdd('你', opt.text, 'you');
        if (e.talkBg === 'cg') showCG(e.cg, true); else showCG(null);
        U.face = r.favor >= 8 ? 'smile' : r.favor > 0 ? 'normal' : 'pout';
        sprites([{ id: id, outfit: U.outfit, face: U.face }]);
        talk('你', opt.text.replace(/^（|）$/g, ''), 'you');
        if (key === 'e2') toast('可以約' + H(id).short + '出去了（記事本 → 她們）', 3600);
        save();
      };
    });
  }
  /** 進入自由對話。先顯示一句（她的招呼或你剛選的回應） */
  function talk(name, text, kind) {
    U.mode = 'talk';
    say(name, text, kind);
    $('d-pg').textContent = ''; $('d-pg').className = '';
    bar();
    if (!U.hinted) { U.hinted = true; toast('可以自由打字和她說話；聊完按「結束這段」', 4200); }
  }
  function send() {
    var inp = $('inp'), sc = G.s.scene; if (!inp || !sc || U.mode !== 'talk') return;
    var text = inp.value.trim(); if (!text) return;
    var pre = RW.snap(), header = G.buildHeader(), no = G.s.sendNo;
    U.sent = { no: no, sk: sceneKey() }; RW.sent('send#' + no, pre);
    chk = ''; U.mode = 'wait'; U.waitAt = Date.now();
    logAdd('你', text, 'you'); say('你', text, 'you'); bar(); save();
    Host.send(text, header, no, { id: sc.id, short: H(sc.id).short });
  }
  Host.onReply = function (no, raw) {
    if (U.mode !== 'wait' || !G || !G.s.scene || no !== G.s.sendNo) return;
    var fp = Host.afp(raw, no);
    RW.beforeEvents({ id: fp, pu: 'send#' + no });
    applyReply(no, raw, fp);
  };
  function applyReply(no, raw, fp) {
    U.last = { no: no, fp: fp };
    // 有些模型會把中文句子裡的逗號、問號、驚嘆號、冒號寫成半形，顯示前換回全形
    raw = raw.replace(/([\u4e00-\u9fff」』）])([,?!:;])(?=[\u4e00-\u9fff「『（……」]|$)/gm, function (m, a, c) { return a + { ',': '，', '?': '？', '!': '！', ':': '：', ';': '；' }[c]; });
    var sc = G.s.scene, p = ENG.parseReply(raw, D, sc.id), res = G.applyReply(p), pages = [];
    p.segs.forEach(function (sg) {
      if (sg.type === 'say' && sg.id === sc.id) pages.push({ who: sg.id, face: sg.face, text: sg.text });
      else if (sg.type === 'say') pages.push({ text: H(sg.id).short + '：' + sg.text });
      else pages.push({ text: sg.text });
    });
    if (!pages.length) { U.mode = 'talk'; bar(); save(); toast('這則回覆是空的，請再說一次'); return; }
    if (res.voided) toast('不在場的人開口了，這一則不計好感', 3200);
    else if (res.favor) setTimeout(function () { heart(res.favor); }, 400);
    save();
    play(pages, function () { U.mode = 'talk'; $('d-pg').textContent = ''; bar(); var i = $('inp'); if (i && window.matchMedia('(hover:hover)').matches) i.focus(); });
  }
  /* 面板沒有在等回覆時，宿主送來的聊天內容：看最近送出的那一則，畫面上的回覆是不是和面板套用過的不一樣。
     不一樣有三種：重說／改寫（套用過別的版本）、結束等待之後才寫完、等待途中重新整理（都還沒套用）。
     要連續兩次讀到相同內容才動手（請宿主每秒重送），而且人還在送出那一則時的同一段對話裡 */
  var chk = '';
  Host.onStory = function (items, busy) {
    var no = G && U.sent ? U.sent.no : 0, raw = null, fp = '';
    if (no && !busy && no === G.s.sendNo && U.mode !== 'wait' && U.mode !== 'title') raw = Host.replyOf(items, no);
    if (raw) fp = Host.afp(raw, no);
    if (!raw || (U.last && U.last.no === no && U.last.fp === fp)) { if (chk) { chk = ''; Host.poll(false); } return; }
    if (fp !== chk) { chk = fp; Host.poll(true); return; }
    chk = ''; Host.poll(false);
    var applied = !!(U.last && U.last.no === no), same = !!G.s.scene && sceneKey() === U.sent.sk && (U.mode === 'talk' || (applied && U.mode === 'pages'));
    if (!same) {
      // 已經離開那段對話：不動進度。把快照紀錄裡那則回覆的指紋換成新的，免得之後被當成回溯
      if (applied) { var old = U.last.fp; RW._log().forEach(function (e) { if (e.kind === 'a' && e.fp === old) e.fp = fp; }); }
      U.last = { no: no, fp: fp }; save(); return;
    }
    var r = RW.beforeEvents({ id: fp, pu: 'send#' + no });
    if (applied && r !== 'redo') { U.last = { no: no, fp: fp }; save(); return; }   // 找不到套用前的快照：不重複加分，維持原樣
    U.mode = 'wait'; applyReply(no, raw, fp);
  };
  Host.onFail = function (msg) { if (U.mode === 'wait') toast(msg, 4000); };
  /* 換 AI 模型：共用模組 lt-model-ui.js（視窗）＋ 宿主端 loader/lt-model.js（代點平台的模型選單） */
  function modelName() { return (window.LTModelUI && window.LTModelUI.current()) || '選擇 AI 模型'; }
  if (window.LTModelUI && !Host.demo) window.LTModelUI.init({ post: function (m) { Host.post(m); }, toast: function (t) { toast(t, 3200); },
    busy: function () { return U.mode === 'wait'; },
    recommend: [{ family: 'DeepSeek V4 Flash', note: '便宜、速度快，實測格式穩定' }, { family: 'Claude Sonnet 5.5', note: '文筆最好，扣點較多' }] });
  Host.onModel = function () { [].slice.call(document.querySelectorAll('.mdl')).forEach(function (el) { el.textContent = modelName(); }); };
  function giveUp() { Host.cancel(); U.mode = 'talk'; bar(); toast('已結束等待。這一則沒有算進去，可以再說一次'); }

  /* ================= 時間推進 ================= */
  function advance() {
    if (U.lock) return;
    var r = G.endSlot();
    if (!r.ok) { toast(r.msg); return; }
    save(); U.lock = true;
    var f = $('flash'), left = G.daysLeft();
    f.innerHTML = '<b>' + G.dateLabel() + '</b><span>' + C.slotNames[G.s.slot] + '</span><i>' + (G.isFinalSlot() ? '聖誕夜' : left > 0 ? '距聖誕夜 ' + left + ' 天' : '今晚就是聖誕夜') + '</i>';
    f.className = 'on';
    setTimeout(function () { sprites([]); idle(); }, 320);
    setTimeout(function () { f.className = ''; U.lock = false; notices(); }, 1500);
  }
  function notices() {
    var list = G.takeNotices(); save();
    (function one() {
      var n = list.shift(); if (!n) return;
      if (n.type === 'lure') phone('📱', n.text, [{ t: '知道了', f: one }]);
      else { toast(n.text, 3200); one(); }
    })();
  }

  /* ================= 聖誕夜與結局 ================= */
  function xmasIdle() {
    var s = G.s;
    if (s.ended) return resumeEnded();
    sprites([]); $('chips').innerHTML = '';
    if (s.xmas) {
      setBg('station_night', '');
      say('', '十二月二十四日，傍晚。\n街上的燈全亮了，雪開始落下。' + H(s.xmas).short + '在' + D.PLACES[H(s.xmas).events.e4.place].short + '等你。' +
        (s.gifts.length ? '' : '\n（你還沒有準備禮物。）'));
    } else {
      setBg('home_night', '');
      say('', '十二月二十四日，傍晚。\n窗外的街道很熱鬧。今晚，你沒有約任何人。');
    }
    bar();
  }
  function goXmas() {
    var s = G.s, r = G.resolveXmas(), en = r.ended; save();
    U.outfit = 'date';
    if (en.type === 'solo') { play(EVT.endingPages(D, 'solo'), endCard); return; }
    var pages;
    if (en.type === 'e4') { pages = EVT.e4Pages(D, en.id, (s.h[en.id].ev.e3 || {}).opt || 0, en.gift); albumAdd(en.cg); }
    else {
      var first = H(en.id).events.e4.pages[0];
      pages = [{ bg: first.bg, text: first.text }].concat(EVT.endingPages(D, 'date', en.id));
    }
    play(pages, function () {
      showCG(null); U.face = 'smile'; sprites([{ id: en.id, outfit: 'date', face: 'smile' }]);
      talk('', xmasHint());
    });
  }
  function xmasHint() { var s = G.s; return s.ended.type === 'e4' && !s.scene.home ? '聖誕夜還很長。可以按 🏠 帶她回你的房間；想說的話說完之後，按「迎接早晨」。' : '聖誕夜還很長。想說的話說完之後，按「迎接早晨」。'; }
  /* 成為戀人之後帶她回房間：只換場景，結局不變 */
  function goHome() {
    var id = G.s.scene.id, r = G.goHome(); if (!r.ok) return toast(r.msg);
    save(); sprites([]); top();
    play([{ bg: 'home_night', text: '你們並肩走回櫻町。雪還在下，她的手一直放在你的口袋裡。' }, { text: '門關上之後，街上的聖誕歌聲變得很遠。房間裡只剩下兩個人。' }], function () {
      sprites([{ id: id, outfit: 'date', face: 'shy' }]); talk('', '（聖誕夜的深夜，你的房間。）');
    });
  }
  function resumeEnded() {
    var en = G.s.ended;
    if (G.s.scene && en.id) {
      U.outfit = 'date'; setBg(placeBg(en.place, 3).name, ''); sprites([{ id: en.id, outfit: 'date', face: 'smile' }]);
      talk('', G.s.scene.home ? '（聖誕夜的深夜，你的房間。）' : xmasHint());
    } else endCard();
  }
  function endCard() {
    var en = G.s.ended, m = $('modal'), t, sub;
    G.s.scene = null; G.s.over = true; save(); U.mode = 'over';
    if (en.type === 'e4') { t = '和' + H(en.id).short + '的聖誕夜'; sub = '你們成為了戀人。' + (en.gift === 'wish' ? '她把你送的' + D.GIFTS[en.giftId].name + '抱在懷裡。' : ''); }
    else if (en.type === 'date') { t = '和' + H(en.id).short + '的聖誕夜'; sub = '還差一點點。明年，也許會不一樣。'; }
    else { t = '一個人的聖誕夜'; sub = '櫻花都的二十一天結束了。'; }
    m.innerHTML = '<div class="end"><h2>' + esc(t) + '</h2><p>' + esc(sub) + '<br>Merry Christmas.</p>' +
      '<button class="btn main" data-a="album">回顧相冊</button>' + (en.id ? '<button class="btn" data-a="unend">← 回到聖誕夜，再多待一會</button>' : '') +
      '<button class="btn" data-a="newgame">重新開始（相冊會保留）</button></div>';
    m.className = 'on';
    if (en.cg) { m.style.background = 'linear-gradient(rgba(13,17,32,.55),rgba(13,17,32,.9)),url(' + IMG + 'cg/' + en.cg + '.webp) center/cover'; }
  }

  /* 結局卡按錯了：回到聖誕夜那一段對話（在街上或房間裡，看結局卡之前在哪）。結局本身不變 */
  function unEnd() {
    var en = G.s.ended; if (!en || !en.id) return;
    G.s.scene = { id: en.id, type: 'xmas', phase: 'talk', gained: 0, base: 0, floor: 0, cap: 0, outfit: 'date', spot: null };
    if (en.place === 'home') { G.s.scene.home = true; G.s.place = 'home'; }
    G.s.over = false; save(); closeModal(); top(); resumeEnded();
  }

  /* ================= 地圖 ================= */
  function openMap() {
    var mv = G.mapView(), m = $('modal'), html = '';
    Object.keys(D.PLACES).forEach(function (pid) {
      var P = D.PLACES[pid], v = mv[pid], who = '';
      v.heroines.forEach(function (x) { if (!x.stranger) who += '<img src="' + faceUrl(x.id, G.whereIs(x.id).outfit) + '" alt="">'; else who += '<i>？</i>'; });
      for (var i = 0; i < v.unknown; i++) who += '<i>？</i>';
      html += '<button class="pin' + (v.here ? ' here' : '') + (v.bang ? ' bang' : '') + '" data-p="' + pid + '" style="left:' + P.xy[0] + '%;top:' + P.xy[1] + '%">' +
        '<span class="who">' + who + '</span><span class="lab">' + P.short + '</span></button>';
    });
    m.innerHTML = '<div class="m-hd"><h2>櫻花都</h2><span class="hint" style="margin-left:3cqw">' + G.dateLabel() + ' ' + C.slotNames[G.s.slot] + '</span><button class="x" data-a="close">✕</button></div>' +
      '<div id="map" class="t' + G.s.slot + '"><div class="img" style="background-image:url(' + IMG + 'ui/xmas_map' + (G.s.slot < 2 ? '_day' : '') + '.webp)"></div>' + html + '</div>' +
      '<div id="map-foot">同一個時段內換地點不花時間。頭像＝她現在在那裡；「？」＝有你還不認識的人；「！」＝現在去會發生事件。</div>';
    m.style.background = ''; m.className = 'on';
  }
  function goPlace(pid) {
    if (U.mode !== 'idle' || G.isFinalSlot()) { toast(G.isFinalSlot() ? '今晚是聖誕夜' : '先結束這一段，才能去別的地方'); return; }
    G.goto(pid); save(); closeModal(); sprites([]); idle();
  }

  /* ================= 記事本 ================= */
  var RUMOR = { kaoru: '同班的女生，平日上午在社會學部上課。', akari: '商業區轉角有間古著店「月白」，店主是位年長的女性。', yukino: '櫻守神社有位巫女，聽說也是櫻都大學的學生。',
    kaho: '灣岸遊樂園的溜冰場，有位很受小朋友歡迎的教練。', rei: '娛樂區的劇本殺店「迷廊」，主持人相當有名。', chiaki: '住你隔壁的上班族，總是深夜才回來。' };
  function openNote(tab) {
    if (tab) U.tab = tab;
    if (!{ her: 1, sch: 1, log: 1, sys: 1 }[U.tab]) U.tab = 'her';
    var m = $('modal'), tabs = [['her', '她們'], ['sch', '行程表'], ['log', '對話紀錄'], ['sys', '系統']];
    m.innerHTML = '<div class="m-hd"><h2>記事本</h2><button class="x" data-a="close">✕</button></div><div class="m-tabs">' +
      tabs.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (U.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div class="m-bd">' +
      ({ her: noteHer, sch: noteSch, log: noteLog, sys: noteSys })[U.tab]() + '</div>';
    m.style.background = ''; m.className = 'on';
  }
  function hearts(id) { var n = G.hearts(id), o = ''; for (var i = 0; i < 5; i++) o += i < n ? '♥' : '<i>♥</i>'; return '<span class="hearts">' + o + '</span>'; }
  function noteHer() {
    var s = G.s, html = '';
    if (G.inWindow(C.inviteWindow) && !s.xmas) html += '<p class="hint">🎄 聖誕夜的邀約，現在到 12/23 之間可以提出。</p>';
    else if (s.day < C.inviteWindow[0]) html += '<p class="hint">🎄 聖誕夜的邀約，12/21 起可以提出。</p>';
    D.ORDER.forEach(function (id) {
      var h = s.h[id], Hh = H(id);
      if (h.stage === 0) { html += '<div class="card unknown"><img src="' + faceUrl(id) + '" alt=""><div><h3>？？？</h3><div class="hint">' + RUMOR[id] + '</div></div></div>'; return; }
      var ap = s.appts.filter(function (a) { return a.id === id; })[0], acts = '', tags = '';
      if (s.xmas === id) tags += '<span class="tag">🎄 聖誕夜已約好</span>';
      if (ap) tags += '<span class="tag red">📅 ' + G.dateLabel(ap.day) + C.slotNames[ap.slot] + '・' + D.PLACES[ap.place].short + '</span>';
      if (h.stage >= C.dateMinStage && !ap && !G.isFinalSlot()) acts += '<button class="btn" data-book="' + id + '">約她</button>';
      if (G.inWindow(C.inviteWindow) && !s.xmas && !h.xmasCancelled) acts += '<button class="btn main" data-invite="' + id + '">邀她過聖誕夜</button>';
      if (s.xmas === id && !s.ended) acts += '<button class="btn" data-cancel="' + id + '">取消聖誕夜的約</button>';
      var wish = '';
      if (h.wishKnown) { var gid = Object.keys(D.GIFTS).filter(function (k) { return D.GIFTS[k].wish === id; })[0]; wish = '<div class="hint">想要的東西：' + D.GIFTS[gid].name + (s.gifts.indexOf(gid) >= 0 ? '（已買）' : '') + '</div>'; }
      var facts = h.confirmed.concat(h.facts).slice(-6);
      html += '<div class="card"><img src="' + faceUrl(id) + '" alt=""><div style="flex:1"><h3>' + Hh.name + '<small>' + Hh.age + ' 歲・' + Hh.role + '</small></h3>' +
        '<div class="st">' + D.STAGES[h.stage].name + '　' + hearts(id) + '</div>' + (tags ? '<div style="margin-top:1cqw">' + tags + '</div>' : '') + wish +
        (facts.length ? '<ul>' + facts.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' : '') +
        (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div></div>';
    });
    return html;
  }
  function noteSch() {
    var s = G.s, d = U.schDay, v = G.scheduleView(d), html;
    html = '<div class="pager"><button data-day="-1"' + (d <= 0 ? ' disabled' : '') + '>◀</button><b>' + G.dateLabel(d) + (d === s.day ? '・今天' : '') + '</b><button data-day="1"' + (d >= C.finalDay ? ' disabled' : '') + '>▶</button></div>' +
      '<table class="sch"><tr><th></th>' + C.slotNames.map(function (n, i) { return '<th class="' + (d === s.day && i === s.slot ? 'now' : '') + '">' + n + '</th>'; }).join('') + '</tr>';
    D.ORDER.forEach(function (id) {
      html += '<tr><td>' + nameOf(id) + '</td>' + v[id].map(function (c, i) {
        var now = d === s.day && i === s.slot ? ' now' : '';
        if (c.state === 'unknown') return '<td class="q' + now + '">？</td>';
        if (c.state === 'absent') return '<td class="no' + now + '">—</td>';
        return '<td class="' + (c.via === 'date' || c.via === 'xmas' ? 'date' : '') + now + '">' + D.PLACES[c.place].short + '</td>';
      }).join('') + '</tr>';
    });
    return html + '</table><p class="hint" style="margin-top:3cqw">今天的行程，認識的人都看得到。之後的日子只顯示你已經知道的：親眼看過、她說過，或你們約好的。「？」＝還不知道；「—」＝那個時段遇不到她；紅字＝和你有約。</p>';
  }
  function noteLog() {
    if (!U.log.length) return '<p class="hint">還沒有對話。</p>';
    return '<div class="log">' + U.log.map(function (l) { return '<p class="' + l.k + '">' + (l.w ? '<b>' + esc(l.w) + '</b>' : '') + esc(l.t) + '</p>'; }).join('') + '</div>';
  }
  function noteSys() {
    return '<h4>存檔</h4><p class="hint">進度自動存在這個瀏覽器（' + Store.mode + '）。換裝置或清除網站資料前，先匯出存檔碼。</p>' +
      '<textarea class="code" id="code" placeholder="存檔碼會出現在這裡；要匯入就把存檔碼貼進來"></textarea>' +
      '<div class="acts" style="display:flex;gap:2cqw;margin:2cqw 0 5cqw"><button class="btn" data-a="export">匯出並複製</button><button class="btn" data-a="import">匯入</button></div>' +
      (CL ? '<h4>雲端存檔</h4><p class="hint">' + (cloudOn() ? '已開啟。' + esc(cloudText()) : '換手機或電腦也能接著玩，用一組同步碼就好。') + '</p><button class="btn" data-a="cloud">☁ 雲端存檔</button><div style="height:5cqw"></div>' : '') +
      '<h4>重新開始</h4><p class="hint">回到 12/4。相冊會保留。</p><button class="btn" data-a="newgame">重新開始</button>' +
      (Host.demo ? '' : '<h4 style="margin-top:5cqw">AI 模型</h4><p class="hint">每則對話的扣點依模型而定。便宜又穩定的是 DeepSeek V4 Flash；文筆最好的是 Claude Sonnet 5.5。</p><button class="btn" data-a="model">🤖 <span class="mdl">' + esc(modelName()) + '</span></button>' +
        '<h4 style="margin-top:5cqw">原生聊天</h4><button class="btn" data-a="chat">回聊天頁</button>') +
      '<p class="hint" style="margin-top:6cqw">面板 ' + window.XMAS_BUILD + (Host.demo ? '・展示模式（沒有連上 LunaTalk，回覆是內建的假回覆）' : '') + '</p>';
  }

  /* ---------- 約她 ---------- */
  var BK = null;
  function openBook(id) {
    var s = G.s; BK = BK && BK.id === id ? BK : { id: id, day: Math.min(s.day + 1, C.finalDay - 1), slot: 1, place: 'sakuramichi' };
    var m = $('modal'), days = '', slots = '', places = '';
    for (var d = s.day; d <= C.finalDay; d++) {
      if (d === C.finalDay) continue;
      days += '<button data-bd="' + d + '" class="' + (BK.day === d ? 'on' : '') + '">' + G.dateLabel(d).replace('（', ' ').replace('）', '') + '</button>';
    }
    C.slotNames.forEach(function (n, i) { slots += '<button data-bs="' + i + '" class="' + (BK.slot === i ? 'on' : '') + (s.appts.some(function (a) { return a.day === BK.day && a.slot === i; }) ? ' busy' : '') + '">' + n + '</button>'; });
    Object.keys(D.DATE_PLACES).forEach(function (p) {
      var dp = D.DATE_PLACES[p]; if (dp.minStage && s.h[id].stage < dp.minStage) return;
      places += '<button data-bp="' + p + '" class="' + (BK.place === p ? 'on' : '') + '">' + D.PLACES[p].short + (dp.cost ? ' ' + yen(dp.cost) : '') + '</button>';
    });
    var chk = G.canBook(id, BK.day, BK.slot, BK.place);
    m.innerHTML = '<div class="m-hd"><h2>約' + H(id).short + '</h2><button class="x" data-a="back">✕</button></div><div class="m-bd">' +
      '<h4>哪一天</h4><div class="pick">' + days + '</div><h4>時段</h4><div class="pick">' + slots + '</div><h4>地點</h4><div class="pick">' + places + '</div>' +
      '<p class="hint">約會時她會穿約會服，氣氛也比平常好；花錢的地點效果更好。錢在約的當下付，爽約不退，她也會難過。同一個人至少隔 ' + C.dateCooldown + ' 天才能再約。</p>' +
      '<p style="margin-top:4cqw">' + (chk.ok ? G.dateLabel(BK.day) + C.slotNames[BK.slot] + '，' + D.PLACES[BK.place].short + (chk.cost ? '（' + yen(chk.cost) + '）' : '') : '<span style="color:#ffc9cf">' + esc(chk.msg) + '</span>') + '</p>' +
      '<button class="btn main" data-a="dobook"' + (chk.ok ? '' : ' disabled') + '>就這樣約</button></div>';
    m.style.background = ''; m.className = 'on';
  }
  function invite(id) {
    var place = D.PLACES[H(id).events.e4.place].short;
    phone('🎄', '要邀' + H(id).short + '一起過聖誕夜嗎？答應之後就不能再約別人（取消會讓她很受傷）。', [
      { t: '邀她', f: function () {
        var r = G.inviteXmas(id); save();
        if (!r.ok) { toast(r.msg); return; }
        if (r.accepted) phone('💌', H(id).short + '答應了。12/24 傍晚，在' + place + '見。', [{ t: '好', f: function () { openNote('her'); } }]);
        else phone('💭', H(id).short + '有點為難地婉拒了。' + (r.why === 'stage' ? '也許你們還不夠熟。' : ''), [{ t: '知道了', f: function () { openNote('her'); } }]);
        top();
      } }, { t: '再想想', ghost: true, f: function () { openNote('her'); } }]);
  }

  /* ---------- 商店 ---------- */
  function openShop() {
    var s = G.s, m = $('modal'), html = '';
    Object.keys(D.GIFTS).forEach(function (gid) {
      var g = D.GIFTS[gid], own = s.gifts.indexOf(gid) >= 0, who = g.wish && s.h[g.wish].wishKnown ? '<span class="tag">' + H(g.wish).short + '想要的</span>' : '';
      html += '<div class="row-item"><div class="g">' + g.name + ' ' + who + '</div><div class="p">' + yen(g.price) + '</div>' +
        '<button class="btn' + (own ? '' : ' main') + '" data-buy="' + gid + '"' + (own || s.money < g.price ? ' disabled' : '') + '>' + (own ? '已買' : '買') + '</button></div>';
    });
    m.innerHTML = '<div class="m-hd"><h2>流光百貨・禮品樓層</h2><button class="x" data-a="close">✕</button></div><div class="m-bd"><p class="hint">手上有 ' + yen(s.money) +
      '。買東西不花時間。聖誕夜會把禮物送給一起過的人；送到她最想要的，她會特別高興（熟了之後她會提到想要什麼）。</p>' + html + '</div>';
    m.style.background = ''; m.className = 'on';
  }

  /* ================= 相冊 ================= */
  var COND = ['第一次遇見她', '和她更熟之後', '12/14～12/21，她有心事的時候', '和心動的她一起過聖誕夜'];
  function openAlbum() {
    var m = $('modal'), html = '', got = 0;
    D.ORDER.forEach(function (id) {
      var met = (G && G.s.h[id].stage >= 1) || U.album['xmas_cg_' + id + '_01'];
      html += '<h3>' + (met ? H(id).name : '？？？') + '</h3><div class="row">';
      for (var i = 1; i <= 4; i++) {
        var cg = 'xmas_cg_' + id + '_0' + i;
        if (U.album[cg]) { got++; html += '<button class="cell" data-cg="' + cg + '" style="background-image:url(' + IMG + 'cg/' + cg + '.webp)"></button>'; }
        else html += '<div class="cell lock"><b>🔒</b>' + COND[i - 1] + '</div>';
      }
      html += '</div>';
    });
    m.innerHTML = '<div class="m-hd"><h2>相冊</h2><span class="hint" style="margin-left:3cqw">' + got + ' / 24</span><button class="x" data-a="' + (U.mode === 'over' ? 'endcard' : 'close') + '">✕</button></div>' +
      '<div class="m-bd album">' + html + '</div><div id="view"></div>';
    m.style.background = ''; m.className = 'on';
  }

  /* ================= 標題與開局 ================= */
  var PROLOGUE = [
    { bg: 'home_day', text: '十二月四日，星期五。\n櫻花都的街上，已經到處是聖誕裝飾了。' },
    { text: '你是櫻都學院大學的學生，在櫻町租了間小套房，一個人住。\n去年的聖誕夜，你是和便利商店的蛋糕一起過的。' },
    { text: '距離聖誕夜還有二十天。\n今年，想和誰一起過呢？' },
    { text: '〔玩法〕一天有上午、下午、傍晚、深夜四個時段，一個時段只能做一件事。\n用地圖去找人；同一個時段內換地點不花時間。', nolog: true },
    { text: '〔玩法〕見到她時可以自由打字聊天，聊完按「結束這段」，時間才會前進。\n地圖上標著「！」的地方，現在去會發生事件。', nolog: true }
  ];
  function title() {
    var t = $('title'), sv = loadSave(), has = sv && !sv.eng.over, tk = U.conv;
    U.mode = 'title';
    t.style.backgroundImage = 'url(' + IMG + 'ui/xmas_cover.webp)';
    t.innerHTML = (Host.demo ? '<div class="demo">展示模式・沒有連上 LunaTalk</div>' : '') +
      '<div class="eyebrow">櫻花都</div><h1>聖誕倒數</h1><div class="sub">二十天後，你要和誰過聖誕夜？</div>' +
      (has ? '<button class="btn main" data-a="continue">繼續（' + new ENG.Game(D, sv.eng).dateLabel() + '）</button><button class="btn" data-a="fresh">從頭開始</button>'
        : '<input id="pname" maxlength="12" placeholder="你的名字" value="' + esc(sv && sv.eng.player ? sv.eng.player['名字'] : '') + '"><button class="btn main" data-a="start">開始</button>') +
      (Host.demo ? '' : '<button class="btn" data-a="model">🤖 <span class="mdl">' + esc(modelName()) + '</span></button>') +
      '<div id="t-cloud"></div>' + (CL ? '<button class="btn" data-a="cloud">☁ 雲端存檔</button>' : '') +
      '<button class="btn" data-a="album">相冊</button>' + (Host.demo ? '' : '<button class="btn" data-a="chat">回聊天頁</button>') + '<div class="ver">面板 ' + window.XMAS_BUILD + '</div>';
    t.className = 'on'; $('snow').className = 'layer on';
    // 這台沒有這個對話的進度、雲端有：給一顆直接載入的按鈕
    if (CL && !has && U.conv && U.role) CL.load().then(function (c) {
      if (c) CL.list().then(function (r) {
        var box = $('t-cloud'), x = r.ok && (r.body.items || []).filter(function (i) { return i.key === 'conv:' + tk; })[0];
        if (box && x && U.mode === 'title' && tk === U.conv) box.innerHTML = '<button class="btn main" data-cl="' + esc(x.key) + '">☁ 從雲端接著玩：' + esc(x.label || '') + '</button>';
      });
    });
  }
  function start(name) {
    G = new ENG.Game(D); G.s.player = { '名字': name || '你', '身分': '櫻都學院大學學生，在櫻町租屋獨居' };
    G.s.sendNo = (1 + Math.floor(Math.random() * 899)) * 100;              // 發送號從隨機數起跳：同一個對話重玩時，不會和上一輪留在聊天裡的訊息撞號
    U.log = []; U.hinted = false; U.schDay = 0; BK = null; bgNow = ''; U.sent = null; U.last = null; chk = '';
    RW.load().then(function () { RW.clear(); });
    $('title').className = ''; closeModal(); $('modal').style.background = ''; sprites([]);
    if (CL) CL.setVer(ck(), 0);                                             // 重玩：雲端那份當成新存檔處理（有舊的會問要用哪一份）
    save(); play(PROLOGUE, function () { idle(); });
  }
  function resume(sv) {
    G = new ENG.Game(D, sv.eng); U.log = sv.log || []; U.hinted = !!sv.hinted; U.schDay = G.s.day; bgNow = '';
    U.lseq = Math.max(U.lseq, sv.lseq || 0); U.sent = sv.sent || null; U.last = sv.last || null; chk = '';
    RW.load(); Host.askTl(); setTimeout(cloudCheck, 600);
    $('title').className = '';
    var s = G.s, sc = s.scene;
    if (s.ended) { top(); return resumeEnded(); }
    if (!sc) return idle();
    U.outfit = sc.outfit;
    var b = placeBg(s.place, s.slot, sc.spot); setBg(b.name, b.tint);
    if (sc.phase === 'choice') return runEvent(sc.id, sc.ev, s.h[sc.id].stage === 0);
    sprites([{ id: sc.id, outfit: U.outfit, face: 'normal' }]);
    talk('', '（接著剛才的對話。）');
  }

  /* ================= 事件接線 ================= */
  document.addEventListener('click', function (e) {
    if (e.target.closest('.ltm-ov')) return;   // 換模型視窗有自己的按鈕處理（它也用 data-tab，會和記事本分頁撞名）
    var el = e.target.closest('button, #dlg, #view'); if (!el) return;
    if (el.id === 'dlg') { next(); return; }
    if (el.id === 'view') { el.className = ''; return; }
    var a = el.dataset;
    if (a.open === 'chat') { Host.backToChat(); return; }
    if (a.cl) { if (a.cl === ck() && !loadSave()) return cloudLoad(a.cl); return phone('☁', '要載入雲端的這份進度嗎？這台、這個對話目前的進度會被取代。', [{ t: '載入', f: function () { cloudLoad(a.cl); } }, { t: '取消', ghost: true }]); }
    if (a.cd) return phone('☁', '要刪除雲端上的這份存檔嗎？刪掉就拿不回來。', [{ t: '刪除', f: function () { CL.del(a.cd).then(function (r) { if (!r.ok) return toast(LTCloud.msg(r.err)); if (a.cd === ck()) CL.setVer(ck(), 0); toast('已刪除雲端存檔'); openCloud(); }); } }, { t: '取消', ghost: true, f: openCloud }]);
    if (a.a && a.a.indexOf('c-') === 0) return cloudAct(a.a, el);
    if (a.open) { if (!G) return; if (a.open === 'map') openMap(); else if (a.open === 'note') { U.schDay = G.s.day; openNote(); } else openAlbum(); return; }
    if (a.id && el.classList.contains('chip')) return approach(a.id);
    if (a.p) return goPlace(a.p);
    if (a.tab) { if (el.closest('.m-tabs')) openNote(a.tab); return; }
    if (a.day) { U.schDay = Math.max(0, Math.min(C.finalDay, U.schDay + +a.day)); return openNote('sch'); }
    if (a.book) return openBook(a.book);
    if (a.bd) { BK.day = +a.bd; return openBook(BK.id); }
    if (a.bs) { BK.slot = +a.bs; return openBook(BK.id); }
    if (a.bp) { BK.place = a.bp; return openBook(BK.id); }
    if (a.invite) return invite(a.invite);
    if (a.cancel) return phone('💔', '真的要取消和' + H(a.cancel).short + '的聖誕夜嗎？她會很受傷，也不會再答應你。', [{ t: '取消約定', f: function () { G.cancelXmas(); save(); openNote('her'); } }, { t: '不取消', ghost: true, f: function () { openNote('her'); } }]);
    if (a.buy) { var r = G.buy(a.buy); if (r.ok) { toast('買了' + D.GIFTS[a.buy].name); save(); top(); } else toast(r.msg); return openShop(); }
    if (a.cg) { var v = $('view'); v.style.backgroundImage = 'url(' + IMG + 'cg/' + a.cg + '.webp)'; v.className = 'on'; return; }
    switch (a.a) {
      case 'close': closeModal(); break;
      case 'cloud': openCloud(); break;
      case 'back': openNote('her'); break;
      case 'endcard': endCard(); break;
      case 'unend': unEnd(); break;
      case 'next': next(); break;
      case 'map': openMap(); break;
      case 'shop': openShop(); break;
      case 'rest': G.rest(); advance(); break;
      case 'work': var w = G.work(); if (w.ok) { toast('打工結束，拿到 ' + yen(C.wage)); advance(); } else toast(w.msg); break;
      case 'send': send(); break;
      case 'end': if (G.s.ended) endCard(); else advance(); break;
      case 'giveup': giveUp(); break;
      case 'home': if (U.mode === 'talk') goHome(); break;
      case 'chat': Host.backToChat(); break;
      case 'model': if (window.LTModelUI) window.LTModelUI.open(); break;
      case 'xmas': goXmas(); break;
      case 'solo': phone('🎄', '今晚沒有約任何人。就這樣一個人過聖誕夜嗎？', [{ t: '就這樣吧', f: goXmas }, { t: '再想想', ghost: true }]); break;
      case 'dobook': var k = G.book(BK.id, BK.day, BK.slot, BK.place); if (k.ok) { toast('約好了：' + G.dateLabel(BK.day) + C.slotNames[BK.slot]); save(); top(); BK = null; openNote('her'); } else toast(k.msg); break;
      case 'export': var code = enc(Store.get(skey()) || ''); $('code').value = code; try { navigator.clipboard.writeText(code); toast('存檔碼已複製'); } catch (x) { $('code').select(); toast('請手動複製存檔碼'); } break;
      case 'import': try { var o = JSON.parse(dec($('code').value.trim())); if (!o || o.v !== 1) throw 0; if (o.role && U.role && o.role !== U.role) { toast('這是另一張卡的存檔，不能匯入'); break; } new ENG.Game(D, o.eng); Store.set(skey(), JSON.stringify(o)); RW.load().then(function () { RW.clear(); }); o.sent = null; o.last = null; closeModal(); resume(o); save(); toast('已匯入存檔'); } catch (x) { toast('存檔碼不正確，沒有匯入'); } break;
      case 'newgame': phone('❄', '要回到 12/4 重新開始嗎？目前的進度會消失，相冊會保留。', [{ t: '重新開始', f: function () { dropSave(); G = null; closeModal(); title(); } }, { t: '取消', ghost: true, f: function () { if (U.mode === 'over') endCard(); } }]); break;
      case 'album': openAlbum(); break;
      case 'continue': resume(loadSave()); break;
      case 'fresh': phone('❄', '要從 12/4 重新開始嗎？目前的進度會消失，相冊會保留。', [{ t: '重新開始', f: function () { dropSave(); title(); } }, { t: '取消', ghost: true }]); break;
      case 'start': start(($('pname').value || '').trim()); break;
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    if ((e.key === 'Enter' || e.key === ' ') && U.mode === 'pages' && !$('modal').classList.contains('on')) { e.preventDefault(); next(); }
    if (e.key === 'Escape' && $('modal').classList.contains('on') && U.mode !== 'over') closeModal();
  });

  /* ================= 開機 ================= */
  Store.onError = function () { toast('存檔寫入失敗，請到 記事本 → 系統 匯出存檔碼', 5000); };
  Store.ready.then(function () {
    try { U.album = JSON.parse(Store.get('album') || '{}') || {}; } catch (e) { U.album = {}; }
    CS.auto = Store.get('cloud.auto') !== '0'; if (CL) CL.load();
    if (Host.demo) $('b-chat').style.display = 'none';
    Host.hello(window.XMAS_BUILD);
    if (Host.demo) { title(); return; }
    // 嵌在 LunaTalk：等載入器通報對話編號再顯示標題（最多等 4 秒）
    var t = $('title'); t.style.backgroundImage = 'url(' + IMG + 'ui/xmas_cover.webp)'; t.innerHTML = '<div class="sub">連線中…</div>'; t.className = 'on';
    setTimeout(function () { if (!U.conv && U.mode === 'title' && !G) title(); }, 4000);
  });
  // 測試掛鉤：只給自動測試與除錯用
  window.__xmas = { get G() { return G; }, U: U, idle: function () { idle(); }, save: save, RW: RW, CL: CL, CS: CS };
})();
