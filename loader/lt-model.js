/* LT 模型切換（宿主端）v1.1
 * v1.1：平台的選模型頁進場時會跳「Loading...」（約 4 秒，帶一層蓋住整頁的透明遮罩）。太早離開那一頁，平台來不及收掉，
 *   聊天頁就整個點不動。現在離開前先等它收掉；回到聊天頁後還在的話，直接把它藏起來。
 *   選模型頁進場的前 2 秒只有佔位用的空白列（.ms-row 沒有名字），而且 Loading 中途會閃掉一下再出現：
 *   「頁面好了」改成有名字的列出現、且 Loading 連續 700ms 不在。
 * 跑在 lunatalk.ai 頁面上，由各面板的載入器載入。替面板讀出平台的模型清單、代點平台自己的模型選單換模型。
 * 不碰登入憑證：清單取自平台頁面自己發出的 modelListV2 回應；換模型是點平台的選單，扣點與權限照平台規則。
 * 用法（載入器）：
 *   載入本檔後 LTModel.attach({ send: 傳給面板的函式, hide: 收起面板的函式 })
 *   收到面板 {t:'model:*'} 訊息時呼叫 LTModel.handle(d)
 *   定時呼叫 LTModel.tick()：目前模型變了會送 {t:'model:cur',cur}
 *   選模型頁期間 LTModel.busyPage() 為 true，載入器應暫停掃描對話（頁面上沒有訊息）
 * 面板端訊息：model:list → 回 model:list {groups,cur,err}；model:pick {group,family,line} → 回 model:res {ok,cur,err}；
 *   model:native → 收起面板、打開平台選單；model:cur? → 回 model:cur
 * 依賴的平台結構（改版時要更新）：.model-chip、.model-chip-name、/pages/chat/modelSelect、
 *   .ms-side-item、.ms-row、.ms-name-col、.ms-opt、.ms-opt-line1、.ms-cta、uni-toast（Loading 提示） */
(function () {
  if (window.LTModel) return;
  var VER = '1.1', raw = null, rawAt = 0, waiters = [], busy = false, opt = { send: function () {}, hide: function () {} }, last = '';
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function waitFor(fn, ms) {
    return new Promise(function (res) { var t0 = Date.now(); (function loop() { var v; try { v = fn(); } catch (e) {} if (v) return res(v); if (Date.now() - t0 > ms) return res(null); setTimeout(loop, 120); })(); });
  }
  function onSelect() { return /\/pages\/chat\/modelSelect/.test(location.pathname); }
  function onChat() { return /\/pages\/chat\/chat/.test(location.pathname); }
  function current() { var el = document.querySelector('.model-chip-name'); return el && onChat() ? (el.textContent || '').trim() : ''; }

  /* ---- 收平台自己抓的模型清單（只讀回應內容，不另外發請求） ---- */
  function take(text) {
    try { var j = JSON.parse(text), a = Array.isArray(j) ? j : (j && (Array.isArray(j.data) ? j.data : Array.isArray(j.result) ? j.result : null)); if (!a) return;
      raw = a; rawAt = Date.now(); var w = waiters; waiters = []; w.forEach(function (f) { f(); }); } catch (e) {}
  }
  (function hook() {
    var P = XMLHttpRequest.prototype, O = P.open, S = P.send;
    P.open = function (m, u) { this.__ltmu = String(u || ''); return O.apply(this, arguments); };
    P.send = function () { var x = this; if ((x.__ltmu || '').indexOf('/modelListV2') >= 0) x.addEventListener('load', function () { take(x.responseText); }); return S.apply(this, arguments); };
    if (window.fetch) { var F = window.fetch; window.fetch = function (u) { var p = F.apply(this, arguments); try { var s = String(u && u.url || u || ''); if (s.indexOf('/modelListV2') >= 0) p.then(function (r) { r.clone().text().then(take); }).catch(function () {}); } catch (e) {} return p; }; }
  })();

  function cost(v) {
    if (v.billingType === 'dynamic' && v.estMinScore) return '~' + v.estMinScore + (v.estMaxScore && v.estMaxScore !== v.estMinScore ? '-' + v.estMaxScore : '') + ' 積分';
    return v.costScore != null ? v.costScore + ' 積分' : '';
  }
  function simplify(a) {
    return (a || []).map(function (g) {
      return { g: g.group || '', fams: (g.families || []).map(function (f) {
        return { f: f.family || '', d: f.description || '', rank: f.usageRank || 0, iq: f.aaIntelligenceIndex || 0, member: !!f.isMember,
          lines: (f.variants || []).map(function (v) {
            return { line: v.channelLabel || '', cost: cost(v), st: (v.status && v.status.status) || '', up: v.status && v.status.uptime ? v.status.uptime.percent24h : null, member: !!v.isMember, free: !!v.noLimitCovered };
          }).filter(function (l) { return l.line; }) };
      }).filter(function (f) { return f.f && f.lines.length; }) };
    }).filter(function (g) { return g.g && g.fams.length; });
  }

  /* ---- 操作平台的選模型頁 ---- */
  /* 平台的 Loading 提示（uni-toast 裡有 .uni-loading 圖示）。看得見才算 */
  function loadingEls() { return [].slice.call(document.querySelectorAll('uni-toast')).filter(function (e) { return e.querySelector('.uni-loading') && e.getClientRects().length; }); }
  /* 等選模型頁自己的 Loading 收掉（最多 ms 毫秒；平台慢的時候等不到，就靠 clearStuck 收尾）。它中途會閃掉再出現，所以要連續 700ms 都不在才算 */
  async function settle(ms) {
    var t0 = Date.now(), clear = 0;
    while (Date.now() - t0 < (ms || 8000)) {
      if (loadingEls().length) clear = 0; else if (!clear) clear = Date.now(); else if (Date.now() - clear >= 700) return;
      await sleep(120);
    }
  }
  /* 選模型頁的列是不是真的載好了（佔位列沒有名字） */
  function rowsReady() { return onSelect() && [].slice.call(document.querySelectorAll('.ms-row')).some(function (r) { return famName(r); }); }
  /* 回到聊天頁後 Loading 還留著＝平台漏收了：藏起來，免得遮罩蓋住整頁。只在我們自己剛操作完時呼叫 */
  async function clearStuck() {
    await sleep(600);
    if (!onChat()) return;
    loadingEls().forEach(function (e) {
      e.style.display = 'none';
      // 平台之後再用到這個提示（換文字、換圖示）時把它放回來，免得之後的提示都看不到
      try { var mo = new MutationObserver(function () { mo.disconnect(); e.style.display = ''; }); mo.observe(e, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-duration', 'class'] }); } catch (err) {}
    });
  }
  async function openSelect() {
    if (rowsReady()) return true;
    if (!onSelect()) { var chip = document.querySelector('.model-chip'); if (!chip) return false; chip.click(); }
    if (!(await waitFor(rowsReady, 12000))) return false;
    await settle(6000);
    return true;
  }
  async function backToChat() {
    if (onChat()) return true;
    await settle(2500);
    try { history.back(); } catch (e) {}
    var ok = !!(await waitFor(function () { return onChat() && document.querySelector('.model-chip-name'); }, 6000));
    await clearStuck();
    return ok;
  }
  function famName(r) { var n = r.querySelector('.ms-name') || r.querySelector('.ms-name-col'); return n ? (n.textContent || '').trim() : ''; }   // .ms-name-col 還含「新品」「目前使用」徽章
  function sameFam(text, f) { if (text.indexOf(f) !== 0) return false; var rest = text.slice(f.length); return !rest || !/^[A-Za-z0-9.]/.test(rest) && !/^ [A-Za-z0-9]/.test(rest); }
  async function chooseGroup(g) {
    var tab = [].slice.call(document.querySelectorAll('.ms-side-item')).filter(function (e) { return (e.textContent || '').trim() === g; })[0];
    if (tab) { tab.click(); await sleep(350); }
    return !!tab;
  }

  async function list() {
    if (raw && Date.now() - rawAt < 10 * 60000) return { groups: simplify(raw), cur: current() || last };
    var wasChat = onChat(), got = new Promise(function (r) { waiters.push(r); setTimeout(r, 9000); });
    if (!(await openSelect())) return { err: '找不到平台的模型選單' };
    await got;
    if (wasChat) await backToChat();
    if (!raw) return { err: '讀不到模型清單' };
    return { groups: simplify(raw), cur: current() || last };
  }

  async function pick(p) {
    if (!p || !p.family || !p.line) return { ok: false, err: '參數不完整' };
    if (!(await openSelect())) return { ok: false, err: '打不開平台的模型選單' };
    var groups = [p.group, '全部'].filter(Boolean), row = null;
    for (var i = 0; i < groups.length && !row; i++) {
      await chooseGroup(groups[i]);
      row = await waitFor(function () { return [].slice.call(document.querySelectorAll('.ms-row')).filter(function (r) { return sameFam(famName(r), p.family); })[0]; }, 2500);
    }
    if (!row) { await backToChat(); return { ok: false, err: '平台選單裡找不到「' + p.family + '」' }; }
    row.click(); await sleep(450);
    var o = await waitFor(function () { return [].slice.call(document.querySelectorAll('.ms-opt')).filter(function (x) { var l = x.querySelector('.ms-opt-line1'); return l && (l.textContent || '').trim().indexOf(p.line) === 0; })[0]; }, 3000);
    if (!o) { await backToChat(); return { ok: false, err: '找不到線路「' + p.line + '」' }; }
    o.click(); await sleep(400);
    var cta = document.querySelector('.ms-cta');
    if (!cta || (cta.textContent || '').indexOf(p.family) < 0) { await backToChat(); return { ok: false, err: '平台選單沒有選到這個模型' }; }
    cta.click();
    var back = await waitFor(function () { return onChat() && document.querySelector('.model-chip-name'); }, 7000);
    if (back) await clearStuck();
    if (!back) { await backToChat(); return { ok: false, err: '平台沒有接受切換（可能需要會員，或模型暫時不能用）' }; }
    var cur = await waitFor(function () { var c = current(); return c && c.indexOf(p.family) >= 0 ? c : null; }, 4000);
    cur = cur || current();
    last = cur;
    return cur && cur.indexOf(p.family) >= 0 && cur.indexOf(p.line) >= 0 ? { ok: true, cur: cur } : { ok: false, cur: cur, err: '切換結果和選的不一樣，請查看平台選單' };
  }

  async function run(fn, reply) {
    if (busy) { opt.send({ t: reply, ok: false, err: '正在處理上一個要求' }); return; }
    busy = true;
    try { var r = await fn(); opt.send(Object.assign({ t: reply }, r)); }
    catch (e) { opt.send({ t: reply, ok: false, err: '發生錯誤：' + (e && e.message || e) }); }
    finally { busy = false; }
  }

  window.LTModel = {
    ver: VER,
    attach: function (o) { opt.send = o.send || opt.send; opt.hide = o.hide || opt.hide; },
    busyPage: function () { return busy || onSelect(); },
    current: current,
    tick: function () { if (busy) return; var c = current(); if (c && c !== last) { last = c; opt.send({ t: 'model:cur', cur: c }); } },
    handle: function (d) {
      if (!d || typeof d.t !== 'string') return;
      if (d.t === 'model:cur?') { var c = current() || last; if (c) { last = c; } opt.send({ t: 'model:cur', cur: c }); }
      else if (d.t === 'model:list') run(list, 'model:list');
      else if (d.t === 'model:pick') run(function () { return pick(d); }, 'model:res');
      else if (d.t === 'model:native') { opt.hide(); var chip = document.querySelector('.model-chip'); if (chip) chip.click(); }
    }
  };
})();
