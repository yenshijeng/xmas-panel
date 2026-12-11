/* 和 LunaTalk 宿主頁（載入器）之間的橋。
 * 獨立開啟（沒有父頁）時是展示模式：用內建的假回覆，不花積分，方便本機試玩與測試。
 * 嵌在 LunaTalk 時：把「玩家原文＋標頭」交給載入器送出，再從載入器送來的聊天內容裡，
 * 找出帶同一個發送號的那則玩家訊息，取它後面的 AI 回覆。
 *
 * 訊息格式（loader/loader.js，旗標 tj:1）：
 *   面板 → 宿主：{t:'hello', ver} ／ {t:'fill', text} ／ {t:'min'}（回聊天）／ {t:'waiting', on} ／ {t:'bak', conv, code}
 *   面板 → 宿主：{t:'tl?'}（請宿主重送一次訊息指紋清單）
 *   宿主 → 面板：{t:'story', items:[{r:'u'|'a', text}], busy} ／ {t:'fillres', ok, msg} ／ {t:'conv', id, u, bak}
 *   宿主 → 面板：{t:'tl', conv, list:[指紋…]}（畫面上的訊息指紋清單，給回溯偵測用）
 */
(function (G) {
  'use strict';
  var H = { demo: G.parent === G, onReply: null, onFail: null, onConv: null, onStory: null, onTl: null, waiting: null };
  var lastSig = '', stable = 0;

  function post(o) { o.tj = 1; try { G.parent.postMessage(o, '*'); } catch (e) {} }

  /** 送出一則玩家訊息。no＝發送號（標頭裡也有同一個號碼） */
  H.send = function (text, header, no, ctx) {
    H.waiting = { no: no, at: Date.now() };
    lastSig = ''; stable = 0;
    if (H.demo) { setTimeout(function () { if (H.waiting && H.waiting.no === no) deliver(no, mock(ctx)); }, 700 + Math.random() * 600); return; }
    post({ t: 'waiting', on: true });
    post({ t: 'fill', text: text + '\n' + header, send: true });
  };
  H.cancel = function () { H.waiting = null; if (!H.demo) post({ t: 'waiting', on: false }); };
  var bakT = 0, bakLast = null;
  /** 把存檔碼交給宿主頁保管（面板自己的儲存空間被瀏覽器封鎖時的備份）。兩秒最多一次 */
  H.bak = function (conv, code) {
    if (H.demo || !conv) return;
    bakLast = { t: 'bak', conv: conv, code: code };
    if (!bakT) bakT = setTimeout(function () { bakT = 0; post(bakLast); }, 2000);
  };
  H.hello = function (ver) { if (!H.demo) post({ t: 'hello', ver: ver }); };
  H.backToChat = function () { if (!H.demo) post({ t: 'min' }); };
  H.post = post;
  /** 請宿主每秒重送聊天內容（確認一則回覆寫完沒有時用），用完要關掉 */
  H.poll = function (on) { if (!H.demo) post({ t: 'waiting', on: !!on }); };
  H.askTl = function () { if (!H.demo) post({ t: 'tl?' }); };
  /* AI 回覆的指紋：去掉空白後的雜湊，再接上它回的那則玩家訊息的發送號。算法要和 loader/loader.js 的 aFp 一致 */
  function djb(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; }
  H.afp = function (text, no) { return 'a' + djb(String(text || '').replace(/\s+/g, '')) + (no ? ':' + no : ''); };
  /** 在聊天內容裡找帶這個發送號的玩家訊息之後的 AI 回覆。回傳 undefined＝找不到那則玩家訊息；null＝還沒有回覆 */
  H.replyOf = function (items, no) {
    var re = new RegExp('"發送號"\\s*:\\s*' + no + '(?!\\d)'), at = -1, reply = null;
    for (var i = items.length - 1; i >= 0; i--) if (items[i].r === 'u' && re.test(items[i].text)) { at = i; break; }
    if (at < 0) return undefined;
    for (var j = at + 1; j < items.length; j++) if (items[j].r === 'a') reply = items[j].text;
    return reply;
  };

  function deliver(no, raw) { H.waiting = null; if (!H.demo) post({ t: 'waiting', on: false }); if (H.onReply) H.onReply(no, raw); }

  G.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.tj !== 1 || e.source !== G.parent) return;
    if (typeof d.t === 'string' && d.t.indexOf('model:') === 0) { if (G.LTModelUI) G.LTModelUI.handle(d); if (H.onModel) H.onModel(d); return; }
    if (d.t === 'conv' && H.onConv) H.onConv(d);
    if (d.t === 'fillres' && d.ok === false && H.onFail) H.onFail(d.msg || '沒有送出，請回聊天頁確認');
    if (d.t === 'tl' && H.onTl) H.onTl(d);
    if (d.t === 'story' && !H.waiting && H.onStory) H.onStory(d.items || [], !!d.busy);
    else if (d.t === 'story' && H.waiting) {
      var reply = H.replyOf(d.items || [], H.waiting.no);
      if (reply === undefined) return;
      if (!reply || d.busy) { lastSig = ''; stable = 0; return; }
      // 寫完才收：內容連續兩次相同
      if (reply === lastSig) stable++; else { lastSig = reply; stable = 0; }
      if (stable >= 1) deliver(H.waiting.no, reply);
    }
  });

  /* ---------- 測試掛鉤：只接受父頁（LunaTalk 聊天頁）的訊息，給自動測試按按鈕、讀畫面用 ----------
   *   {tj:1, t:'dbg', id, op:'click'|'fill'|'state'|'goto', sel, n, val}  →  回 {tj:1, t:'dbgres', id, ok, ...}
   */
  G.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.tj !== 1 || d.t !== 'dbg' || H.demo || e.source !== G.parent) return;
    var r = { t: 'dbgres', id: d.id, ok: true };
    try {
      var X = G.__xmas, doc = G.document, el = d.sel ? doc.querySelectorAll(d.sel)[d.n || 0] : null;
      if (d.op === 'click') { if (el) el.click(); else r.ok = false; }
      else if (d.op === 'fill') { if (el) el.value = d.val; else r.ok = false; }
      else if (d.op === 'goto') { X.G.goto(d.val); X.idle(); }
      if (X) {
        var g = X.G, txt = function (id) { var n = doc.getElementById(id); return n ? n.innerText : ''; };
        r.state = { mode: X.U.mode, conv: X.U.conv, store: G.XmasStore.mode, name: txt('d-name'), text: txt('d-text'), bar: txt('bar'), chips: txt('chips'), choices: txt('choices'),
          modal: txt('modal').slice(0, 300), title: doc.getElementById('title').className, waiting: H.waiting,
          game: g ? { day: g.s.day, slot: g.s.slot, place: g.s.place, scene: g.s.scene, sendNo: g.s.sendNo, money: g.s.money,
            h: Object.keys(g.s.h).map(function (k) { var h = g.s.h[k]; return k + ':' + h.stage + '/' + h.favor + '/' + h.facts.length; }).join(' ') } : null };
      }
    } catch (x) { r.ok = false; r.err = String(x && x.message || x); }
    post(r);
  });

  /* ---------- 展示模式的假回覆 ---------- */
  var LINES = {
    kaoru: [['sig', '「……嗯。你說的那個，我有在聽。」'], ['smile', '「你這個人，意外地會聊天嘛。」'], ['pout', '「不要一直看我。我會想睡。」']],
    akari: [['smile', '「呵呵，你這樣說，店長姐姐會當真的喔。」'], ['normal', '「這樣啊。那下次來，我幫你留一件。」'], ['shy', '「……被你這樣看著，針都要拿不穩了。」']],
    yukino: [['smile', '「原來是這樣……我第一次聽說。」'], ['shy', '「您、您這樣說，我會不知道該怎麼回答。」'], ['normal', '「是的。那個……可以再多說一點嗎？」']],
    kaho: [['smile', '「真的假的！那下次一起去嘛！」'], ['pout', '「欸——你是不是在笑我？」'], ['shy', '「突、突然說這個，我會摔倒啦！」']],
    rei: [['normal', '「邏輯上說得通。但你漏了一個前提。」'], ['smile', '「……哼。不壞的觀察。」'], ['sig', '「這種話，你對每個主持人都說嗎？」']],
    chiaki: [['smile', '「聽你說話，肩膀好像沒那麼重了。」'], ['normal', '「是嗎……學生時代真讓人懷念。」'], ['shy', '「你啊，不要對累壞的大人太溫柔。」']]
  };
  function mock(ctx) {
    var id = ctx.id, short = ctx.short, pool = LINES[id], a = pool[Math.floor(Math.random() * pool.length)], b = pool[Math.floor(Math.random() * pool.length)];
    var n = 1 + Math.floor(Math.random() * 3);
    return '（展示模式：這是面板內建的假回覆，沒有呼叫 AI。）\n她聽完你的話，停了一下，視線落在你身上。\n【' + short + ':' + a[0] + '】' + a[1] +
      '\n窗外的燈一盞一盞亮起來，遠處傳來聖誕歌的旋律。\n【' + short + ':' + b[0] + '】' + b[1] +
      '\n```tjs\n{"favor":{"id":"' + id + '","n":' + n + ',"why":"展示"},"fact":""}\n```';
  }

  G.XmasHost = H;
})(window);
