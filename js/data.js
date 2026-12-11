/* 櫻花都・聖誕倒數｜資料檔 v0.1（M1）
 * 只放資料，不放邏輯。瀏覽器：window.XmasData；Node：require。
 * 事件的文字（開場、選項、事實）在 M2 補進 events.*.pages / options[].text / options[].fact。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XmasData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CFG = {
    version: '0.1',
    month: 12, firstDate: 4, firstWd: 5,      // 12/4 是星期五（0=日）
    days: 21,                                  // 12/4～12/24
    slotIds: ['am', 'pm', 'eve', 'night'],
    slotNames: ['上午', '下午', '傍晚', '深夜'],
    wdNames: ['日', '一', '二', '三', '四', '五', '六'],
    finalDay: 20, finalSlot: 2,                // 12/24 傍晚＝聖誕夜，結局
    startPlace: 'home',

    // 錢
    startMoney: 20000, wage: 6000, workPlace: 'shiori', workSlots: [1, 2],

    // 好感：見面本身給「基本分」（每人每天只給一次），AI 回報的好感另外有上限
    meetBase: 2, meetCap: 3,           // 日常見面：2 + AI 最多 3 ＝ 最多 +5
    dateBaseFree: 3, dateCapFree: 3,   // 約會（不花錢的地點）：最多 +6
    dateBasePaid: 4, dateCapPaid: 4,   // 約會（花錢的地點）：最多 +8
    meetFloor: -10,      // 一次見面最多扣到
    noShow: -15,         // 爽約
    cancelXmas: -15,     // 取消聖誕夜的約
    favorNeed: { e2: 25, e3: 65 },
    heartStep: 20,       // 每 20 好感一格愛心，共 5 格

    // 日期窗（day 索引，0＝12/4）
    e3Window: [10, 17],      // 12/14～12/21
    inviteWindow: [17, 19],  // 12/21～12/23 可以約聖誕夜

    // 約定
    dateMinStage: 2, dateCooldown: 2,   // 同一人兩次約會至少隔 2 天

    factsKeep: 12, recentKeep: 6
  };

  var STAGES = [
    { name: '陌生', limit: '還不認識。她不知道你的名字，保持陌生人的距離。' },
    { name: '認識', limit: '知道彼此名字、會打招呼閒聊。沒有肢體接觸，不談心事。' },
    { name: '熟悉', limit: '會開玩笑、偶爾並肩走。可以有不經意的碰觸，還沒有表白，也沒有戀人之間的親密。' },
    { name: '心動', limit: '彼此都有意識到對方。可以牽手、依偎、說曖昧的話；正式交往與更進一步的親密，留到聖誕夜。' },
    { name: '戀人', limit: '已經在一起，沒有限制。' }
  ];

  // 12 個地點。bg：{day, eve, night}，沒有的時段由面板用色調代替
  var PLACES = {
    faculty:       { short: '社會學部', xy: [41, 7], desc: '階梯教室裡坐了七成滿，暖氣只開了一半。', name: '社會學部・階梯教室', area: '學園區', bg: { day: 'faculty_day', eve: 'faculty_eve' } },
    studentcenter: { short: '學生中心', xy: [17, 14], desc: '學生餐廳飄著咖哩和咖啡的味道，到處是趕報告的人。', name: '學生中心・學生餐廳', area: '學園區', bg: { day: 'studentcenter_day' } },
    sakuramichi:   { short: '櫻道', xy: [44, 19], desc: '葉子落光的櫻花樹掛滿了燈串，一路延伸到校門。', name: '櫻道', area: '學園區', bg: { day: 'sakuramichi_day', night: 'sakuramichi_night' } },
    shiori:        { short: '喫茶栞', xy: [43, 56], desc: '櫻坂通上的老喫茶店。門上的鈴鐺、咖啡香，還有聖誕歌。', name: '櫻坂通・喫茶「栞」', area: '學園區', bg: { day: 'shiori_day', night: 'shiori_night' }, street: { day: 'sakurazaka_day', night: 'sakurazaka_night' } },
    ryuko:         { short: '流光百貨', xy: [64, 40], desc: '百貨的櫥窗全換成了聖誕佈置，禮品樓層擠滿了人。', name: '流光百貨', area: '商業區', bg: { day: 'ryuko_day', night: 'ryuko_night' }, shop: true },
    tsukishiro:    { short: '月白', xy: [67, 52], desc: '轉角的古著店，門口掛著手寫木牌。', name: '古著店「月白」', area: '商業區', bg: { day: 'tsukishiro_day', night: 'tsukishiro_night' } },
    meirou:        { short: '迷廊', xy: [87, 45], desc: '娛樂區的劇本殺專門店，大廳牆上貼滿了劇本海報。', name: '迷廊', area: '娛樂區', bg: { day: 'meirou_lobby', night: 'meirou_lobby' }, spots: { room: 'meirou_room' } },
    shrine:        { short: '櫻守神社', xy: [84, 9], desc: '參道積著薄雪，石燈籠一路排到拜殿。', name: '櫻守神社', area: '神社森林', bg: { day: 'shrine_day', night: 'shrine_night' } },
    rink:          { short: '溜冰場', xy: [60, 76], desc: '灣岸遊樂園的戶外溜冰場，摩天輪在後面慢慢轉。', name: '灣岸遊樂園・溜冰場', area: '海灣區', bg: { day: 'rink_day', night: 'rink_night' } },
    station:       { short: '車站前', xy: [45, 31], desc: '廣場中央立著一棵巨大的聖誕樹，人潮來來去去。', name: '車站前廣場', area: '中央', bg: { day: 'station_day', night: 'station_night' } },
    home:          { short: '你的房間', xy: [11, 41], desc: '櫻町的出租套房。書桌、床，還有沒摺的衣服。', name: '你的房間', area: '住宅區', bg: { day: 'home_day', night: 'home_night' } },
    corridor:      { short: '公寓走廊', xy: [16, 57], desc: '公寓三樓的走廊，隔壁就是早瀨小姐的房間。', name: '公寓走廊・陽台', area: '住宅區', bg: { day: 'corridor_night', night: 'corridor_night' }, spots: { balcony: 'balcony_night' } }
  };

  // 可以約會的地點與花費
  var DATE_PLACES = {
    sakuramichi: { cost: 0 }, shrine: { cost: 0 }, station: { cost: 0 },
    shiori: { cost: 1500 }, rink: { cost: 3000 }, meirou: { cost: 3500 }, ryuko: { cost: 4000 },
    home: { cost: 0, minStage: 3 }
  };

  // 禮物（流光百貨）。wish＝這位女主最想要的
  var GIFTS = {
    blanket:  { name: '電熱毯', price: 9800, wish: 'kaoru' },
    scissors: { name: '德國製裁縫剪刀', price: 14000, wish: 'akari' },
    snowglobe:{ name: '雪景玻璃球', price: 6800, wish: 'yukino' },
    guards:   { name: '冰刀套與新鞋帶', price: 8500, wish: 'kaho' },
    pen:      { name: '鋼筆', price: 16000, wish: 'rei' },
    dripper:  { name: '手沖咖啡組', price: 12000, wish: 'chiaki' },
    scarf:    { name: '圍巾', price: 5000 },
    cake:     { name: '聖誕蛋糕', price: 3000 }
  };

  /* 行程：wd＝平日、we＝週末，各 4 格（上午、下午、傍晚、深夜）
   * 格子寫法：null｜'地點'｜{p:'地點', after:'e2', spot:'room'}｜{alt:['單週地點','雙週地點']}
   * closedWd：這幾個星期幾整天不出現（公休）
   */
  function ev(place, favors, extra) {
    var o = { place: place, options: favors.map(function (f) { return { favor: f }; }) };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  var E1 = [8, 4, 0], E2 = [10, 5, 0], E3 = [12, 12], E4 = [0];

  var HEROINES = {
    kaoru: {
      name: '神崎薰', short: '薰', age: 19, role: '同班同學',
      schedule: {
        wd: ['faculty', 'studentcenter', null, null],
        we: [null, { alt: ['sakuramichi', 'shiori'] }, null, null]
      },
      events: {
        e1: ev('faculty', E1, { title: '初遇', cg: 'xmas_cg_kaoru_01' }),
        e2: ev('studentcenter', E2, { title: '親近', cg: 'xmas_cg_kaoru_02' }),
        e3: ev(null, E3, { title: '心結', cg: 'xmas_cg_kaoru_03', talkBg: 'cg' }),      // 在哪遇到她都會觸發（她把你拉回她房間）
        e4: ev('sakuramichi', E4, { title: '聖誕夜', cg: 'xmas_cg_kaoru_04' })
      }
    },
    akari: {
      name: '篠宮灯里', short: '灯里', age: 28, role: '古著店「月白」店主',
      schedule: {
        wd: [null, 'tsukishiro', 'tsukishiro', { p: 'tsukishiro', after: 'e2' }],
        we: ['ryuko', 'tsukishiro', 'tsukishiro', null],
        closedWd: [3]
      },
      events: {
        e1: ev('tsukishiro', E1, { title: '初遇', cg: 'xmas_cg_akari_01' }),
        e2: ev('tsukishiro', E2, { title: '親近', cg: 'xmas_cg_akari_02', slots: [2, 3] }),   // 打烊前後
        e3: ev('tsukishiro', E3, { title: '心結', cg: 'xmas_cg_akari_03' }),
        e4: ev('tsukishiro', E4, { title: '聖誕夜', cg: 'xmas_cg_akari_04' })
      }
    },
    yukino: {
      name: '白瀨雪乃', short: '雪乃', age: 21, role: '文學部三年級、櫻守神社巫女',
      schedule: {
        wd: [null, 'studentcenter', 'shrine', null],
        we: ['shrine', 'shrine', null, null]
      },
      events: {
        e1: ev('shrine', E1, { title: '初遇', cg: 'xmas_cg_yukino_01' }),
        e2: ev('shrine', E2, { title: '親近', cg: 'xmas_cg_yukino_02' }),
        // 條件達成後，日期窗內每天深夜她會出現在神社石階（特別出現）
        e3: ev('shrine', E3, { title: '心結', cg: 'xmas_cg_yukino_03', special: { slots: [3] }, lure: '雪乃傳來訊息：「今晚……方便來神社一趟嗎？」' }),
        e4: ev('shiori', E4, { title: '聖誕夜', cg: 'xmas_cg_yukino_04' })
      }
    },
    kaho: {
      name: '日向夏帆', short: '夏帆', age: 20, role: '體育系、溜冰場教練',
      schedule: {
        wd: ['sakuramichi', 'rink', 'rink', null],
        we: ['rink', 'rink', 'rink', null]
      },
      events: {
        e1: ev('rink', E1, { title: '初遇', cg: 'xmas_cg_kaho_01' }),
        e2: ev('rink', E2, { title: '親近', cg: 'xmas_cg_kaho_02' }),
        e3: ev('rink', E3, { title: '心結', cg: 'xmas_cg_kaho_03', special: { slots: [3] }, lure: '夏帆傳來訊息：「打烊後我還會留在冰場，你要來嗎？」' }),
        e4: ev('rink', E4, { title: '聖誕夜', cg: 'xmas_cg_kaho_04' })
      }
    },
    rei: {
      name: '冰室玲', short: '玲', age: 24, role: '迷廊劇本殺主持人',
      schedule: {
        wd: [null, 'shiori', 'meirou', { p: 'meirou', after: 'e2', spot: 'room' }],   // 平日下午在栞寫劇本
        we: [null, 'meirou', 'meirou', { p: 'meirou', after: 'e2', spot: 'room' }],
        closedWd: [1]
      },
      events: {
        e1: ev('meirou', E1, { title: '初遇', cg: 'xmas_cg_rei_01' }),
        e2: ev('meirou', E2, { title: '親近', cg: 'xmas_cg_rei_02' }),
        e3: ev('meirou', E3, { title: '心結', cg: 'xmas_cg_rei_03', slots: [3], lure: '玲傳來訊息：「今晚別來吵我。……算了，來的話帶咖啡。」' }),
        e4: ev('meirou', E4, { title: '聖誕夜', cg: 'xmas_cg_rei_04' })
      }
    },
    chiaki: {
      name: '早瀨千秋', short: '千秋', age: 27, role: '廣告公司企劃、住你隔壁',
      schedule: {
        wd: ['corridor', null, null, 'corridor'],   // 平日上午：出門上班時在走廊遇到
        we: [null, 'station', null, { p: 'corridor', spot: 'balcony' }]
      },
      events: {
        e1: ev('corridor', E1, { title: '初遇', cg: 'xmas_cg_chiaki_01', slots: [3] }),     // 深夜回家
        e2: ev('corridor', E2, { title: '親近', cg: 'xmas_cg_chiaki_02', slots: [3] }),     // 陽台
        // 條件達成後，日期窗內的平日深夜她不回公寓，在車站前的公司加班
        e3: ev('station', E3, { title: '心結', cg: 'xmas_cg_chiaki_03', special: { slots: [3], dayType: 'wd' }, talkBg: 'cg', lure: '隔壁的燈沒亮。千秋今晚好像還沒回來，她公司就在車站前。' }),
        e4: ev('station', E4, { title: '聖誕夜', cg: 'xmas_cg_chiaki_04' })
      }
    }
  };

  // 立繪對齊：[頭頂位置, 頭寬, 頭部中心 x]，都是相對圖片寬高的比例（由圖檔量出）
  var SPR = {"akari_daily": [0.0039, 0.1943, 0.4748], "akari_date": [0.0039, 0.2002, 0.4758], "chiaki_daily": [0.0052, 0.2275, 0.4848], "chiaki_date": [0.0039, 0.2275, 0.4828], "chiaki_home": [0.0052, 0.2363, 0.4891], "kaho_daily": [0.0208, 0.251, 0.4485], "kaho_date": [0.0065, 0.251, 0.438], "kaoru_daily": [0.0234, 0.2383, 0.492], "kaoru_date": [0.0052, 0.2139, 0.4903], "rei_daily": [0.0065, 0.249, 0.4876], "rei_date": [0.0065, 0.248, 0.4879], "yukino_daily": [0.0065, 0.2461, 0.4849], "yukino_date": [0.0078, 0.2422, 0.4886]};

  var ORDER = ['kaoru', 'akari', 'yukino', 'kaho', 'rei', 'chiaki'];
  var FACES = ['normal', 'smile', 'shy', 'pout', 'surprise', 'sig'];

  return { CFG: CFG, STAGES: STAGES, PLACES: PLACES, DATE_PLACES: DATE_PLACES, GIFTS: GIFTS, HEROINES: HEROINES, ORDER: ORDER, FACES: FACES, SPR: SPR };
});
