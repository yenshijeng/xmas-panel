/* 產生版面規則：loader/rules.json。用法：node tools/build-rules.js
 * 版面規則只放一小段：載入 GitHub Pages 上的 loader/loader.js（每 10 分鐘換一次快取參數）。之後改載入器只要 push。
 * mountTrigger：[[XMAS_PANEL]]，mountLayer：under。 */
var fs = require('fs'), path = require('path');
var root = path.join(__dirname, '..');
var LOADER = 'https://yenshijeng.github.io/xmas-panel/loader/loader.js';
var js = "this.onerror=null;window.XMAS_LOADER=1;if(!window.XMASP&&!document.getElementById('xm-ld')){var s=document.createElement('script');s.id='xm-ld';s.src='" + LOADER + "?v='+Math.floor(Date.now()/600000);s.onload=function(){s.remove()};s.onerror=function(){s.remove()};document.head.appendChild(s)}";
var rules = [
  { id: 'xm-panel', name: '聖誕倒數面板載入器 v1.0', find: '[[XMAS_PANEL]]',
    replace: '<span hidden></span><img src="data:," alt="" style="display:none" onerror="' + js + '">', enabled: true },
  // 玩家訊息後面的標頭：藏起來，但內容留在頁面上（載入器要讀裡面的發送號）
  { id: 'xm-head', name: '摺疊倒數資料', find: '/\\[\\[TJS\\]\\]([\\s\\S]*?)\\[\\[\\/TJS\\]\\]/g',
    replace: '<span class="tj-hd" style="display:none">$1</span><span style="opacity:.55;font-size:12px">🎄 已附倒數資料</span>', enabled: true },
  { id: 'xm-tail', name: '隱藏提醒句', find: '/（照格式回覆[^）]*）/g', replace: '', enabled: true },
  { id: 'xm-ev', name: '藏起 AI 的 tjs 區塊', find: '/```tjs\\s*([\\s\\S]*?)```/g', replace: '<div class="tj-ev" style="display:none">$1</div>', enabled: true }
];
var out = path.join(root, 'loader/rules.json');
fs.writeFileSync(out, JSON.stringify(rules, null, 2));
console.log('寫入 loader/rules.json', fs.statSync(out).size, 'bytes；mountTrigger=[[XMAS_PANEL]]，mountLayer=under');
