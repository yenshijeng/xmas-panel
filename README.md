# xmas-panel｜櫻花都・聖誕倒數 面板

LunaTalk 遊戲卡的面板（GitHub Pages）。目前進度：**M1 資料＋引擎、M2 事件劇本、M3 舞台與介面、M4 載入器與版面規則**。直接開 `index.html` 是展示模式（內建假回覆）；嵌在 LunaTalk 時由 `loader/loader.js` 接上聊天。

| 檔案 | 內容 |
|---|---|
| `index.html`、`css/style.css` | 頁面與樣式（9:16 舞台，尺寸全用舞台寬度比例） |
| `js/app.js` | 介面：舞台、分頁對話框、地圖、記事本、相冊、商店、約她、聖誕夜與結局 |
| `js/host.js` | 和載入器之間的橋；獨立開啟時是展示模式 |
| `js/store.js` | 存檔：IndexedDB（共用資料庫 yenshijeng-lt-store），退回 localStorage、記憶體 |
| `loader/loader.js` | 載入器：建 iframe、送出、把聊天內容交給面板、對話編號、存檔備份 |
| `tools/build-rules.js` → `loader/rules.json` | 版面規則（mountTrigger `[[XMAS_PANEL]]`、mountLayer `under`） |
| `test/host.html`、`test/host.py` | 假的 LunaTalk 頁面與載入器整合測試：`python3 test/host.py` |
| `img/` | 圖檔：`char`、`cg`、`face`、`bg`、`ui`（從 `同級生_大學版\web` 複製過來） |
| `js/data.js` | 資料：設定值、12 地點、6 人行程、事件條件、約會地點、禮物 |
| `js/events.js` | 劇本：24 段事件的開場頁、選項、已確認事實、E4 變化頁與禮物頁、共用結局 |
| `js/engine.js` | 引擎：時段推進、她在哪、事件條件、好感、約定、錢、聖誕夜結局、AI 標頭與回覆解析、存檔 |
| `sim/test.js` | 單元測試：`node sim/test.js` |
| `sim/check_events.js` | 劇本檢查（圖檔名、表情、頁長）：`node sim/check_events.js` |
| `sim/autoplay.js` | 自動玩家，驗證時間預算：`node sim/autoplay.js 300` |
| `sim/result_v0.1.txt` | 目前數值的模擬結果 |

共用模組（正本在 xiuxian-panel，不要在這裡改）：`loader/lt-model.js`、`js/lt-model-ui.js`（面板內切換 AI 模型）、`js/lt-rewind.js`（回溯／重說／改寫偵測：玩家在原生聊天頁回溯或重說時，遊戲進度跟著退回；接線在 `js/app.js` 的「回溯／重說／改寫」一節）。

還沒做：回溯／重說偵測（lt-rewind）。

## 雲端存檔（面板 0.7.0、載入器 1.3）
- 共用模組 `js/lt-cloud.js`（正本在 sim-panel，不要在這裡改）；接線在 `js/app.js` 的「雲端存檔」一節。後端是 Cloudflare Worker `lt-save`，規格見專案「共用模組/雲端存檔_規格_v0.1.md」。
- 遊戲代號 `xmas`，雲端鍵 `conv:<對話編號>`，每個請求帶卡片 roleId（不能跨卡讀檔；存檔碼匯入也擋）。
- 雲端那一份＝`{v, role, save, album}`；相冊載入時合併。
- 同步碼另由載入器保管在 LunaTalk 頁面 `xmas.cloud.code`，沒有時沿用萬界的 `sim.cloud.code`（一位玩家一組碼）。
- 測試：`python3 test/cloud.py`（假 Worker，兩台裝置＋另一張卡）。
