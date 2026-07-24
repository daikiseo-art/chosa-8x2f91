// ==========================================================================
// データモデル・定数定義
// 「訪店レポート」PDFの評価項目・配点ルールをそのままアプリの評価基準として実装
// ==========================================================================

const STORAGE_KEY = 'storeSurveyApp_v1';

// ---- ローカルストレージ入出力 ----
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { stores: [], visits: [] };
    const parsed = JSON.parse(raw);
    return {
      stores: parsed.stores || [],
      visits: parsed.visits || [],
    };
  } catch (e) {
    console.error('データ読み込みに失敗しました', e);
    return { stores: [], visits: [] };
  }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- ①お店全体の印象 (10項目・各最大10点/満点100) ----
const IMPRESSION_ITEMS = [
  { key: 'hospitality', label: 'おもてなしの気持ち' },
  { key: 'smile', label: '笑顔・好感度' },
  { key: 'atmosphere', label: '活気・雰囲気' },
  { key: 'fun', label: '楽しさの演出' },
  { key: 'trust', label: '信頼・安心感' },
  { key: 'attentiveness', label: '気づき・気配り' },
  { key: 'promptness', label: '速やかな対応' },
  { key: 'speed', label: '提供スピード' },
  { key: 'taste', label: '美味しさ・品質' },
  { key: 'cleanliness', label: '清潔さ・居心地の良さ' },
];
const IMPRESSION_SCALE = [
  { v: 10, l: '感動' },
  { v: 8, l: '満足' },
  { v: 4, l: 'やや不満' },
  { v: 0, l: '不満' },
];
const IMPRESSION_MAX = IMPRESSION_ITEMS.length * 10; // 100

// ---- ②基本項目 (10項目・重み付き / 満点14) ----
const BASIC_ITEMS = [
  { key: 'shopfront', label: '店頭、看板、入口', weight: 1 },
  { key: 'floorclean', label: '店内、床、視界に入る箇所の汚れ', weight: 1 },
  { key: 'tableclean', label: '客席、テーブルセット、メニューのきれいさ', weight: 2 },
  { key: 'toilet', label: 'トイレ', weight: 3 },
  { key: 'grooming', label: '身だしなみ', weight: 1 },
  { key: 'speech', label: '言葉遣い、話し方', weight: 1 },
  { key: 'teamwork', label: 'チームワーク、きびきびした動き', weight: 1 },
  { key: 'consideration', label: 'お客様を配慮した振る舞い', weight: 2 },
  { key: 'hygiene', label: '衛生、日付管理', weight: 1 },
  { key: 'stock', label: '販売、品切れ', weight: 1 },
];
const BASIC_MAX = BASIC_ITEMS.reduce((s, i) => s + i.weight, 0); // 14

// ---- ④サービス (4セクション・計17項目・各最大4点/満点68) ----
const SERVICE_SECTIONS = [
  {
    key: 'reservation',
    label: '予約〜出迎え〜案内',
    items: [
      { key: 'r1', label: '予約の際は感じの良い対応があったか' },
      { key: 'r2', label: '入店時の対応にて歓迎する気持ちを感じたか' },
      { key: 'r3', label: '案内は分かりやすく安心感があったか' },
      { key: 'r4', label: '荷物や上着の置き場所についての案内があったか' },
      { key: 'r5', label: '着席後すぐにおしぼりの提供やメニューの案内があったか' },
    ],
  },
  {
    key: 'order',
    label: '注文〜商品提供',
    items: [
      { key: 'o1', label: '顔や手を上げると気づき注文を取りにきてもらえたか' },
      { key: 'o2', label: '注文時の対応に安心感があったか' },
      { key: 'o3', label: '商品提供の仕方は丁寧で感じがよかったか' },
      { key: 'o4', label: '商品を通じたスタッフとの会話は楽しく感じたか' },
    ],
  },
  {
    key: 'middle',
    label: '中間サービス',
    items: [
      { key: 'm1', label: '状況に応じて取り皿やおしぼりの提供があったか' },
      { key: 'm2', label: 'スタッフが見える所にいて声を掛けやすいと感じたか' },
      { key: 'm3', label: 'お願いしたことに速やかに対応してもらえたか' },
      { key: 'm4', label: '空いた皿やごみは下げてもらえ、気持ちよく食事ができたか' },
    ],
  },
  {
    key: 'closing',
    label: '会計〜見送り',
    items: [
      { key: 'c1', label: '会計はスムーズかつ正確で信頼できる対応だったか' },
      { key: 'c2', label: '席を立った際に気づき気持ちの伝わる挨拶があったか' },
      { key: 'c3', label: '退店時の対応にて感謝の気持ちを感じたか' },
      { key: 'c4', label: '再来店を促すような言葉や対応があり、また来たいと感じたか' },
    ],
  },
];
const SERVICE_SCALE = [
  { v: 4, l: '大変満足' },
  { v: 3, l: '満足' },
  { v: 1, l: 'やや不満' },
  { v: 0, l: '不満' },
];
const SERVICE_ITEM_COUNT = SERVICE_SECTIONS.reduce((s, sec) => s + sec.items.length, 0); // 17
const SERVICE_MAX = SERVICE_ITEM_COUNT * 4; // 68

// ---- ③提供時間 (最初の注文5点の固定枠・満点8 / 追加注文は参考記録のみ) ----
const PROVIDING_TIME_FIXED = [
  { key: 'drink1', label: 'ドリンク1', type: 'drink', weight: 3, thresholdSec: 180 },
  { key: 'drink2', label: 'ドリンク2', type: 'drink', weight: 2, thresholdSec: 180 },
  { key: 'food1', label: 'フード1', type: 'food', weight: 1, thresholdSec: 300 },
  { key: 'food2', label: 'フード2', type: 'food', weight: 1, thresholdSec: 300 },
  { key: 'food3', label: 'フード3', type: 'food', weight: 1, thresholdSec: 300 },
];
const PROVIDING_TIME_MAX = PROVIDING_TIME_FIXED.reduce((s, i) => s + i.weight, 0); // 8

// ---- 総合グレード判定 (200点満点換算) ----
const GRADE_THRESHOLDS = [
  { grade: 'SS', min: 180, label: '友達に薦めたい', color: '#7c3aed' },
  { grade: 'S', min: 160, label: '必ずまた来たい', color: '#2563eb' },
  { grade: 'A', min: 140, label: 'また来るかも', color: '#16a34a' },
  { grade: 'B', min: 110, label: '他に行くかも', color: '#d97706' },
  { grade: 'C', min: 0, label: '他を探す', color: '#dc2626' },
];

function gradeOf(scaled200) {
  for (const t of GRADE_THRESHOLDS) {
    if (scaled200 >= t.min) return t;
  }
  return GRADE_THRESHOLDS[GRADE_THRESHOLDS.length - 1];
}

// ---- 訪店データから各種スコアを算出 ----
function computeVisitScores(visit) {
  // お店全体の印象
  let impressionTotal = 0;
  IMPRESSION_ITEMS.forEach((item) => {
    impressionTotal += (visit.impression && visit.impression[item.key] && visit.impression[item.key].value) || 0;
  });

  // 基本項目
  let basicTotal = 0;
  BASIC_ITEMS.forEach((item) => {
    const rec = (visit.basic && visit.basic[item.key]) || {};
    if (rec.ok) {
      basicTotal += item.weight;
    } else if (typeof rec.earned === 'number') {
      basicTotal += rec.earned;
    }
  });

  // 商品品質 (動的リスト。全項目が均等に1点満点で評価対象)
  const qualityItems = visit.quality || [];
  const qualityMax = qualityItems.length;
  const qualityTotal = qualityItems.filter((q) => q.satisfied).length;

  // 提供時間 (固定5項目のみ採点。早い/遅いは調査員が判定・記録。追加注文は参考記録のみ)
  let providingTimeTotal = 0;
  PROVIDING_TIME_FIXED.forEach((item) => {
    const rec = (visit.providingTime && visit.providingTime.fixed && visit.providingTime.fixed[item.key]) || {};
    if (rec.early) providingTimeTotal += item.weight;
  });

  // サービス
  let serviceTotal = 0;
  SERVICE_SECTIONS.forEach((sec) => {
    sec.items.forEach((item) => {
      const rec = (visit.service && visit.service[item.key]) || {};
      serviceTotal += rec.value || 0;
    });
  });

  const operationTotal = basicTotal + qualityTotal + providingTimeTotal + serviceTotal;
  const operationMax = BASIC_MAX + qualityMax + PROVIDING_TIME_MAX + SERVICE_MAX;
  const grandTotal = impressionTotal + operationTotal;
  const grandMax = IMPRESSION_MAX + operationMax;

  // 商品品質の項目数は訪店ごとに変動するため、200点満点相当に補正してグレード判定に用いる
  const scaled200 = grandMax > 0 ? (grandTotal / grandMax) * 200 : 0;
  const grade = gradeOf(scaled200);

  return {
    impressionTotal,
    impressionMax: IMPRESSION_MAX,
    basicTotal,
    basicMax: BASIC_MAX,
    qualityTotal,
    qualityMax,
    providingTimeTotal,
    providingTimeMax: PROVIDING_TIME_MAX,
    serviceTotal,
    serviceMax: SERVICE_MAX,
    operationTotal,
    operationMax,
    grandTotal,
    grandMax,
    scaled200,
    grade,
  };
}

function formatSeconds(sec) {
  if (typeof sec !== 'number' || isNaN(sec)) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}分${s}秒`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
