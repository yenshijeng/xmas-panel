"""雲端存檔測試：python3 test/cloud.py（在 repo 根目錄執行）。
用假的 lt-save Worker（攔截 https://lt-save.chicofy.workers.dev）模擬兩台裝置與另一張卡：
開啟雲端存檔、自動上傳、另一台輸入同步碼後接著玩、衝突詢問、清單與刪除、不能跨卡讀檔、同步碼由宿主頁保管。"""
import os, json, threading, http.server, functools, urllib.parse
from playwright.sync_api import sync_playwright
repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8769), functools.partial(Q, directory=repo))
threading.Thread(target=srv.serve_forever, daemon=True).start()
rules = json.load(open(repo + '/loader/rules.json', encoding='utf-8'))
code = open(repo + '/loader/loader.js', encoding='utf-8').read()
API = 'https://lt-save.chicofy.workers.dev'
DB, LOG = {}, []
def worker(route):   # 行為照 共用模組/lt-save_worker_v0.1.js
    rq = route.request; u = urllib.parse.urlparse(rq.url); q = dict(urllib.parse.parse_qsl(u.query))
    sc = (rq.headers.get('x-sync-code') or '').upper(); LOG.append((rq.method, u.path))
    hdr = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Code', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'}
    def out(o, st=200): route.fulfill(status=st, headers=hdr, content_type='application/json', body=json.dumps(o))
    if rq.method == 'OPTIONS': return route.fulfill(status=204, headers=hdr, body='')
    if len(sc) != 16: return out({'error': 'bad_code'}, 400)
    if u.path == '/v1/save' and rq.method == 'GET':
        r = DB.get((sc, q['game'], q['role'], q['key']))
        return out({k: r[k] for k in ('mode', 'ver', 'updated', 'label', 'uSeen', 'data')}) if r else out({'error': 'not_found'}, 404)
    if u.path == '/v1/save' and rq.method == 'POST':
        b = json.loads(rq.post_data); k = (sc, b['game'], b['role'], b['key']); cur = DB.get(k)
        if cur:
            if cur['ver'] != b['base']: return out({'error': 'conflict', 'remote': {'ver': cur['ver'], 'updated': cur['updated'], 'label': cur['label']}}, 409)
            ver = cur['ver'] + 1
        else:
            if b['base'] != 0: return out({'error': 'conflict', 'remote': None}, 409)
            ver = 1
        DB[k] = {'mode': b['mode'], 'ver': ver, 'updated': 1797000000000 + len(LOG) * 60000, 'label': b['label'], 'uSeen': b['uSeen'], 'data': b['data']}
        return out({'ver': ver, 'updated': DB[k]['updated']})
    if u.path == '/v1/list':
        return out({'items': [{'key': k[3], 'ver': v['ver'], 'updated': v['updated'], 'size': len(v['data']), 'label': v['label']} for k, v in DB.items() if k[:3] == (sc, q['game'], q['role'])]})
    if u.path == '/v1/save' and rq.method == 'DELETE':
        DB.pop((sc, q['game'], q['role'], q['key']), None); return out({'ok': True})
    out({'error': 'not_found'}, 404)

errs = []
def device(br, role='test-role', conv='conv-A', cx=None):
    if not cx:
        cx = br.new_context(viewport={'width': 390, 'height': 780}); cx.route(API + '/**', worker)
        cx.add_init_script('window.LT_CLOUD_DELAY=300;')
    pg = cx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script('window.RULES=' + json.dumps(rules[1:]) + ';window.XMAS_BASE="http://127.0.0.1:8769/";window.__xmNet={id:"%s",vue:""};' % conv)
    pg.goto('http://127.0.0.1:8769/test/host.html?roleId=' + role); pg.evaluate("c => { (0,eval)(c) }", code)
    fr = None
    for _ in range(40):
        pg.wait_for_timeout(250); fr = next((f for f in pg.frames if 'index.html' in f.url), None)
        if fr and (fr.query_selector('#pname') or fr.query_selector('[data-a=continue]')): break
    return pg, fr
def fav(fr): return fr.evaluate("__xmas.G.s.h.kaoru.favor")
def wait(fr, js, why, ms=6000):
    try: fr.wait_for_function(js, timeout=ms)
    except Exception: raise AssertionError(why + '｜' + json.dumps(fr.evaluate("({st:__xmas.CS.st,msg:__xmas.CS.msg,mode:__xmas.U.mode,toast:document.getElementById('toast').textContent})"), ensure_ascii=False) + '｜' + str(LOG[-6:]))
def e1(fr):   # 開局 → 薰 E1 選第一個（好感 8）
    fr.fill('#pname', '齊格飛'); fr.click('[data-a=start]')
    for _ in range(8): fr.click('#dlg'); fr.page.wait_for_timeout(100)
    fr.evaluate("(()=>{__xmas.G.goto('faculty');__xmas.idle();})()"); fr.click('.chip')
    for _ in range(8):
        if fr.query_selector('#choices.on'): break
        fr.click('#dlg'); fr.page.wait_for_timeout(150)
    fr.click('#choices button'); fr.page.wait_for_timeout(300)

with sync_playwright() as p:
    kw = {'executable_path': '/usr/bin/google-chrome', 'args': ['--no-sandbox']} if os.path.exists('/usr/bin/google-chrome') else {}
    br = p.chromium.launch(**kw)
    # ---- 裝置 A：開局、開啟雲端存檔、自動上傳 ----
    pa, a = device(br)
    assert a.query_selector('[data-a=cloud]') and not a.inner_html('#t-cloud'), '標題要有雲端存檔按鈕'
    e1(a); assert fav(a) == 8 and not DB, '沒有同步碼時不該上傳'
    a.click('#b-chat'); pa.wait_for_timeout(300); assert 'xm-min' in pa.evaluate("document.getElementById('xm-root').className"), '頂欄的 💬 要能回聊天頁'
    pa.click('.xm-fab'); pa.wait_for_timeout(300)
    a.click('[data-open=note]'); a.click('[data-tab=sys]'); a.click('[data-a=cloud]'); a.click('[data-a=c-new]')
    wait(a, "__xmas.CL.code().length===16 && !!document.querySelector('.ccode')", '開啟後要顯示同步碼')
    sc = a.evaluate("__xmas.CL.code()")
    assert pa.evaluate("localStorage.getItem('xmas.cloud.code')") == sc, '同步碼要交給宿主頁保管'
    wait(a, "__xmas.CS.st==='ok'", '開啟後要自動上傳'); k = (sc, 'xmas', 'test-role', 'conv:conv-A')
    assert DB[k]['ver'] == 1 and '齊格飛' in DB[k]['label'] and 'xmas_cg_kaoru_01' in DB[k]['data']
    wait(a, "!!document.querySelector('#c-list .crow')", '清單要列出這個對話'); assert '這個對話' in a.inner_text('#c-list')
    a.click('[data-a=close]')
    a.fill('#inp', '哈囉'); a.click('[data-a=send]'); wait(a, "__xmas.U.mode==='pages'", '收到回覆', 8000)
    wait(a, "__xmas.CS.st==='ok'", '有新進度要再上傳'); assert DB[k]['ver'] >= 2 and fav(a) == 10
    v_a = DB[k]['ver']
    # ---- 裝置 B：輸入同步碼 → 標題出現「從雲端接著玩」→ 載入 ----
    pb, b = device(br)
    assert b.query_selector('#pname'), 'B 是全新的裝置'
    b.click('[data-a=cloud]'); b.fill('#c-in', sc[:4].lower() + '-' + sc[4:8] + ' ' + sc[8:]); b.click('[data-a=c-set]')
    wait(b, "!!document.querySelector('#c-list .crow')", 'B 輸入同步碼後看得到清單'); b.click('[data-a=close]')
    wait(b, "!!document.querySelector('#t-cloud [data-cl]')", 'B 的標題要有從雲端接著玩'); b.click('#t-cloud [data-cl]')
    wait(b, "__xmas.G && __xmas.U.mode!=='title'", 'B 載入後進遊戲'); assert fav(b) == 10 and b.evaluate("__xmas.U.album.xmas_cg_kaoru_01") == 1 and b.evaluate("__xmas.G.s.player['名字']") == '齊格飛'
    wait(b, "__xmas.CS.st==='ok'", 'B 載入後是已同步')
    # B 往下玩 → 上傳成新版本
    for _ in range(6):
        if b.query_selector('[data-a=end]'): break
        b.click('#dlg'); pb.wait_for_timeout(150)
    b.click('[data-a=end]'); pb.wait_for_timeout(600); slot_b = b.evaluate("__xmas.G.s.day+':'+__xmas.G.s.slot")
    wait(b, "__xmas.CS.st==='ok'", 'B 的新進度要上傳'); assert DB[k]['ver'] > v_a
    # ---- 回到 A：再存檔 → 衝突，不覆蓋 → 選用雲端的 ----
    v_b = DB[k]['ver']
    for _ in range(6):
        if a.query_selector('#inp'): break
        a.click('#dlg'); pa.wait_for_timeout(150)
    a.evaluate("__xmas.save()"); wait(a, "__xmas.CS.st==='conflict'", 'A 要偵測到衝突'); assert DB[k]['ver'] == v_b, '衝突時不可覆蓋雲端'
    a.click('[data-open=note]'); a.click('[data-tab=sys]'); a.click('[data-a=cloud]'); a.click('[data-a=c-up]')
    wait(a, "/要用哪一份/.test(document.getElementById('modal').textContent)", '要跳出比較視窗'); a.click('.phone button >> nth=0')
    wait(a, "__xmas.G.s.day+':'+__xmas.G.s.slot==='%s' && __xmas.CS.st==='ok'" % slot_b, 'A 選雲端後要變成 B 的進度')
    # A 重新整理：版本一致，不該再問
    pa.reload(); pa.evaluate("c => { (0,eval)(c) }", code)
    for _ in range(40):
        pa.wait_for_timeout(250); a = next((f for f in pa.frames if 'index.html' in f.url), None)
        if a and a.query_selector('[data-a=continue]'): break
    a.click('[data-a=continue]'); wait(a, "__xmas.CS.st==='ok'", '重新整理後是已同步'); assert '要用哪一份' not in a.inner_text('#modal')
    # A 選「用這台的」那條路：B 再上傳一次製造衝突
    b.evaluate("__xmas.G.s.money=12345;__xmas.save()"); wait(b, "__xmas.CS.st==='ok'", 'B 再上傳'); v_b = DB[k]['ver']
    a.evaluate("__xmas.G.s.money=777;__xmas.save()"); wait(a, "__xmas.CS.st==='conflict'", 'A 第二次衝突')
    a.click('[data-open=note]'); a.click('[data-tab=sys]'); a.click('[data-a=cloud]'); a.click('[data-a=c-up]'); a.click('.phone button >> nth=1')
    wait(a, "__xmas.CS.st==='ok'", 'A 覆蓋雲端'); assert DB[k]['ver'] == v_b + 1 and json.loads(json.loads(DB[k]['data'])['save'])['eng']['money'] == 777
    # ---- 另一張卡：同一組同步碼也看不到 ----
    pc, c = device(br, role='other-role', conv='conv-C', cx=pa.context)
    assert pc.evaluate("localStorage.getItem('xmas.cloud.code')") == sc
    wait(c, "__xmas.CL.code()==='%s'" % sc, '同一個瀏覽器的另一張卡會沿用宿主頁保管的同步碼')
    pc.wait_for_timeout(1200); assert not c.inner_html('#t-cloud'), '另一張卡不可以看到這張卡的雲端存檔'
    c.click('[data-a=cloud]'); wait(c, "/還沒有存檔/.test(document.getElementById('c-list').textContent)", '另一張卡的清單是空的')
    # 存檔碼也不能跨卡
    a.click('[data-open=note]'); a.click('[data-tab=sys]'); a.click('[data-a=export]'); sv = a.input_value('#code')
    c.click('[data-a=close]'); e1(c); c.click('[data-open=note]'); c.click('[data-tab=sys]'); c.fill('#code', sv); c.click('[data-a=import]')
    pc.wait_for_timeout(300); assert '另一張卡' in c.inner_text('#toast') and c.evaluate("__xmas.G.s.money") != 777
    # ---- 清單刪除、移除同步碼 ----
    a.click('[data-a=cloud]'); wait(a, "!!document.querySelector('#c-list [data-cd]')", '清單'); a.click('#c-list [data-cd]'); a.click('.phone button >> nth=0')
    wait(a, "/還沒有存檔/.test((document.getElementById('c-list')||{}).textContent||'')", '刪除後清單變空'); assert k not in DB
    a.click('[data-a=c-off]'); a.click('.phone button >> nth=0'); pa.wait_for_timeout(400)
    assert a.evaluate("__xmas.CL.code()") == '' and pa.evaluate("localStorage.getItem('xmas.cloud.code')") == ''
    n = len(LOG); a.evaluate("__xmas.save()"); pa.wait_for_timeout(900); assert len(LOG) == n, '移除同步碼後不該再連雲端'
    br.close()
assert not errs, errs
print('雲端存檔測試通過（%d 個請求）' % len(LOG))
