"""載入器整合測試：python3 test/host.py（在 repo 根目錄執行）。用假的 LunaTalk 頁面，走一遍 載入 → 開局 → 事件 → 送出 → 收回覆 → 換對話。"""
import sys, os, threading, http.server, functools, json
from playwright.sync_api import sync_playwright
repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), functools.partial(Q, directory=repo))
threading.Thread(target=srv.serve_forever, daemon=True).start()
rules = json.load(open(repo + '/loader/rules.json', encoding='utf-8'))
assert 'loader/loader.js' in rules[0]['replace'] and 'XMAS_LOADER' in rules[0]['replace']
code = open(repo + '/loader/loader.js', encoding='utf-8').read()
assert '[[' + 'TJS' not in code, '載入器原始碼不可含字面標記'
errs = []
with sync_playwright() as p:
    kw = {'executable_path': '/usr/bin/google-chrome', 'args': ['--no-sandbox']} if os.path.exists('/usr/bin/google-chrome') else {}
    b = p.chromium.launch(**kw); pg = b.new_page(viewport={'width': 390, 'height': 780})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'net::' not in m.text and 'Failed to load' not in m.text else None)
    pg.add_init_script('window.RULES=' + json.dumps(rules[1:]) + ';window.XMAS_BASE="http://127.0.0.1:8766/";window.__xmNet={id:"conv-A",vue:""};')
    pg.goto('http://127.0.0.1:8766/test/host.html?roleId=test-role')
    pg.evaluate("c => { (0,eval)(c) }", code)
    pg.wait_for_selector('#xm-root iframe')
    fr = None
    for _ in range(40):
        pg.wait_for_timeout(250)
        fr = next((f for f in pg.frames if 'index.html' in f.url), None)
        if fr and fr.query_selector('#pname'): break
    assert fr and fr.query_selector('#pname'), '面板沒有在收到對話編號後顯示標題'
    assert fr.evaluate("__xmas.U.conv") == 'conv-A'
    fr.fill('#pname', '齊格飛'); fr.click('[data-a=start]')
    for _ in range(8): fr.click('#dlg'); pg.wait_for_timeout(100)
    fr.evaluate("(()=>{__xmas.G.goto('faculty');__xmas.idle();})()"); fr.click('.chip')
    for _ in range(8):
        if fr.query_selector('#choices.on'): break
        fr.click('#dlg'); pg.wait_for_timeout(150)
    fr.click('#choices button'); pg.wait_for_timeout(300)
    fr.fill('#inp', '妳常常在課堂上睡著嗎？'); fr.click('[data-a=send]')
    pg.wait_for_function("window.SENT.length===1", timeout=5000)
    sent = pg.evaluate('window.SENT[0]')
    assert sent.startswith('妳常常在課堂上睡著嗎？') and '[[TJS]]' in sent and ('"發送號":%d' % fr.evaluate("__xmas.G.s.sendNo")) in sent and '本時段鎖定' in sent and '神崎薰' in sent, sent[:300]
    assert pg.inner_text('#chat .is-user').count('已附倒數資料') == 1 and '發送號' not in pg.inner_text('#chat .is-user'), '標頭要摺疊起來'
    fr.wait_for_function("__xmas.U.mode==='pages'", timeout=8000)          # 收到回覆，開始分頁
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 8 + 2, fr.evaluate("__xmas.G.s.h.kaoru.favor")
    assert '週末常去櫻道' in json.dumps(fr.evaluate("__xmas.G.s.h.kaoru.facts"), ensure_ascii=False)
    names = []
    for _ in range(6):
        names.append(fr.inner_text('#d-name')); 
        if fr.query_selector('#inp'): break
        fr.click('#dlg'); pg.wait_for_timeout(150)
    assert '薰' in names, names
    pg.screenshot(path='/home/claude/shots/host_embed.png')
    # 第二則：回覆裡有不在場的人開口 → 不計好感
    pg.evaluate("window.REPLY='【雪乃:shy】「那個……」\\n```tjs\\n{\"favor\":{\"id\":\"kaoru\",\"n\":3}}\\n```'")
    fr.fill('#inp', '第二句'); fr.click('[data-a=send]'); fr.wait_for_function("__xmas.U.mode==='pages'", timeout=8000)
    no2 = fr.evaluate("__xmas.G.s.sendNo")
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 10 and ('"發送號":%d' % no2) in pg.evaluate('window.SENT[1]') and no2 >= 101
    # ---- 回溯／重說／改寫 ----
    fav = lambda: fr.evaluate("__xmas.G.s.h.kaoru.favor")
    def swap_last(t): pg.evaluate("t => { var a=document.querySelectorAll('#chat .is-ai'); a[a.length-1].querySelector('.message-bubble').innerHTML=render(t) }", t)
    def wait_for(js, ms=9000, why=''):
        try: fr.wait_for_function(js, timeout=ms)
        except Exception: raise AssertionError(why + '｜' + json.dumps(fr.evaluate("({m:__xmas.U.mode,f:__xmas.G&&__xmas.G.s.h.kaoru.favor,last:__xmas.U.last,sent:__xmas.U.sent,log:__xmas.RW._log().map(e=>e.kind+':'+e.fp+':'+e.seen),toast:document.getElementById('toast').textContent})"), ensure_ascii=False))
    pg.wait_for_timeout(4500)                                            # 等指紋清單送到，兩回合都標成「看過」
    assert fr.evaluate("__xmas.RW._log().map(e=>e.kind+(e.seen?1:0)).join(',')") == 's1,a1,s1,a1', fr.evaluate("JSON.stringify(__xmas.RW._log().map(e=>[e.kind,e.fp,e.seen]))")
    # 重說：最後一則回覆換成新的（這次是在場的人、+1）→ 先退回再套用，10 → 11，不是疊加
    swap_last('【薰:smile】「再說一次也可以。」\n```tjs\n{"favor":{"id":"kaoru","n":1},"fact":"薰不介意把話再說一次"}\n```')
    wait_for("__xmas.G.s.h.kaoru.favor===11", why='重說後應該是 11')
    assert '換過了' in fr.inner_text('#toast')
    # 改寫：同一則再改成 -2 → 10-2=8（取代不是疊加），剛才那條事實也要消失
    swap_last('【薰:pout】「……你剛剛說什麼？」\n```tjs\n{"favor":{"id":"kaoru","n":-2}}\n```')
    wait_for("__xmas.G.s.h.kaoru.favor===8", why='改寫後應該是 8')
    assert '再說一次' not in json.dumps(fr.evaluate("__xmas.G.s.h.kaoru.facts"), ensure_ascii=False)
    for _ in range(6):
        if fr.query_selector('#inp'): break
        fr.click('#dlg'); pg.wait_for_timeout(150)
    # 內容沒變就不該再動（多等幾秒，確認沒有反覆套用）
    pg.wait_for_timeout(5000); assert fav() == 8 and fr.evaluate("__xmas.U.mode") == 'talk'
    # 離開那段對話之後才改寫：進度不動，也不可以被當成回溯
    snap_html = pg.evaluate("document.getElementById('chat').innerHTML")
    fr.click('[data-a=end]'); pg.wait_for_timeout(1800)
    day_slot = fr.evaluate("__xmas.G.s.day+':'+__xmas.G.s.slot")
    swap_last('【薰:smile】「離開之後才改的。」\n```tjs\n{"favor":{"id":"kaoru","n":3}}\n```')
    pg.wait_for_timeout(7000)
    assert fav() == 8 and fr.evaluate("__xmas.G.s.day+':'+__xmas.G.s.slot") == day_slot, '離開對話後的改寫不該動到進度'
    # 回溯：刪掉第二回合的兩則訊息 → 退回第二則送出之前（好感 10、還在和薰說話的那個時段）
    pg.evaluate("(()=>{var a=[].slice.call(document.querySelectorAll('#chat .message-item')).slice(-2);a.forEach(e=>e.remove())})()")
    wait_for("__xmas.G.s.h.kaoru.favor===10 && __xmas.U.mode==='talk'", why='回溯後應該回到 10、對話中')
    assert '回溯' in fr.inner_text('#toast') and fr.evaluate("__xmas.G.s.day+':'+__xmas.G.s.slot") != day_slot
    assert fr.evaluate("__xmas.RW._log().length") == 2 and fr.evaluate("__xmas.G.s.sendNo") == no2, '發送號不回頭'
    assert '第二句' not in json.dumps(fr.evaluate("__xmas.U.log"), ensure_ascii=False), '對話紀錄也要退回'
    # 回溯後再送一則：正常入帳，發送號往上加
    pg.evaluate("window.REPLY=null")
    fr.fill('#inp', '回溯後的新句子'); fr.click('[data-a=send]'); fr.wait_for_function("__xmas.U.mode==='pages'", timeout=8000)
    assert fr.evaluate("__xmas.G.s.sendNo") == no2 + 1 and fav() == 11, fav()      # 這段見面上限 3：先前拿了 2，這次只剩 1
    for _ in range(6):
        if fr.query_selector('#inp'): break
        fr.click('#dlg'); pg.wait_for_timeout(150)
    # 模型切換：宿主通報目前模型 → 系統頁按鈕顯示；打開視窗、收到清單、點線路會送出 model:pick
    pg.evaluate("document.querySelector('#xm-root iframe').contentWindow.postMessage({tj:1,t:'model:cur',cur:'Claude Sonnet 4.5 · 凌波'},'*')")
    for _ in range(8):
        if fr.query_selector('#inp'): break
        fr.click('#dlg'); pg.wait_for_timeout(150)
    fr.click('[data-open=note]'); fr.click('[data-tab=sys]'); pg.wait_for_timeout(200)
    assert 'Claude Sonnet 4.5' in fr.inner_text('.mdl'), fr.inner_text('.mdl')
    fr.click('[data-a=model]'); fr.wait_for_selector('.ltm-box')
    pg.evaluate("""document.querySelector('#xm-root iframe').contentWindow.postMessage({tj:1,t:'model:list',cur:'Claude Sonnet 4.5 · 凌波',groups:[
      {g:'DeepSeek',fams:[{f:'DeepSeek V4 Flash',d:'快又便宜',rank:1,iq:60,member:false,lines:[{line:'凌波',cost:'25 積分',st:'green',up:99,member:false,free:true},{line:'薄霧',cost:'25 積分',st:'yellow',up:95,member:false,free:true}]}]},
      {g:'Claude',fams:[{f:'Claude Sonnet 4.5',d:'文筆好',rank:2,iq:70,member:false,lines:[{line:'凌波',cost:'90 積分',st:'green',up:99,member:false,free:false}]}]}]},'*')""")
    fr.wait_for_selector('.ltm-ln'); pg.wait_for_timeout(200)
    assert '推薦' in fr.inner_text('.ltm-tabs') and '實測格式穩定' in fr.inner_text('.ltm-list')
    pg.screenshot(path='/home/claude/shots/host_model.png')
    fr.click('.ltm-tabs button >> nth=1'); pg.wait_for_timeout(150)      # 換模型視窗的分頁不可以影響記事本
    fr.click('.ltm-x'); fr.click('[data-a=close]')
    fr.click('[data-open=note]'); pg.wait_for_timeout(150); assert fr.query_selector('.m-tabs'), '點過換模型視窗的分頁後，記事本打不開'
    fr.click('[data-a=close]')
    assert pg.evaluate("typeof window.LTModel") == 'object', '載入器沒有載入 lt-model.js'
    # 回聊天 → 浮動鈕；再點開
    fr.evaluate("XmasHost.backToChat()"); pg.wait_for_timeout(400)
    assert pg.evaluate("document.getElementById('xm-root').className") == 'xm-min'
    pg.click('.xm-fab'); pg.wait_for_timeout(300)
    # 存檔備份有交給宿主頁
    pg.wait_for_timeout(2300); bak = pg.evaluate("JSON.parse(localStorage.getItem('xmas.bak.v1')||'{}')")
    assert 'conv-A' in bak and len(bak['conv-A']['code']) > 100, list(bak)
    # 換到另一個對話 → 面板回到標題、沒有「繼續」
    pg.evaluate("window.__xmNet={id:'conv-B',vue:''}"); pg.wait_for_timeout(3200)
    assert fr.evaluate("__xmas.U.conv") == 'conv-B' and fr.query_selector('#pname') and not fr.query_selector('[data-a=continue]')
    # 換回原對話 → 有「繼續」，進度還在
    pg.evaluate("window.__xmNet={id:'conv-A',vue:''}"); pg.wait_for_timeout(3200)
    fr.click('[data-a=continue]'); pg.wait_for_timeout(500)
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 11
    # 重新整理（訊息都還在）→ 不可以誤判成回溯
    html = pg.evaluate("document.getElementById('chat').innerHTML")
    def reload_with(h):
        pg.reload(); pg.evaluate("h => { document.getElementById('chat').innerHTML = h }", h); pg.evaluate("c => { (0,eval)(c) }", code)
        f2 = None
        for _ in range(40):
            pg.wait_for_timeout(250); f2 = next((f for f in pg.frames if 'index.html' in f.url), None)
            if f2 and f2.query_selector('[data-a=continue]'): break
        f2.click('[data-a=continue]'); pg.wait_for_timeout(300); return f2
    fr = reload_with(html); pg.wait_for_timeout(6000)
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 11 and '回溯' not in fr.inner_text('#toast') and fr.evaluate("__xmas.RW._log().length") == 4, fr.inner_text('#toast')
    # 等回覆的途中重新整理：回來之後，回覆寫完要自動入帳（不用重送）
    pg.evaluate("window.DELAY=600000"); n0 = fr.evaluate("__xmas.G.s.sendNo")
    fr.fill('#inp', '重新整理前送出的話'); fr.click('[data-a=send]'); pg.wait_for_function("window.SENT.length===1", timeout=5000); pg.wait_for_timeout(2300)
    html = pg.evaluate("document.getElementById('chat').innerHTML")
    fr = reload_with(html)
    assert fr.evaluate("__xmas.U.mode") == 'talk' and fr.evaluate("__xmas.G.s.sendNo") == n0 + 1 and fr.evaluate("__xmas.U.sent.no") == n0 + 1
    pg.evaluate("add('is-ai', '【薰:shy】「……你回來了。」\\n```tjs\\n{\"favor\":{\"id\":\"kaoru\",\"n\":-1}}\\n```')")
    fr.wait_for_function("__xmas.G.s.h.kaoru.favor===10 && __xmas.U.mode==='pages'", timeout=9000)
    pg.wait_for_timeout(4000); assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 10, '不可以重複入帳'
    b.close()
print('\n'.join(errs) if errs else '載入器整合測試通過')
sys.exit(1 if errs else 0)
