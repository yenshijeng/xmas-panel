(function(){
/* 櫻花都・聖誕倒數 載入器 v1.2（從萬界面板載入器 v0.2 精簡而來）。v1.1：接上共用的模型切換模組 lt-model.js。v1.2：回報畫面上的訊息指紋清單（給面板的回溯／重說偵測用）。v1.3：保管雲端存檔的同步碼
   職責：建滿版容器與 iframe、把面板交來的文字填進輸入框並送出、把聊天內容（含發送號與 tjs 區塊）交給面板、
   判斷 AI 是否還在寫、讀對話編號、替面板保管存檔備份。版面規則只放載入這個檔的小片段。 */
if(window.XMASP)return;
var BASE=window.XMAS_BASE||'https://yenshijeng.github.io/xmas-panel/',UIK='xmas.embed.ui.v1',BAK='xmas.bak.v1',CLK='xmas.cloud.code',CLK2='sim.cloud.code';   /* 雲端存檔的同步碼：一位玩家一組，沒有自己的就沿用萬界面板存的 */
function lg(k){try{return localStorage.getItem(k)}catch(e){return null}}
function ls(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function djb(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h}
/* 存檔備份：面板的儲存空間被瀏覽器封鎖時用。依對話編號存，最多 8 個 */
function bakAll(){try{return JSON.parse(lg(BAK)||'{}')||{}}catch(e){return {}}}
function bakGet(id){var a=bakAll(),b=id&&a[id];return b&&b.code||''}
function bakPut(id,code){if(!id)return;var a=bakAll();if(!code)delete a[id];else a[id]={at:Date.now(),code:code};
var ks=Object.keys(a).sort(function(x,y){return a[y].at-a[x].at});while(ks.length>8)delete a[ks.pop()];
for(var n=0;n<8;n++){try{localStorage.setItem(BAK,JSON.stringify(a));return}catch(e){ks=Object.keys(a).sort(function(x,y){return a[y].at-a[x].at});if(ks.length<=1)return;delete a[ks.pop()]}}}
var waiting=false,wStart=0,gseen=0,ROLE=new window.URL(location.href).searchParams.get('roleId'),timer=null,gone=false,away=false,open=lg(UIK)!=='min',frame=null,root=null,storySig='',ready=false;
var CSS='#xm-root{position:fixed;z-index:9999;left:0;top:0;width:100%;height:100%;background:#0d1120;overflow:hidden}'+
'#xm-root *{box-sizing:border-box}#xm-root.xm-min{width:auto;height:auto;left:auto;right:10px;top:auto;bottom:120px;background:none;overflow:visible}'+
'#xm-root iframe{display:block;width:100%;height:100%;border:0;background:#0d1120}'+
'.xm-fab{min-width:58px;height:58px;padding:0 6px;border-radius:29px;background:#141a2e;border:2px solid #e8c27a;color:#e8c27a;font-size:22px;cursor:pointer;line-height:1}.xm-fab small{display:block;font-size:10px;color:#f4f1ea}'+
'.xm-fab.xm-spin{animation:xmp 1.1s ease-in-out infinite}@keyframes xmp{0%,100%{box-shadow:0 0 0 0 rgba(232,194,122,.7)}50%{box-shadow:0 0 0 10px rgba(232,194,122,0)}}'+
'.xm-fail{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);width:min(320px,86vw);background:#141a2e;border:1px solid #e8c27a;border-radius:10px;padding:14px;color:#f4f1ea;font:14px/1.6 system-ui,sans-serif;text-align:center}.xm-fail button{margin:8px 4px 0;background:#0d1120;border:1px solid #e8c27a;color:#e8c27a;border-radius:8px;padding:6px 14px;font-size:14px;cursor:pointer}'+
'@media (max-width:700px){#xm-root.xm-min{bottom:calc(90px + env(safe-area-inset-bottom,0px))}}';
function inputEl(){var a=[].slice.call(document.querySelectorAll('textarea.uni-textarea-textarea'));return a.filter(function(el){return el.offsetParent!==null||el.getClientRects().length>0})[0]||a[0]||null}
function ui(){if(!root)return;root.className=open?'':'xm-min';if(frame)frame.style.display=open?'block':'none';
var fab=root.querySelector('.xm-fab'),sec=waiting?Math.floor((Date.now()-wStart)/1000):0;
if(fab){fab.style.display=open?'none':'block';fab.className='xm-fab'+(waiting?' xm-spin':'');fab.innerHTML=waiting?'⏳<small>'+sec+'s</small>':'🎄<small>倒數</small>'}}
function wOn(){if(waiting)return;waiting=true;wStart=Date.now();ui()}
function wOff(){if(!waiting)return;waiting=false;ui();setTimeout(story,200)}
function setOpen(v){open=v;ls(UIK,v?'open':'min');ui();if(v)watch()}
/* 面板頁載不出來（例如網路擋住 github.io）：顯示說明＋回聊天 */
var wdT=0,failEl=null;function watch(){clearTimeout(wdT);if(ready)return;wdT=setTimeout(function(){if(ready||!open||!root)return;
if(!failEl){failEl=document.createElement('div');failEl.className='xm-fail';failEl.innerHTML='面板載入不出來。<br>可能是網路連不到 github.io（面板放在那裡），或連線較慢。可以改用行動網路再試。<br><button data-f="retry">重試</button><button data-f="back">回聊天</button>';root.appendChild(failEl)}
failEl.style.display='block'},12000)}
function failHide(){clearTimeout(wdT);if(failEl)failEl.style.display='none'}
function send(m){try{m.tj=1;frame.contentWindow.postMessage(m,'*')}catch(e){}}
function fill(text){var ta=inputEl();
if(!ta){try{navigator.clipboard.writeText(text)}catch(e){}send({t:'fillres',ok:false,msg:'找不到聊天輸入框，內容已複製，請回聊天頁自行貼上送出'});return}
Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(ta,text);
ta.dispatchEvent(new Event('input',{bubbles:true}));
var clk=function(){var b=document.querySelector('[data-lt="send"]');if(b)b.click()};
setTimeout(function(){clk();setTimeout(function(){try{if(ta.isConnected&&ta.value===text){clk();setTimeout(function(){try{if(ta.isConnected&&ta.value===text)send({t:'fillres',ok:false,msg:'沒有自動送出，內容已在聊天輸入框，請回聊天頁按送出'})}catch(e){}},1200)}}catch(e){}},1200)},150);wOn()}
/* 聊天內容 */
function vis(a){var on=a.some(function(e){return e.getClientRects().length>0});return on?a.filter(function(e){return e.getClientRects().length>0}):a}
function isUser(m){return m.classList.contains('is-user')||m.getAttribute('data-lt-role')==='user'}
function allMsgs(){var all=[].slice.call(document.querySelectorAll('.message-item,[data-lt="message"]')).filter(function(m){return !root.contains(m)&&!m.classList.contains('is-system-only')&&!m.classList.contains('summary-message')});return vis(all.filter(function(m){return !all.some(function(o){return o!==m&&o.contains(m)})}))}
function blkTxt(el){var c=el.cloneNode(true);[].forEach.call(c.querySelectorAll('br'),function(b){b.replaceWith('\n')});return (c.textContent||'').trim()}
/* AI 回覆 → 純文字：一段一行，最後接上 tjs 區塊（被版面規則藏成 .tj-ev，或還是程式碼框） */
function aiText(item){var rt=item.querySelector('.message-bubble')||item,out=[],ev='';
[].forEach.call(rt.querySelectorAll('p,li'),function(el){if(el.closest('pre,.tj-ev,.tj-hd,hc-form,hc-collapse,hc-btn,.action-buttons,.message-actions,.thinking-panel,#xm-root'))return;var t=blkTxt(el);if(t)out.push(t)});
[].forEach.call(rt.querySelectorAll('.tj-ev,pre code'),function(c){if(c.closest('.thinking-panel'))return;var t=(c.textContent||'').trim();if(/"favor"|"fact"/.test(t))ev=t});
if(!out.length){var tx=(rt.innerText||'').trim();if(tx)out=tx.split(/\n+/)}
return out.join('\n')+(ev?'\n`'+'``tjs\n'+ev+'\n``'+'`':'')}
/* 玩家訊息：連同藏起來的標頭一起取（面板靠裡面的發送號對回覆） */
function userText(m){var rt=m.querySelector('.message-bubble')||m;return (rt.textContent||'').trim()}
function story(){if(!ready)return;var items=[];allMsgs().slice(-12).forEach(function(m){if(isUser(m)){var t=userText(m);if(t)items.push({r:'u',text:t.slice(-2500)})}else{var a=aiText(m);if(a)items.push({r:'a',text:a})}});
var sig=djb(JSON.stringify(items))+':'+items.length+':'+(waiting?1:0);
if(sig!==storySig||waitingPanel){storySig=sig;send({t:'story',items:items,busy:waiting})}}
var waitingPanel=false;
/* 回溯／重說／改寫偵測（面板端是共用模組 LTRewind，正本在 xiuxian-panel）：每秒算畫面上最近 60 則訊息的指紋清單，穩定 3 秒才送 tl。
   玩家訊息用發送號（'u'+djb('send#'+號碼)，沒有發送號的用內文），AI 回覆用去空白內文的雜湊再接上前一則玩家訊息的發送號（兩回合回覆一字不差時才分得開）；算法要和 js/host.js 的 afp、js/app.js 送給 LTRewind 的字串一致 */
function nrm(t){return String(t||'').replace(/\s+/g,'').slice(0,200)}
function uNo(m){var k=/"發送號"\s*:\s*(\d+)/.exec(userText(m));return k?k[1]:''}
function uFp(m){var k=uNo(m);return 'u'+djb(k?'send#'+k:nrm(userText(m)))}
function aFp(m,no){var t=aiText(m).replace(/\s+/g,'');return t?'a'+djb(t)+(no?':'+no:''):''}
var tlSig='',tlN=0,tlSent='',cvId='';
function tlScan(){if(!ready||waiting)return;var list=[],no='';allMsgs().slice(-60).forEach(function(m){var f;if(isUser(m)){no=uNo(m);f=uFp(m)}else f=aFp(m,no);if(f)list.push(f)});
if(!list.length)return;var sig=cvId+'|'+list.join(',');if(sig!==tlSig){tlSig=sig;tlN=0;return}if(++tlN<3||sig===tlSent)return;tlSent=sig;send({t:'tl',conv:cvId,list:list})}
/* 對話編號（做法同萬界面板）：讀 Vue 元件，加上攔網路請求補「回溯」切換 */
function cvWalkV(vn,d,o){if(!vn||d>400||typeof vn!=='object')return;if(vn.component){cvWalkI(vn.component,d+1,o);return}if(vn.suspense&&vn.suspense.activeBranch)cvWalkV(vn.suspense.activeBranch,d+1,o);if(Array.isArray(vn.children))for(var i=0;i<vn.children.length;i++)cvWalkV(vn.children[i],d+1,o)}
function cvWalkI(ins,d,o){if(!ins||d>400)return;var n=ins.type&&(ins.type.name||ins.type.__name);if(n==='rw-chatDetail'&&ins.props&&ins.props.conversationId)o.push(ins);cvWalkV(ins.subTree,d+1,o)}
function convVue(){try{var a=document.querySelector('#app'),r=a&&a.__vue_app__&&a.__vue_app__._instance;if(!r)return '';var o=[];cvWalkI(r,0,o);if(!o.length)return '';
var ok=function(x){if(x.isDeactivated||x.isUnmounted)return false;var rid=x.props&&x.props.roleId;if(rid&&ROLE&&String(rid)!==ROLE)return false;return true};var seeE=function(x){var el=x.subTree&&x.subTree.el;if(!el||!el.isConnected)return false;var n=el.nodeType===1?el:(el.parentElement);return !!n&&n.getClientRects().length>0};var c=o.filter(ok),v=c.filter(seeE);var id=String((v[v.length-1]||c[c.length-1]||o[o.length-1]).props.conversationId);if(id)window.__xmVueLast=id;return id}catch(e){return ''}}
function netHook(){if(window.__xmNetHook)return;window.__xmNetHook=1;var P=XMLHttpRequest.prototype,O=P.open,S=P.send,re=/conversation[_-]?id["']?\s*[:=]\s*["']?([0-9a-f-]{36})/i;function rec(id){if(id){var cv=convVue()||window.__xmVueLast||'';window.__xmNet={id:id,vue:cv,at:Date.now()}}}P.open=function(m,u){this.__xmu=String(u||'');return O.apply(this,arguments)};P.send=function(b){var x=this,u=x.__xmu||'';try{if(u.indexOf('/role/loadConversation')>=0){var m=(u+' '+(typeof b==='string'?b:'')).match(re);if(m)rec(m[1])}else if(u.indexOf('/conversation/saveAndStartNew')>=0){x.addEventListener('load',function(){try{var t=String(x.responseText||''),j=JSON.parse(t),d=j&&(j.data||j.result)||{},id=d.conversationId||(t.match(re)||[])[1];rec(id)}catch(e){}})}}catch(e){}return S.apply(this,arguments)}}
function convId(){var v=convVue(),n=window.__xmNet;if(n&&n.id&&n.vue===v)return n.id;return v}
var cvLast=null,cvPrev='',cvN=0,autoK='';
function convWatch(force){if(!ready)return;var all=allMsgs();if(!all.some(function(m){return !isUser(m)}))return;var u=all.filter(isUser).length,id=convId(),k=id+'|'+(u>0?1:0);
if(k!==cvPrev){cvPrev=k;cvN=0}cvN++;if(cvN<2)return;if(u===0&&!open&&autoK!==k){autoK=k;setOpen(true)}if(!force&&k===cvLast)return;cvLast=k;cvId=id;send({t:'conv',id:id,u:u,bak:bakGet(id),role:ROLE||'',cloud:lg(CLK)||lg(CLK2)||''})}
/* 換 AI 模型（共用模組 lt-model.js，正本在 xiuxian-panel）：選模型頁期間暫停掃描對話 */
function mpage(){return !!(window.LTModel&&LTModel.busyPage())||location.pathname.indexOf('modelSelect')>=0}
function onMsg(e){var d=e.data;if(!d||d.tj!==1||!frame||e.source!==frame.contentWindow)return;
if(typeof d.t==='string'&&d.t.indexOf('model:')===0){if(window.LTModel)LTModel.handle(d);else send({t:d.t==='model:pick'?'model:res':d.t,ok:false,err:'模型切換模組還沒載入，請稍後再試'});return}
if(d.t==='hello'){ready=true;failHide();cvLast=null;storySig='';tlSent='';setTimeout(function(){if(window.LTModel)LTModel.handle({t:'model:cur?'})},800);setTimeout(story,300);setTimeout(function(){convWatch(true)},900)}
else if(d.t==='min')setOpen(false);
else if(d.t==='open')setOpen(true);
else if(d.t==='bak')bakPut(d.conv,d.code);
else if(d.t==='cloud'){ls(CLK,String(d.code||''))}
else if(d.t==='waiting'){waitingPanel=!!d.on}
else if(d.t==='tl?'){tlSent=''}
else if(d.t==='fill')fill(String(d.text||''))}
window.addEventListener('message',onMsg);
/* 站內換到另一張卡：新卡的載入片段在舊載入器還在時就跑過了，這裡幫它重跑一次 */
function rearm(){var n=0,t=setInterval(function(){if(window.XMASP||window.SIMP||window.XXS||++n>40){clearInterval(t);return}
var im=[].slice.call(document.querySelectorAll('img[onerror*="XMAS_LOADER"],img[onerror*="SIM_MODE"],img[onerror*="XX_LOADER"],img[onerror*="IS_LOADER"]')).filter(function(i){var p=i.parentElement;return i.isConnected&&p&&p.getClientRects().length>0});
if(!im.length)return;clearInterval(t);var i=im[im.length-1],h=i.getAttribute('onerror');i.removeAttribute('onerror');i.setAttribute('onerror',h);i.src='data:,'+Date.now()},500)}
function dispose(){if(gone)return;gone=true;try{var ld=document.getElementById('xm-ld');if(ld)ld.remove()}catch(e){}clearInterval(timer);window.removeEventListener('message',onMsg);try{root&&root.remove()}catch(e){}if(window.XMASP&&window.XMASP.dispose===dispose)delete window.XMASP}
var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
root=document.createElement('div');root.id='xm-root';root.innerHTML='<button class="xm-fab" data-a="open"></button>';
frame=document.createElement('iframe');frame.setAttribute('title','xmas-panel');frame.setAttribute('allow','clipboard-write');
function src(){return BASE+'index.html?_='+Date.now()}
frame.src=src();root.insertBefore(frame,root.firstChild);
root.addEventListener('click',function(e){var f=e.target.closest('[data-f]');if(f){failHide();if(f.getAttribute('data-f')==='back')setOpen(false);else{frame.src=src();watch()}return}if(e.target.closest('[data-a]'))setOpen(true)});
document.body.appendChild(root);ui();if(open)watch();try{netHook()}catch(e){}
window.XMASP={ver:'1.3',dispose:dispose};
function ltmAttach(){if(window.LTModel)LTModel.attach({send:send,hide:function(){setOpen(false)}})}
if(window.LTModel)ltmAttach();else{var lm=document.createElement('script');lm.src=BASE+'loader/lt-model.js?_='+Math.floor(Date.now()/600000);lm.onload=ltmAttach;document.head.appendChild(lm)}
try{if(window.luna&&typeof luna.on==='function'){luna.on('dispose',dispose);
try{luna.on('conversation:switch',function(){cvLast=null;storySig='';setTimeout(function(){convWatch(true);story()},600)})}catch(e){}
luna.on('message:done',function(){wOff();setTimeout(function(){try{story()}catch(e){}},300)})}}catch(e){}
function thinking(){try{var L=document.querySelectorAll('uni-text span');for(var i=L.length-1;i>=0;i--){if((L[i].textContent||'').trim()==='思考'+'中')return true}}catch(e){}return false}
timer=setInterval(function(){try{var r=new window.URL(location.href).searchParams.get('roleId');if(r&&ROLE&&r!==ROLE){dispose();rearm();return}
if(!r){if(!away){away=true;if(root)root.style.display='none'}return}
if(away){away=false;cvLast=null;storySig=''}
if(root)root.style.display=location.pathname.indexOf('historySelect')<0?'':'none';
if(!root.isConnected){dispose();return}
var g=document.body.innerText.indexOf('正在'+'回覆')>=0||thinking()||!!document.querySelector('[data-lt="send"].is-stop');if(g){gseen=Date.now();wOn()}else if(waiting&&Date.now()-gseen>2500&&Date.now()-wStart>3000)wOff();if(waiting)ui();
if(!document.hidden&&!mpage()){story();convWatch();tlScan();if(window.LTModel)LTModel.tick()}}catch(e){}},1000);
})();
