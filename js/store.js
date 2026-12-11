/* 存檔：IndexedDB（和其他面板共用資料庫 yenshijeng-lt-store，鍵＝遊戲代號＋\u0001＋鍵名），
 * 打不開時退回 localStorage，再不行只存記憶體。讀寫都先經過記憶體快取，所以 get/set 是同步的。
 */
(function (G) {
  'use strict';
  var DBN = 'yenshijeng-lt-store', ST = 'kv', NS = 'xmas', P = NS + '\u0001', mem = {}, db = null;
  var S = { mode: 'loading', onError: null };
  function err(e) { if (S.onError) S.onError({ msg: String(e && (e.message || e.name) || e) }); }
  function lsOK() { try { localStorage.setItem('__xm', '1'); localStorage.removeItem('__xm'); return true; } catch (e) { return false; } }
  function openDB() {
    return new Promise(function (res, rej) {
      var done = false, r;
      setTimeout(function () { if (!done) { done = true; rej(new Error('IndexedDB 開啟逾時')); } }, 4000);
      try { r = indexedDB.open(DBN, 1); } catch (e) { done = true; rej(e); return; }
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(ST)) r.result.createObjectStore(ST); };
      r.onsuccess = function () { if (done) { try { r.result.close(); } catch (e) {} return; } done = true; res(r.result); };
      r.onerror = r.onblocked = function () { if (!done) { done = true; rej(r.error || new Error('IndexedDB 開啟失敗')); } };
    });
  }
  function readAll() {
    return new Promise(function (res, rej) {
      var rq = db.transaction(ST, 'readonly').objectStore(ST).openCursor(IDBKeyRange.bound(P, P + '￿'));
      rq.onsuccess = function () { var c = rq.result; if (c) { mem[String(c.key).slice(P.length)] = c.value; c.continue(); } else res(); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  S.ready = openDB().then(function (d) { db = d; return readAll(); }).then(function () { S.mode = 'idb'; }, function () {
    db = null;
    if (lsOK()) {
      S.mode = 'local';
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(NS + '.') === 0) mem[k.slice(NS.length + 1)] = localStorage.getItem(k); } } catch (e) {}
    } else S.mode = 'memory';
  }).then(function () { return S; });

  S.get = function (k) { return k in mem ? mem[k] : null; };
  S.keys = function (prefix) { return Object.keys(mem).filter(function (k) { return !prefix || k.indexOf(prefix) === 0; }); };
  S.set = function (k, v) {
    v = String(v); mem[k] = v;
    try {
      if (S.mode === 'idb') { var tx = db.transaction(ST, 'readwrite'); tx.objectStore(ST).put(v, P + k); tx.onerror = tx.onabort = function () { err(tx.error); }; }
      else if (S.mode === 'local') localStorage.setItem(NS + '.' + k, v);
    } catch (e) { err(e); }
  };
  S.del = function (k) {
    delete mem[k];
    try {
      if (S.mode === 'idb') db.transaction(ST, 'readwrite').objectStore(ST).delete(P + k);
      else if (S.mode === 'local') localStorage.removeItem(NS + '.' + k);
    } catch (e) {}
  };
  G.XmasStore = S;
})(window);
