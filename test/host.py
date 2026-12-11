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
    assert sent.startswith('妳常常在課堂上睡著嗎？') and '[[TJS]]' in sent and '"發送號":1' in sent and '本時段鎖定' in sent and '神崎薰' in sent, sent[:300]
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
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 10 and '"發送號":2' in pg.evaluate('window.SENT[1]')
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
    assert fr.evaluate("__xmas.G.s.h.kaoru.favor") == 10
    b.close()
print('\n'.join(errs) if errs else '載入器整合測試通過')
sys.exit(1 if errs else 0)
