// ==========================================================================
// アプリ本体: ルーティング・画面描画・状態管理
// ==========================================================================

let DB = loadData();
function persist() {
  try {
    saveData(DB);
    return true;
  } catch (e) {
    console.error('保存に失敗しました', e);
    showToast('保存容量の上限に達した可能性があります。写真の枚数を減らして再度お試しください。');
    return false;
  }
}

// -------------------- 写真撮影ユーティリティ --------------------
const PHOTO_MAX_DIMENSION = 900;
const PHOTO_JPEG_QUALITY = 0.7;

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        if (width > PHOTO_MAX_DIMENSION || height > PHOTO_MAX_DIMENSION) {
          if (width > height) {
            height = Math.round(height * (PHOTO_MAX_DIMENSION / width));
            width = PHOTO_MAX_DIMENSION;
          } else {
            width = Math.round(width * (PHOTO_MAX_DIMENSION / height));
            height = PHOTO_MAX_DIMENSION;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', PHOTO_JPEG_QUALITY));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function photoWidgetHtml(photoDataUrl, inputId) {
  return `
    <div class="photo-widget" data-photo-widget="${inputId}">
      <label class="photo-camera-btn">
        📷 ${photoDataUrl ? '撮り直す' : '写真を撮る'}
        <input type="file" accept="image/*" capture="environment" style="display:none" data-photo-input="${inputId}">
      </label>
      <div class="photo-thumb-slot">${photoDataUrl ? photoThumbHtml(photoDataUrl, inputId) : ''}</div>
    </div>
  `;
}
function photoThumbHtml(photoDataUrl, inputId) {
  return `
    <div class="photo-thumb-wrap">
      <img class="photo-thumb" src="${photoDataUrl}" data-photo-view="${inputId}">
      <button type="button" class="photo-thumb-remove" data-photo-remove="${inputId}">✕</button>
    </div>
  `;
}
function openPhotoLightbox(src) {
  const box = el(`<div class="photo-lightbox"><img src="${src}"></div>`);
  box.addEventListener('click', () => box.remove());
  document.body.appendChild(box);
}
document.addEventListener('click', (e) => {
  const viewTarget = e.target.closest('[data-photo-view], .photo-result-thumb');
  if (viewTarget) openPhotoLightbox(viewTarget.src);
});

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function h(strings, ...values) {
  return strings.reduce((acc, s, i) => acc + s + (values[i] !== undefined ? values[i] : ''), '');
}
function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showToast(msg) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const t = el(`<div class="toast">${esc(msg)}</div>`);
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// -------------------- ルーティング --------------------
window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', () => { seedIfEmpty(); render(); });

function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  return hash.split('/').filter(Boolean);
}

function updateNavActive(route) {
  document.querySelectorAll('#topbar nav a').forEach((a) => {
    const target = a.getAttribute('data-route');
    a.classList.toggle('active', target === (route[0] || 'list'));
  });
}

function render() {
  const route = currentRoute();
  updateNavActive(route);
  const app = document.getElementById('app');
  app.innerHTML = '';
  let node;
  if (route.length === 0 || route[0] === 'list') node = renderListView();
  else if (route[0] === 'new') node = renderEntryForm(null);
  else if (route[0] === 'edit' && route[1]) node = renderEntryForm(route[1]);
  else if (route[0] === 'visit' && route[1]) node = renderResultView(route[1]);
  else if (route[0] === 'stores') node = renderStoresView();
  else if (route[0] === 'store' && route[1]) node = renderStoreDetailView(route[1]);
  else if (route[0] === 'ranking') node = renderRankingView();
  else node = renderListView();
  app.appendChild(node);
  window.scrollTo(0, 0);
}

// -------------------- 共通ヘルパー --------------------
function getStore(id) { return DB.stores.find((s) => s.id === id); }
function storeName(id) {
  const s = getStore(id);
  return s ? s.name : '(店舗未設定)';
}
function storeVisits(storeId) {
  return DB.visits.filter((v) => v.storeId === storeId).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}
function gradePillHtml(grade) {
  return `<span class="grade-pill" style="background:${grade.color}">${grade.grade}</span>`;
}
function barRow(label, value, max, color) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return `
    <div class="score-row"><span>${esc(label)}</span><span class="val">${round1(value)} / ${round1(max)}</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;${color ? `background:${color}` : ''}"></div></div>
  `;
}
function round1(n) {
  return Math.round(n * 10) / 10;
}

function sparklineSVG(values, opts) {
  const o = Object.assign({ width: 110, height: 30, color: '#2563eb', max: 200 }, opts || {});
  if (!values.length) return `<svg width="${o.width}" height="${o.height}"></svg>`;
  const max = o.max;
  const min = 0;
  const stepX = values.length > 1 ? o.width / (values.length - 1) : 0;
  const pts = values.map((v, i) => {
    const x = values.length > 1 ? i * stepX : o.width / 2;
    const y = o.height - ((v - min) / (max - min || 1)) * o.height;
    return `${x.toFixed(1)},${Math.max(2, Math.min(o.height - 2, y)).toFixed(1)}`;
  });
  const circles = pts.map((p) => {
    const [x, y] = p.split(',');
    return `<circle cx="${x}" cy="${y}" r="2.2" fill="${o.color}"/>`;
  }).join('');
  return `<svg class="trend-spark" width="${o.width}" height="${o.height}" viewBox="0 0 ${o.width} ${o.height}">
    <polyline points="${pts.join(' ')}" fill="none" stroke="${o.color}" stroke-width="2"/>
    ${circles}
  </svg>`;
}

function barChartSVG(items, opts) {
  // items: [{label, value, color}]
  const o = Object.assign({ width: 640, height: 180, max: 200 }, opts || {});
  const n = items.length || 1;
  const gap = 14;
  const barW = Math.max(18, (o.width - gap * (n + 1)) / n);
  const bars = items.map((it, i) => {
    const x = gap + i * (barW + gap);
    const barH = (it.value / o.max) * (o.height - 30);
    const y = o.height - 20 - barH;
    return `
      <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(1, barH)}" fill="${it.color}" rx="3"></rect>
      <text x="${x + barW / 2}" y="${y - 6}" font-size="11" text-anchor="middle" fill="#1f2430" font-weight="700">${round1(it.value)}</text>
      <text x="${x + barW / 2}" y="${o.height - 5}" font-size="10.5" text-anchor="middle" fill="#6b7280">${esc(it.label)}</text>
    `;
  }).join('');
  return `<svg width="100%" viewBox="0 0 ${o.width} ${o.height}" style="max-width:${o.width}px">${bars}</svg>`;
}

// -------------------- サンプルデータ --------------------
function seedIfEmpty() {
  if (DB.stores.length > 0 || DB.visits.length > 0) return;
  const storeId = uid();
  DB.stores.push({ id: storeId, name: '焼肉SOYA', address: '', memo: 'ミステリーショッパー調査対象店舗', createdAt: Date.now() });

  const visit = makeBlankVisit();
  visit.storeId = storeId;
  visit.date = '2024-05-31';
  visit.timeStart = '18:30';
  visit.timeEnd = '21:30';
  visit.occupancyEntry = '30';
  visit.congestion = '満席になっていました。';
  visit.employeeCount = '6';
  visit.smileCount = '6';

  const impressionData = {
    hospitality: [10, '外国人のお客様に外国語のメニューやお肉の焼き方の冊子を提供したり、英語で話す様子などがうかがえ、どんなお客様にも「もてなす」気持ちが伝わるサービスだと思いました。'],
    smile: [8, 'にこやかにお客様に接客されている方が多く、特に外国人の方に優しく伝える様子に好感を持ちました。'],
    atmosphere: [10, '入店退店ともに、スタッフ皆さんからの元気な挨拶がありました。お客様も楽しそうに食事されていて、とても雰囲気が良かったように思いました。'],
    fun: [10, 'お肉の焼き加減の説明がありました。soyaコウネは実際に焼いてくださり、ベストな状態で頂けました。お肉がより美味しく感じられ、楽しく食事ができたことに感動しました。'],
    trust: [4, '案内や会計など対応の端々で安心感に欠ける場面がありました。また、テーブルを片付けながらおしゃべりされていて、プライベートな内容が聞こえた点は残念でした。'],
    attentiveness: [8, '混雑時にもお客様を見て必要に応じて対応されていました。牛脂がなくなっていることに気づいてくださったのか、網の交換とともに新しいものを持ってきてもらえました。'],
    promptness: [10, '最初のドリンクと料理を聞いてくださったことでスムーズに食事が始められましたし、お願いしたことにもすぐに対応がありました。'],
    speed: [10, '直接の注文でもモバイルオーダーでもスムーズに提供がありました。土鍋ご飯は30分かかることの断りがあり、最後の追加注文でしたから、教えて頂けて有難かったです。'],
    taste: [8, 'ドリンクのグラスの気泡が気になり残念でしたが、料理はどれもきれいに盛り付けされていて大変美味しくバリューを感じました。'],
    cleanliness: [8, 'トイレや客席下の床が清潔に保たれているとよかったように思いました。テーブル上など食事中は気になる汚れはなかったので、全体を通しては満足でした。'],
  };
  IMPRESSION_ITEMS.forEach((it) => {
    const [value, comment] = impressionData[it.key];
    visit.impression[it.key] = { value, comment };
  });

  const basicData = {
    shopfront: [true, null, ''],
    floorclean: [true, null, ''],
    tableclean: [false, 1, '大テーブルの足元の床が油でべたべたしていて、掃除が行き届いていないように思いました。'],
    toilet: [false, 1, '便座の上に水が飛び散っている状態でした。また、タンクの水が流れる部分が黒く汚れていて、清潔感のあるトイレという印象ではありませんでした。（換気口はきれいになっていました。）'],
    grooming: [true, null, ''],
    speech: [true, null, ''],
    teamwork: [true, null, ''],
    consideration: [false, 1, '隣のテーブルを片付けながら、スタッフ同士でおしゃべりされていて、会話の内容がこちらにも聞こえてきました。対面での接客がとてもよかっただけに、気持ちよく食事できる空間へも配慮があると、なお印象がよかったように思いました。'],
    hygiene: [true, null, ''],
    stock: [true, null, ''],
  };
  BASIC_ITEMS.forEach((it) => {
    const [ok, earned, comment] = basicData[it.key];
    visit.basic[it.key] = { ok, earned, comment };
  });

  visit.quality = [
    { id: uid(), name: '生ビール（中）', category: 'drink', satisfied: false },
    { id: uid(), name: '生ビール（中）', category: 'drink', satisfied: false },
    { id: uid(), name: '近江牛4種盛り合わせ（塩）', category: 'food', satisfied: true },
    { id: uid(), name: '甘夏と生ハムのサラダ', category: 'food', satisfied: true },
    { id: uid(), name: 'soyaロース', category: 'food', satisfied: true },
    { id: uid(), name: '生ビール（大）', category: 'drink', satisfied: false },
    { id: uid(), name: '黒ハイボール', category: 'drink', satisfied: false },
    { id: uid(), name: 'soyaコウネ', category: 'food', satisfied: true },
    { id: uid(), name: '土鍋もやしご飯', category: 'food', satisfied: true },
    { id: uid(), name: 'ジムビームハイボール', category: 'drink', satisfied: false },
  ];
  visit.qualityComment = '注文したビールやハイボールのグラスはどれも気泡が目立ちました。グラスがきれいに洗浄されていないように感じ、ドリンク自体はどれも美味しかっただけに、やや残念な気持ちが残りました。';

  visit.providingTime.fixed = {
    drink1: { min: 1, sec: 25, early: true },
    drink2: { min: 1, sec: 25, early: true },
    food1: { min: 6, sec: 30, early: true },
    food2: { min: 6, sec: 40, early: true },
    food3: { min: 7, sec: 11, early: true },
  };
  visit.providingTime.additional = [
    { id: uid(), name: '追加ドリンク1（生ビール大）', min: 1, sec: 55 },
    { id: uid(), name: '追加ドリンク2（黒ハイボール）', min: 1, sec: 55 },
    { id: uid(), name: '追加フード1（soyaコウネ）', min: 12, sec: 10 },
    { id: uid(), name: '追加フード2（土鍋もやしご飯）', min: 32, sec: 5 },
    { id: uid(), name: '追加ドリンク3（ジムビームハイボール）', min: 1, sec: 39 },
  ];
  visit.providingTime.comment = '入店時は落ち着いていました。ドリンクが注文後に待つことなく提供されたので、すぐに飲み始められました。混雑した状況になっても、どれもスムーズに運ばれてきたので、ストレスなく過ごせました。';

  const serviceData = {
    r1: 1, r2: 4, r3: 1, r4: 3, r5: 3,
    o1: 4, o2: 3, o3: 1, o4: 4,
    m1: 3, m2: 4, m3: 4, m4: 1,
    c1: 1, c2: 4, c3: 4, c4: 4,
  };
  Object.keys(serviceData).forEach((k) => { visit.service[k] = { value: serviceData[k] }; });
  visit.serviceComments = {
    reservation: '①丁寧に予約を取ってくださいましたが、電話口での元気がなくて暗い声に、少し不安を感じました。②スタッフ皆さんで「いらっしゃいませ!」と元気よく挨拶されて、予約時の印象が吹き飛びました。③予約をしたにも関わらず、大きいテーブルの端からつめるような形で案内されました。隣とこちらの2組以外はすべて空いていたので、席の案内に対して満足感はなく、最初は居心地が悪かったです。',
    order: '①最初のドリンクも料理も、注文するまでしっかりと見ていてくださっていたのか、すぐに注文できて大変スムーズでした。③メニューの上に料理を置かれました。せっかくのおすすめメニューなので、横に避けてほしいなと思いました。④コウネの提供時に焼き方を伝えてくれたのですが、その際に「焼いてみましょうか」と申し出てくださいました。そして焼きながら「これはブリスケっていう希少な部位で・・」と会話してくださり、頂くお肉に対してより期待感が増しました。また、実際にとても美味しく感じました。',
    middle: '②③店内はお客様がたくさん来店されていましたが、お願いしたいときにはすぐに気づいて駆けつけてくださいましたし、お願いしたことにもすぐに対応があり、不便に感じることはありませんでした。④土鍋ご飯の提供時には、食べ終わったお皿でテーブルがいっぱいの状態でした。その後に下げにきてくださったのですが、提供前に一度きれいにしてもらえるとよかったように思いました。',
    closing: '①会計後にクレジットカードの控えのみを渡され、レシートの提供がありませんでした。お願いすればすぐに頂けましたが、特にお詫びはなく、対応に不安が残りました。②③④滞在中、どのお客様にも、出口まで見送りながら足元の段差に注意されている様子がうかがえました。こちらが帰る際も、スタッフ皆さんから挨拶があり、最後まで気持ちのよいお店だなと思える対応でした。',
  };
  visit.overallNote = '2024年第4回訪店（サンプルデータ・PDFレポートより取込）';

  DB.visits.push(visit);
  persist();
}

// -------------------- ブランク訪店データ生成 --------------------
function makeBlankVisit() {
  return {
    id: uid(),
    storeId: '',
    date: new Date().toISOString().slice(0, 10),
    timeStart: '',
    timeEnd: '',
    occupancyEntry: '',
    congestion: '',
    employeeCount: '',
    smileCount: '',
    impression: Object.fromEntries(IMPRESSION_ITEMS.map((i) => [i.key, { value: null, comment: '' }])),
    basic: Object.fromEntries(BASIC_ITEMS.map((i) => [i.key, { ok: true, earned: null, comment: '', photo: null }])),
    quality: [],
    qualityComment: '',
    providingTime: {
      fixed: Object.fromEntries(PROVIDING_TIME_FIXED.map((i) => [i.key, { min: '', sec: '', early: true }])),
      additional: [],
      comment: '',
    },
    service: Object.fromEntries(SERVICE_SECTIONS.flatMap((sec) => sec.items).map((i) => [i.key, { value: null }])),
    serviceComments: Object.fromEntries(SERVICE_SECTIONS.map((sec) => [sec.key, ''])),
    overallNote: '',
    createdAt: Date.now(),
  };
}

// ==========================================================================
// 一覧画面 (調査結果一覧)
// ==========================================================================
function renderListView() {
  const wrap = el(`<div></div>`);
  const visits = [...DB.visits].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>調査結果一覧</h1>
        <p class="desc">全${visits.length}件の訪店調査データ</p>
      </div>
      <a class="btn btn-primary" href="#/new">＋ 新規調査を入力</a>
    </div>
  `));

  if (visits.length === 0) {
    wrap.appendChild(el(`
      <div class="card">
        <div class="empty-state">
          <div class="big">📋</div>
          <p>まだ調査データがありません。「新規調査を入力」から最初のレポートを作成しましょう。</p>
        </div>
      </div>
    `));
    return wrap;
  }

  const rows = visits.map((v) => {
    const s = computeVisitScores(v);
    return `
      <tr>
        <td>${esc(formatDate(v.date))}</td>
        <td><a href="#/store/${v.storeId}">${esc(storeName(v.storeId))}</a></td>
        <td class="num">${round1(s.grandTotal)} / ${round1(s.grandMax)}</td>
        <td>${gradePillHtml(s.grade)} <span style="color:var(--text-muted);font-size:12px">${esc(s.grade.label)}</span></td>
        <td class="num">${round1(s.scaled200)}</td>
        <td style="white-space:nowrap">
          <a class="btn btn-sm" href="#/visit/${v.id}">結果を見る</a>
          <a class="btn btn-sm" href="#/edit/${v.id}">編集</a>
          <button class="btn btn-sm btn-danger" data-del-visit="${v.id}">削除</button>
        </td>
      </tr>
    `;
  }).join('');

  wrap.appendChild(el(`
    <div class="card">
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>訪店日</th><th>店舗</th><th>総合得点</th><th>評価</th><th>200点換算</th><th>操作</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `));

  wrap.querySelectorAll('[data-del-visit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-del-visit');
      if (confirm('この調査データを削除します。よろしいですか？')) {
        DB.visits = DB.visits.filter((v) => v.id !== id);
        persist();
        render();
        showToast('削除しました');
      }
    });
  });

  return wrap;
}

// ==========================================================================
// 店舗管理画面
// ==========================================================================
let storeEditId = null;

function renderStoresView() {
  const wrap = el(`<div></div>`);
  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>店舗管理</h1>
        <p class="desc">調査対象の店舗を登録・編集します（多店舗管理）</p>
      </div>
    </div>
  `));

  const editing = storeEditId ? getStore(storeEditId) : null;
  const formCard = el(`
    <div class="card">
      <h2>${editing ? '店舗情報を編集' : '＋ 店舗を追加'}</h2>
      <div class="grid grid-3">
        <div class="field"><label>店舗名 *</label><input type="text" id="storeNameInput" value="${editing ? esc(editing.name) : ''}" placeholder="例）焼肉SOYA 心斎橋店"></div>
        <div class="field"><label>住所・エリア</label><input type="text" id="storeAddrInput" value="${editing ? esc(editing.address || '') : ''}" placeholder="例）大阪府大阪市..."></div>
        <div class="field"><label>メモ</label><input type="text" id="storeMemoInput" value="${editing ? esc(editing.memo || '') : ''}" placeholder="任意メモ"></div>
      </div>
      <div class="confirm-inline">
        <button class="btn btn-primary" id="storeSaveBtn">${editing ? '更新する' : '追加する'}</button>
        ${editing ? '<button class="btn" id="storeCancelEditBtn">キャンセル</button>' : ''}
      </div>
    </div>
  `);
  wrap.appendChild(formCard);

  formCard.querySelector('#storeSaveBtn').addEventListener('click', () => {
    const name = formCard.querySelector('#storeNameInput').value.trim();
    const address = formCard.querySelector('#storeAddrInput').value.trim();
    const memo = formCard.querySelector('#storeMemoInput').value.trim();
    if (!name) { showToast('店舗名を入力してください'); return; }
    if (editing) {
      editing.name = name; editing.address = address; editing.memo = memo;
      showToast('店舗情報を更新しました');
    } else {
      DB.stores.push({ id: uid(), name, address, memo, createdAt: Date.now() });
      showToast('店舗を追加しました');
    }
    storeEditId = null;
    persist();
    render();
  });
  const cancelBtn = formCard.querySelector('#storeCancelEditBtn');
  if (cancelBtn) cancelBtn.addEventListener('click', () => { storeEditId = null; render(); });

  const rows = DB.stores.map((s) => {
    const visits = storeVisits(s.id);
    const avg = visits.length ? visits.reduce((sum, v) => sum + computeVisitScores(v).scaled200, 0) / visits.length : null;
    return `
      <tr>
        <td><a href="#/store/${s.id}">${esc(s.name)}</a></td>
        <td>${esc(s.address || '-')}</td>
        <td class="num">${visits.length}</td>
        <td class="num">${avg !== null ? round1(avg) : '-'}</td>
        <td style="white-space:nowrap">
          <button class="btn btn-sm" data-edit-store="${s.id}">編集</button>
          <button class="btn btn-sm btn-danger" data-del-store="${s.id}">削除</button>
        </td>
      </tr>
    `;
  }).join('');

  wrap.appendChild(el(`
    <div class="card">
      <h2>登録済み店舗 <span class="badge">${DB.stores.length}店舗</span></h2>
      ${DB.stores.length === 0 ? `<div class="empty-state"><div class="big">🏬</div><p>店舗が登録されていません。上のフォームから追加してください。</p></div>` : `
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>店舗名</th><th>住所・エリア</th><th>調査回数</th><th>平均得点(200点換算)</th><th>操作</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`}
    </div>
  `));

  wrap.querySelectorAll('[data-edit-store]').forEach((btn) => {
    btn.addEventListener('click', () => { storeEditId = btn.getAttribute('data-edit-store'); render(); });
  });
  wrap.querySelectorAll('[data-del-store]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-del-store');
      const count = storeVisits(id).length;
      const msg = count > 0
        ? `この店舗には${count}件の調査データが紐づいています。店舗を削除すると一覧上は「店舗未設定」と表示されます。削除しますか？`
        : 'この店舗を削除します。よろしいですか？';
      if (confirm(msg)) {
        DB.stores = DB.stores.filter((s) => s.id !== id);
        persist();
        render();
        showToast('店舗を削除しました');
      }
    });
  });

  return wrap;
}

// ==========================================================================
// 店舗ランキング画面
// ==========================================================================
let rankingSortMode = 'avg'; // 'avg' | 'latest'

function renderRankingView() {
  const wrap = el(`<div></div>`);
  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>店舗ランキング</h1>
        <p class="desc">調査スコア（200点換算）に基づく店舗のランキングです</p>
      </div>
    </div>
  `));

  const data = DB.stores.map((s) => {
    const visits = storeVisits(s.id);
    const scored = visits.map((v) => computeVisitScores(v));
    const avg = scored.length ? scored.reduce((sum, sc) => sum + sc.scaled200, 0) / scored.length : null;
    const latest = scored.length ? scored[scored.length - 1] : null;
    const history = scored.map((sc) => sc.scaled200);
    let trend = null;
    if (scored.length >= 2) {
      trend = scored[scored.length - 1].scaled200 - scored[scored.length - 2].scaled200;
    }
    return { store: s, visits, avg, latest, history, trend };
  }).filter((d) => d.visits.length > 0);

  if (data.length === 0) {
    wrap.appendChild(el(`
      <div class="card"><div class="empty-state"><div class="big">🏆</div><p>調査データのある店舗がまだありません。調査を入力するとランキングが表示されます。</p></div></div>
    `));
    return wrap;
  }

  data.sort((a, b) => {
    if (rankingSortMode === 'avg') return b.avg - a.avg;
    return b.latest.scaled200 - a.latest.scaled200;
  });

  const tabStrip = el(`
    <div class="tab-strip">
      <button data-sort="avg" class="${rankingSortMode === 'avg' ? 'active' : ''}">平均得点順</button>
      <button data-sort="latest" class="${rankingSortMode === 'latest' ? 'active' : ''}">直近得点順</button>
    </div>
  `);
  tabStrip.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => { rankingSortMode = b.getAttribute('data-sort'); render(); });
  });
  wrap.appendChild(tabStrip);

  const medals = ['🥇', '🥈', '🥉'];
  const rows = data.map((d, i) => {
    const rankLabel = i < 3 ? `<span class="rank-medal">${medals[i]}</span>` : `#${i + 1}`;
    const trendHtml = d.trend === null
      ? '<span style="color:var(--text-muted)">-</span>'
      : d.trend > 0
        ? `<span style="color:#16a34a">▲ ${round1(d.trend)}</span>`
        : d.trend < 0
          ? `<span style="color:#dc2626">▼ ${round1(Math.abs(d.trend))}</span>`
          : '<span style="color:var(--text-muted)">→ 0</span>';
    return `
      <tr>
        <td style="width:52px">${rankLabel}</td>
        <td><a href="#/store/${d.store.id}"><strong>${esc(d.store.name)}</strong></a></td>
        <td class="num">${d.visits.length}</td>
        <td class="num">${round1(d.avg)}</td>
        <td>${gradePillHtml(gradeOf(d.avg))}</td>
        <td>${gradePillHtml(d.latest.grade)} <span style="font-size:11px;color:var(--text-muted)">${esc(formatDate(d.visits[d.visits.length - 1].date))}</span></td>
        <td>${trendHtml}</td>
        <td>${sparklineSVG(d.history, { color: gradeOf(d.avg).color })}</td>
      </tr>
    `;
  }).join('');

  wrap.appendChild(el(`
    <div class="card">
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>順位</th><th>店舗名</th><th>調査回数</th><th>平均得点</th><th>平均評価</th><th>直近評価</th><th>前回比</th><th>推移</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `));

  return wrap;
}

// ==========================================================================
// 店舗詳細画面 (訪店履歴・推移)
// ==========================================================================
function renderStoreDetailView(storeId) {
  const wrap = el(`<div></div>`);
  const store = getStore(storeId);
  const visits = storeVisits(storeId);
  const scored = visits.map((v) => ({ v, s: computeVisitScores(v) }));

  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>${store ? esc(store.name) : '(店舗未設定)'}</h1>
        <p class="desc">${store && store.address ? esc(store.address) : ''}${store && store.memo ? ' ・ ' + esc(store.memo) : ''}</p>
      </div>
      <a class="btn" href="#/stores">← 店舗管理へ戻る</a>
    </div>
  `));

  if (visits.length === 0) {
    wrap.appendChild(el(`<div class="card"><div class="empty-state"><div class="big">🗒️</div><p>この店舗の調査データはまだありません。</p><br><a class="btn btn-primary" href="#/new">＋ 調査を入力する</a></div></div>`));
    return wrap;
  }

  const avg = scored.reduce((sum, x) => sum + x.s.scaled200, 0) / scored.length;

  const chartItems = scored.map((x) => ({
    label: formatDate(x.v.date).slice(2),
    value: x.s.scaled200,
    color: x.s.grade.color,
  }));

  wrap.appendChild(el(`
    <div class="card">
      <h2>得点の推移 <span class="badge">平均 ${round1(avg)}点 (200点換算)</span></h2>
      <div style="overflow-x:auto">${barChartSVG(chartItems, { max: 200 })}</div>
    </div>
  `));

  const rows = [...scored].reverse().map(({ v, s }) => `
    <tr>
      <td>${esc(formatDate(v.date))}</td>
      <td class="num">${round1(s.impressionTotal)}</td>
      <td class="num">${round1(s.basicTotal)}</td>
      <td class="num">${round1(s.qualityTotal)}</td>
      <td class="num">${round1(s.providingTimeTotal)}</td>
      <td class="num">${round1(s.serviceTotal)}</td>
      <td class="num"><strong>${round1(s.grandTotal)}</strong></td>
      <td>${gradePillHtml(s.grade)}</td>
      <td><a class="btn btn-sm" href="#/visit/${v.id}">詳細</a></td>
    </tr>
  `).join('');

  wrap.appendChild(el(`
    <div class="card">
      <h2>訪店履歴 <span class="badge">${visits.length}回</span></h2>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr><th>訪店日</th><th>印象</th><th>基本</th><th>品質</th><th>提供時間</th><th>サービス</th><th>総合</th><th>評価</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `));

  return wrap;
}

// ==========================================================================
// 結果表示画面
// ==========================================================================
function renderResultView(visitId) {
  const wrap = el(`<div></div>`);
  const visit = DB.visits.find((v) => v.id === visitId);
  if (!visit) {
    wrap.appendChild(el(`<div class="card"><div class="empty-state"><p>データが見つかりませんでした。</p></div></div>`));
    return wrap;
  }
  const s = computeVisitScores(visit);

  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>${esc(storeName(visit.storeId))} 訪店レポート結果</h1>
        <p class="desc">${esc(formatDate(visit.date))} ${esc(visit.timeStart)}${visit.timeStart ? '〜' : ''}${esc(visit.timeEnd)}</p>
      </div>
      <div>
        <a class="btn" href="#/edit/${visit.id}">編集する</a>
        <a class="btn" href="#/store/${visit.storeId}">店舗の履歴を見る</a>
        <a class="btn" href="#/list">一覧へ戻る</a>
      </div>
    </div>
  `));

  wrap.appendChild(el(`
    <div class="card">
      <div class="grid grid-2" style="align-items:center">
        <div class="score-summary">
          <div class="grand">
            <div class="grade-badge" style="background:${s.grade.color}">${s.grade.grade}</div>
            <div class="points">${round1(s.grandTotal)} <small>/ ${round1(s.grandMax)}点 (200点換算 ${round1(s.scaled200)}点)</small></div>
            <div style="color:var(--text-muted);font-size:13px;margin-top:4px">${esc(s.grade.label)}</div>
          </div>
        </div>
        <div>
          ${barRow('① お店全体の印象', s.impressionTotal, s.impressionMax, '#7c3aed')}
          ${barRow('② 基本項目', s.basicTotal, s.basicMax, '#2563eb')}
          ${barRow('③ 提供時間', s.providingTimeTotal, s.providingTimeMax, '#0891b2')}
          ${barRow('④ 商品品質', s.qualityTotal, s.qualityMax, '#16a34a')}
          ${barRow('⑤ サービス', s.serviceTotal, s.serviceMax, '#d97706')}
        </div>
      </div>
      <div class="grid grid-4" style="margin-top:14px">
        <div class="field"><label>入店時満席率</label><div>${esc(visit.occupancyEntry || '-')}${visit.occupancyEntry ? '%' : ''}</div></div>
        <div class="field"><label>その後の混雑状況</label><div>${esc(visit.congestion || '-')}</div></div>
        <div class="field"><label>従業員人数</label><div>${esc(visit.employeeCount || '-')}人</div></div>
        <div class="field"><label>スマイルポイント</label><div>${esc(visit.employeeCount || '-')}人中${esc(visit.smileCount || '-')}人が笑顔</div></div>
      </div>
    </div>
  `));

  // ① お店全体の印象
  const impressionRows = IMPRESSION_ITEMS.map((item) => {
    const rec = visit.impression[item.key] || {};
    const scaleLabel = IMPRESSION_SCALE.find((x) => x.v === rec.value);
    return `
      <div class="item-row">
        <div>
          <div class="item-label">${esc(item.label)} <span class="pill">${scaleLabel ? scaleLabel.l : '未評価'} ${rec.value ?? '-'}点</span></div>
          ${rec.comment ? `<div style="color:var(--text-muted);font-size:12.5px;margin-top:4px">${esc(rec.comment)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');
  wrap.appendChild(el(`<div class="card"><h2>① お店全体の印象 <span class="badge">${round1(s.impressionTotal)} / ${s.impressionMax}</span></h2>${impressionRows}</div>`));

  // ② 基本項目
  const basicRows = BASIC_ITEMS.map((item) => {
    const rec = visit.basic[item.key] || {};
    const earned = rec.ok ? item.weight : (rec.earned || 0);
    return `
      <div class="item-row">
        <div>
          <div class="item-label">${esc(item.label)} <span class="pill" style="background:${rec.ok ? '#dcfce7' : '#fee2e2'};color:${rec.ok ? '#16a34a' : '#dc2626'}">${rec.ok ? 'OK' : 'NG'} ${earned}/${item.weight}点</span></div>
          ${rec.comment ? `<div style="color:var(--text-muted);font-size:12.5px;margin-top:4px">${esc(rec.comment)}</div>` : ''}
          ${rec.photo ? `<img class="photo-result-thumb" src="${rec.photo}">` : ''}
        </div>
      </div>
    `;
  }).join('');
  wrap.appendChild(el(`<div class="card"><h2>② 基本項目 <span class="badge">${round1(s.basicTotal)} / ${s.basicMax}</span></h2>${basicRows}</div>`));

  // ③ 提供時間
  const ptRows = PROVIDING_TIME_FIXED.map((item) => {
    const rec = visit.providingTime.fixed[item.key] || {};
    const timeStr = (rec.min !== '' && rec.min !== undefined) ? `${rec.min || 0}分${rec.sec || 0}秒` : '未記録';
    return `<div class="item-row"><div class="item-label">${esc(item.label)}</div><div class="item-controls"><span class="pill" style="background:${rec.early ? '#dcfce7' : '#fee2e2'};color:${rec.early ? '#16a34a' : '#dc2626'}">${timeStr} ・ ${rec.early ? '早い' : '遅い'} ・ ${rec.early ? item.weight : 0}/${item.weight}点</span></div></div>`;
  }).join('');
  const ptAdditional = (visit.providingTime.additional || []).map((row) => `
    <div class="item-row"><div class="item-label">${esc(row.name || '(名称未設定)')}</div><div class="item-controls"><span class="pill">${row.min || 0}分${row.sec || 0}秒（参考記録）</span></div></div>
  `).join('');
  wrap.appendChild(el(`
    <div class="card">
      <h2>③ 提供時間 <span class="badge">${round1(s.providingTimeTotal)} / ${s.providingTimeMax}</span></h2>
      ${ptRows}
      ${ptAdditional ? `<div class="subheading">追加注文（参考記録・採点対象外）</div>${ptAdditional}` : ''}
      ${visit.providingTime.comment ? `<div class="section-comment" style="color:var(--text-muted);font-size:12.5px">${esc(visit.providingTime.comment)}</div>` : ''}
    </div>
  `));

  // ④ 商品品質
  const qualityRows = (visit.quality || []).map((row) => `
    <div class="item-row">
      <div class="item-label">${esc(row.name || '(名称未設定)')} <span class="pill">${row.category === 'drink' ? 'ドリンク' : 'フード'}</span></div>
      <div class="item-controls"><span class="pill" style="background:${row.satisfied ? '#dcfce7' : '#fee2e2'};color:${row.satisfied ? '#16a34a' : '#dc2626'}">${row.satisfied ? '満足' : '一部不満'}</span></div>
    </div>
  `).join('');
  wrap.appendChild(el(`
    <div class="card">
      <h2>④ 商品品質 <span class="badge">${round1(s.qualityTotal)} / ${s.qualityMax}</span></h2>
      ${qualityRows || '<div class="empty-state">項目がありません</div>'}
      ${visit.qualityComment ? `<div class="section-comment" style="color:var(--text-muted);font-size:12.5px">${esc(visit.qualityComment)}</div>` : ''}
    </div>
  `));

  // ⑤ サービス
  const serviceHtml = SERVICE_SECTIONS.map((sec) => {
    const itemsHtml = sec.items.map((item) => {
      const rec = visit.service[item.key] || {};
      const scaleLabel = SERVICE_SCALE.find((x) => x.v === rec.value);
      return `<div class="item-row"><div class="item-label">${esc(item.label)}</div><div class="item-controls"><span class="pill">${scaleLabel ? scaleLabel.l : '未評価'} ${rec.value ?? '-'}/4点</span></div></div>`;
    }).join('');
    const comment = visit.serviceComments && visit.serviceComments[sec.key];
    return `<div class="subheading">＜${esc(sec.label)}＞</div>${itemsHtml}${comment ? `<div class="section-comment" style="color:var(--text-muted);font-size:12.5px">${esc(comment)}</div>` : ''}`;
  }).join('');
  wrap.appendChild(el(`<div class="card"><h2>⑤ サービス <span class="badge">${round1(s.serviceTotal)} / ${s.serviceMax}</span></h2>${serviceHtml}</div>`));

  if (visit.overallNote) {
    wrap.appendChild(el(`<div class="card"><h2>総評・メモ</h2><div style="color:var(--text-muted);font-size:13px">${esc(visit.overallNote)}</div></div>`));
  }

  return wrap;
}

// ==========================================================================
// 新規調査入力／編集フォーム
// ==========================================================================
function renderEntryForm(editId) {
  const isEdit = !!editId;
  const original = isEdit ? DB.visits.find((v) => v.id === editId) : null;
  if (isEdit && !original) {
    const w = el(`<div></div>`);
    w.appendChild(el(`<div class="card"><div class="empty-state"><p>データが見つかりませんでした。</p></div></div>`));
    return w;
  }
  const draft = original ? JSON.parse(JSON.stringify(original)) : makeBlankVisit();

  const wrap = el(`<div></div>`);
  wrap.appendChild(el(`
    <div class="page-header">
      <div>
        <h1>${isEdit ? '調査データを編集' : '新規調査を入力'}</h1>
        <p class="desc">入力すると自動で採点され、保存後に結果画面が表示されます。</p>
      </div>
      <a class="btn" href="#/list">キャンセルして戻る</a>
    </div>
  `));

  const layout = el(`<div class="layout-with-side"></div>`);
  const left = el(`<div></div>`);
  const side = el(`<div class="side-panel"></div>`);
  layout.appendChild(left);
  layout.appendChild(side);
  wrap.appendChild(layout);

  // ---- 基本情報 ----
  const storeOptions = DB.stores.map((s) => `<option value="${s.id}" ${draft.storeId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  const metaCard = el(`
    <div class="card">
      <h2>基本情報</h2>
      <div class="grid grid-3">
        <div class="field">
          <label>店舗 *</label>
          <div class="store-select-row">
            <select id="storeSelect">
              <option value="">選択してください</option>
              ${storeOptions}
            </select>
            <button class="btn btn-sm" id="quickAddStoreBtn" type="button">＋新規店舗</button>
          </div>
        </div>
        <div class="field"><label>訪店日 *</label><input type="date" id="dateInput" value="${esc(draft.date || '')}"></div>
        <div class="field"><label>時間帯</label>
          <div style="display:flex;gap:6px;align-items:center">
            <input type="time" id="timeStartInput" value="${esc(draft.timeStart || '')}">
            <span>〜</span>
            <input type="time" id="timeEndInput" value="${esc(draft.timeEnd || '')}">
          </div>
        </div>
      </div>
      <div class="grid grid-4">
        <div class="field"><label>入店時満席率(%)</label><input type="number" id="occupancyInput" value="${esc(draft.occupancyEntry)}" min="0" max="100"></div>
        <div class="field"><label>その後の混雑状況</label><input type="text" id="congestionInput" value="${esc(draft.congestion)}" placeholder="例）満席になっていました"></div>
        <div class="field"><label>従業員人数</label><input type="number" id="employeeInput" value="${esc(draft.employeeCount)}" min="0"></div>
        <div class="field"><label>スマイルポイント（笑顔人数）</label><input type="number" id="smileInput" value="${esc(draft.smileCount)}" min="0"></div>
      </div>
    </div>
  `);
  left.appendChild(metaCard);

  metaCard.querySelector('#storeSelect').addEventListener('change', (e) => { draft.storeId = e.target.value; });
  metaCard.querySelector('#dateInput').addEventListener('input', (e) => { draft.date = e.target.value; });
  metaCard.querySelector('#timeStartInput').addEventListener('input', (e) => { draft.timeStart = e.target.value; });
  metaCard.querySelector('#timeEndInput').addEventListener('input', (e) => { draft.timeEnd = e.target.value; });
  metaCard.querySelector('#occupancyInput').addEventListener('input', (e) => { draft.occupancyEntry = e.target.value; });
  metaCard.querySelector('#congestionInput').addEventListener('input', (e) => { draft.congestion = e.target.value; });
  metaCard.querySelector('#employeeInput').addEventListener('input', (e) => { draft.employeeCount = e.target.value; });
  metaCard.querySelector('#smileInput').addEventListener('input', (e) => { draft.smileCount = e.target.value; });
  metaCard.querySelector('#quickAddStoreBtn').addEventListener('click', () => {
    const name = prompt('新しい店舗名を入力してください');
    if (!name || !name.trim()) return;
    const s = { id: uid(), name: name.trim(), address: '', memo: '', createdAt: Date.now() };
    DB.stores.push(s);
    persist();
    const sel = metaCard.querySelector('#storeSelect');
    sel.insertAdjacentHTML('beforeend', `<option value="${s.id}" selected>${esc(s.name)}</option>`);
    sel.value = s.id;
    draft.storeId = s.id;
    showToast('店舗を追加しました');
  });

  // ---- スケールボタン生成ヘルパー ----
  function scaleButtonsHtml(scaleArr, section, key, currentValue) {
    return `<div class="scale-btns">${scaleArr.map((opt) => `
      <button type="button" class="scale-btn ${currentValue === opt.v ? 'selected' : ''}" data-scale-section="${section}" data-scale-key="${key}" data-scale-value="${opt.v}">${opt.l}(${opt.v})</button>
    `).join('')}</div>`;
  }

  // ---- ① お店全体の印象 ----
  const impressionCard = el(`<div class="card"><h2>① お店全体の印象 <span class="badge" id="impressionBadge"></span></h2></div>`);
  IMPRESSION_ITEMS.forEach((item) => {
    const rec = draft.impression[item.key];
    impressionCard.appendChild(el(`
      <div class="item-row">
        <div>
          <div class="item-label">${esc(item.label)}</div>
          <div class="item-controls">${scaleButtonsHtml(IMPRESSION_SCALE, 'impression', item.key, rec.value)}</div>
          <textarea class="comment-box" data-comment-section="impression" data-comment-key="${item.key}" placeholder="コメント（任意）">${esc(rec.comment)}</textarea>
        </div>
      </div>
    `));
  });
  left.appendChild(impressionCard);

  // ---- ② 基本項目 ----
  const basicCard = el(`<div class="card"><h2>② 基本項目 <span class="badge" id="basicBadge"></span></h2></div>`);
  BASIC_ITEMS.forEach((item) => {
    const rec = draft.basic[item.key];
    const row = el(`
      <div class="item-row">
        <div>
          <div class="item-label">${esc(item.label)} <span class="pill">配点${item.weight}</span></div>
          <div class="item-controls">
            <div class="scale-btns">
              <button type="button" class="scale-btn ok ${rec.ok ? 'selected' : ''}" data-basic-key="${item.key}" data-basic-choice="ok">OK (${item.weight})</button>
              <button type="button" class="scale-btn ng ${!rec.ok ? 'selected' : ''}" data-basic-key="${item.key}" data-basic-choice="ng">NG</button>
              ${item.weight > 1 ? `<span style="display:flex;align-items:center;gap:4px;font-size:12px;color:var(--text-muted)">部分点<input type="number" style="width:50px;padding:4px 6px;border:1px solid var(--border);border-radius:6px" min="0" max="${item.weight}" data-basic-earned="${item.key}" value="${rec.earned ?? ''}" ${rec.ok ? 'disabled' : ''}></span>` : ''}
            </div>
          </div>
          <textarea class="comment-box" data-comment-section="basic" data-comment-key="${item.key}" placeholder="コメント（任意）">${esc(rec.comment)}</textarea>
          ${photoWidgetHtml(rec.photo, item.key)}
        </div>
      </div>
    `);
    basicCard.appendChild(row);
  });
  left.appendChild(basicCard);

  function bindPhotoWidget(container, key, onSet) {
    const widget = container.querySelector(`[data-photo-widget="${key}"]`);
    if (!widget) return;
    const input = widget.querySelector(`[data-photo-input="${key}"]`);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageFile(file);
        onSet(dataUrl);
        widget.querySelector('.photo-thumb-slot').innerHTML = photoThumbHtml(dataUrl, key);
        widget.querySelector('.photo-camera-btn').innerHTML = `📷 撮り直す<input type="file" accept="image/*" capture="environment" style="display:none" data-photo-input="${key}">`;
        bindPhotoWidget(container, key, onSet);
      } catch (err) {
        showToast('写真の読み込みに失敗しました');
      }
      input.value = '';
    });
    const removeBtn = widget.querySelector(`[data-photo-remove="${key}"]`);
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        onSet(null);
        widget.querySelector('.photo-thumb-slot').innerHTML = '';
        widget.querySelector('.photo-camera-btn').innerHTML = `📷 写真を撮る<input type="file" accept="image/*" capture="environment" style="display:none" data-photo-input="${key}">`;
        bindPhotoWidget(container, key, onSet);
      });
    }
  }
  BASIC_ITEMS.forEach((item) => {
    bindPhotoWidget(basicCard, item.key, (dataUrl) => { draft.basic[item.key].photo = dataUrl; });
  });

  // ---- ③ 提供時間 ----
  const ptCard = el(`<div class="card"><h2>③ 提供時間 <span class="badge" id="ptBadge"></span></h2><p style="color:var(--text-muted);font-size:12px;margin-top:-6px">最初の注文5点のみ採点対象（目安：ドリンク3分未満・フード5分未満で「早い」）。追加注文は参考記録のみで採点対象外です。</p></div>`);
  PROVIDING_TIME_FIXED.forEach((item) => {
    const rec = draft.providingTime.fixed[item.key];
    ptCard.appendChild(el(`
      <div class="item-row">
        <div class="item-label">${esc(item.label)} <span class="pill">配点${item.weight}</span></div>
        <div class="item-controls">
          <div class="time-inputs">
            <input type="number" min="0" placeholder="分" data-pt-fixed="${item.key}" data-field="min" value="${esc(rec.min)}"> 分
            <input type="number" min="0" max="59" placeholder="秒" data-pt-fixed="${item.key}" data-field="sec" value="${esc(rec.sec)}"> 秒
          </div>
          <div class="scale-btns">
            <button type="button" class="scale-btn ok ${rec.early ? 'selected' : ''}" data-pt-early="${item.key}" data-value="true">早い (${item.weight})</button>
            <button type="button" class="scale-btn ng ${!rec.early ? 'selected' : ''}" data-pt-early="${item.key}" data-value="false">遅い (0)</button>
          </div>
        </div>
      </div>
    `));
  });
  const ptAdditionalList = el(`<div id="ptAdditionalList"></div>`);
  ptCard.appendChild(el(`<div class="subheading">追加注文（参考記録・採点対象外）</div>`));
  ptCard.appendChild(ptAdditionalList);
  const addPtBtn = el(`<button type="button" class="btn btn-sm" id="addPtAdditionalBtn">＋ 追加注文を記録</button>`);
  ptCard.appendChild(addPtBtn);
  ptCard.appendChild(el(`<div class="section-comment"><textarea class="comment-box" id="ptCommentInput" placeholder="提供時間に関するコメント（任意）">${esc(draft.providingTime.comment)}</textarea></div>`));
  left.appendChild(ptCard);

  function renderPtAdditionalList() {
    ptAdditionalList.innerHTML = '';
    (draft.providingTime.additional || []).forEach((row) => {
      ptAdditionalList.appendChild(el(`
        <div class="dynamic-row" data-pt-add-row="${row.id}">
          <input type="text" placeholder="品名" data-pt-add-name="${row.id}" value="${esc(row.name)}">
          <div class="time-inputs">
            <input type="number" min="0" placeholder="分" data-pt-add-time="${row.id}" data-field="min" value="${esc(row.min)}"> 分
            <input type="number" min="0" max="59" placeholder="秒" data-pt-add-time="${row.id}" data-field="sec" value="${esc(row.sec)}"> 秒
          </div>
          <button type="button" class="remove-x" data-pt-add-remove="${row.id}">✕</button>
        </div>
      `));
    });
    ptAdditionalList.querySelectorAll('[data-pt-add-name]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const row = draft.providingTime.additional.find((r) => r.id === inp.getAttribute('data-pt-add-name'));
        if (row) row.name = inp.value;
      });
    });
    ptAdditionalList.querySelectorAll('[data-pt-add-time]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const row = draft.providingTime.additional.find((r) => r.id === inp.getAttribute('data-pt-add-time'));
        if (row) row[inp.getAttribute('data-field')] = inp.value;
      });
    });
    ptAdditionalList.querySelectorAll('[data-pt-add-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pt-add-remove');
        draft.providingTime.additional = draft.providingTime.additional.filter((r) => r.id !== id);
        renderPtAdditionalList();
      });
    });
  }
  renderPtAdditionalList();
  addPtBtn.addEventListener('click', () => {
    draft.providingTime.additional.push({ id: uid(), name: '', min: '', sec: '' });
    renderPtAdditionalList();
  });

  // ---- ④ 商品品質 ----
  const qualityCard = el(`<div class="card"><h2>④ 商品品質 <span class="badge" id="qualityBadge"></span></h2></div>`);
  const qualityList = el(`<div id="qualityList"></div>`);
  qualityCard.appendChild(qualityList);
  const addQualityBtn = el(`<button type="button" class="btn btn-sm" id="addQualityBtn">＋ 注文項目を追加</button>`);
  qualityCard.appendChild(addQualityBtn);
  qualityCard.appendChild(el(`<div class="section-comment"><textarea class="comment-box" id="qualityCommentInput" placeholder="商品品質に関するコメント（任意）">${esc(draft.qualityComment)}</textarea></div>`));
  left.appendChild(qualityCard);

  function renderQualityList() {
    qualityList.innerHTML = '';
    if (draft.quality.length === 0) {
      qualityList.appendChild(el(`<div class="empty-state" style="padding:16px">まだ注文項目がありません</div>`));
    }
    draft.quality.forEach((row) => {
      qualityList.appendChild(el(`
        <div class="dynamic-row" data-quality-row="${row.id}">
          <input type="text" placeholder="品名（例：生ビール）" data-quality-name="${row.id}" value="${esc(row.name)}">
          <select data-quality-cat="${row.id}">
            <option value="drink" ${row.category === 'drink' ? 'selected' : ''}>ドリンク</option>
            <option value="food" ${row.category === 'food' ? 'selected' : ''}>フード</option>
          </select>
          <div class="scale-btns">
            <button type="button" class="scale-btn ok ${row.satisfied ? 'selected' : ''}" data-quality-sat="${row.id}" data-value="true">満足</button>
            <button type="button" class="scale-btn ng ${!row.satisfied ? 'selected' : ''}" data-quality-sat="${row.id}" data-value="false">一部不満</button>
          </div>
          <button type="button" class="remove-x" data-quality-remove="${row.id}">✕</button>
        </div>
      `));
    });
    qualityList.querySelectorAll('[data-quality-name]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const row = draft.quality.find((r) => r.id === inp.getAttribute('data-quality-name'));
        if (row) row.name = inp.value;
      });
    });
    qualityList.querySelectorAll('[data-quality-cat]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const row = draft.quality.find((r) => r.id === sel.getAttribute('data-quality-cat'));
        if (row) row.category = sel.value;
      });
    });
    qualityList.querySelectorAll('[data-quality-sat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-quality-sat');
        const row = draft.quality.find((r) => r.id === id);
        if (row) row.satisfied = btn.getAttribute('data-value') === 'true';
        renderQualityList();
        updateSummary();
      });
    });
    qualityList.querySelectorAll('[data-quality-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-quality-remove');
        draft.quality = draft.quality.filter((r) => r.id !== id);
        renderQualityList();
        updateSummary();
      });
    });
  }
  renderQualityList();
  addQualityBtn.addEventListener('click', () => {
    draft.quality.push({ id: uid(), name: '', category: 'drink', satisfied: true });
    renderQualityList();
    updateSummary();
  });

  // ---- ⑤ サービス ----
  const serviceCard = el(`<div class="card"><h2>⑤ サービス <span class="badge" id="serviceBadge"></span></h2></div>`);
  SERVICE_SECTIONS.forEach((sec) => {
    serviceCard.appendChild(el(`<div class="subheading">＜${esc(sec.label)}＞</div>`));
    sec.items.forEach((item) => {
      const rec = draft.service[item.key];
      serviceCard.appendChild(el(`
        <div class="item-row">
          <div class="item-label">${esc(item.label)}</div>
          <div class="item-controls">${scaleButtonsHtml(SERVICE_SCALE, 'service', item.key, rec.value)}</div>
        </div>
      `));
    });
    serviceCard.appendChild(el(`<div class="section-comment"><textarea class="comment-box" data-service-comment="${sec.key}" placeholder="＜${esc(sec.label)}＞に関するコメント（任意）">${esc(draft.serviceComments[sec.key])}</textarea></div>`));
  });
  left.appendChild(serviceCard);

  // ---- 総評 ----
  const noteCard = el(`
    <div class="card">
      <h2>総評・メモ</h2>
      <textarea class="comment-box" id="overallNoteInput" style="min-height:70px" placeholder="全体を通しての総評（任意）">${esc(draft.overallNote)}</textarea>
    </div>
  `);
  left.appendChild(noteCard);

  const saveBar = el(`
    <div class="card" style="display:flex;justify-content:flex-end;gap:10px">
      <a class="btn" href="#/list">キャンセル</a>
      <button class="btn btn-primary" id="saveVisitBtn">保存して結果を見る</button>
    </div>
  `);
  left.appendChild(saveBar);

  // ---- サイドパネル: スコアサマリー ----
  const summaryPanel = el(`<div class="card score-summary" id="summaryPanel"></div>`);
  side.appendChild(summaryPanel);

  // ---- モバイル用: 画面下部の得点フローティングバー ----
  const mobileScoreBar = el(`<div class="mobile-score-bar" id="mobileScoreBar"></div>`);
  mobileScoreBar.addEventListener('click', () => summaryPanel.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  wrap.appendChild(mobileScoreBar);

  function updateSummary() {
    const s = computeVisitScores(draft);
    summaryPanel.innerHTML = `
      <h2 style="margin-top:0">現在の得点</h2>
      <div class="grand">
        <div class="grade-badge" style="background:${s.grade.color}">${s.grade.grade}</div>
        <div class="points">${round1(s.grandTotal)} <small>/ ${round1(s.grandMax)}点</small></div>
        <div style="color:var(--text-muted);font-size:12.5px;margin-top:4px">${esc(s.grade.label)}<br>200点換算: ${round1(s.scaled200)}点</div>
      </div>
      ${barRow('① お店全体の印象', s.impressionTotal, s.impressionMax, '#7c3aed')}
      ${barRow('② 基本項目', s.basicTotal, s.basicMax, '#2563eb')}
      ${barRow('③ 提供時間', s.providingTimeTotal, s.providingTimeMax, '#0891b2')}
      ${barRow('④ 商品品質', s.qualityTotal, s.qualityMax, '#16a34a')}
      ${barRow('⑤ サービス', s.serviceTotal, s.serviceMax, '#d97706')}
    `;
    mobileScoreBar.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px">
        <span class="msb-grade" style="background:${s.grade.color}">${s.grade.grade}</span>
        <span class="msb-points">${round1(s.grandTotal)} / ${round1(s.grandMax)}点<small>タップして内訳を見る</small></span>
      </div>
    `;
    const bId = document.getElementById('impressionBadge'); if (bId) bId.textContent = `${round1(s.impressionTotal)} / ${s.impressionMax}`;
    const bB = document.getElementById('basicBadge'); if (bB) bB.textContent = `${round1(s.basicTotal)} / ${s.basicMax}`;
    const bP = document.getElementById('ptBadge'); if (bP) bP.textContent = `${round1(s.providingTimeTotal)} / ${s.providingTimeMax}`;
    const bQ = document.getElementById('qualityBadge'); if (bQ) bQ.textContent = `${round1(s.qualityTotal)} / ${s.qualityMax}`;
    const bS = document.getElementById('serviceBadge'); if (bS) bS.textContent = `${round1(s.serviceTotal)} / ${s.serviceMax}`;
  }
  updateSummary();

  // ---- イベント委譲: スケールボタン (印象・サービス) ----
  wrap.addEventListener('click', (e) => {
    const scaleBtn = e.target.closest('[data-scale-section]');
    if (scaleBtn) {
      const section = scaleBtn.getAttribute('data-scale-section');
      const key = scaleBtn.getAttribute('data-scale-key');
      const value = Number(scaleBtn.getAttribute('data-scale-value'));
      draft[section][key].value = value;
      scaleBtn.parentElement.querySelectorAll('.scale-btn').forEach((b) => b.classList.remove('selected'));
      scaleBtn.classList.add('selected');
      updateSummary();
      return;
    }
    const basicBtn = e.target.closest('[data-basic-choice]');
    if (basicBtn) {
      const key = basicBtn.getAttribute('data-basic-key');
      const ok = basicBtn.getAttribute('data-basic-choice') === 'ok';
      draft.basic[key].ok = ok;
      basicBtn.parentElement.querySelectorAll('.scale-btn').forEach((b) => b.classList.remove('selected'));
      basicBtn.classList.add('selected');
      const earnedInput = basicBtn.parentElement.querySelector(`[data-basic-earned="${key}"]`);
      if (earnedInput) earnedInput.disabled = ok;
      updateSummary();
      return;
    }
    const ptEarlyBtn = e.target.closest('[data-pt-early]');
    if (ptEarlyBtn) {
      const key = ptEarlyBtn.getAttribute('data-pt-early');
      const val = ptEarlyBtn.getAttribute('data-value') === 'true';
      draft.providingTime.fixed[key].early = val;
      ptEarlyBtn.parentElement.querySelectorAll('.scale-btn').forEach((b) => b.classList.remove('selected'));
      ptEarlyBtn.classList.add('selected');
      updateSummary();
      return;
    }
  });

  wrap.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-comment-section]')) {
      draft[t.getAttribute('data-comment-section')][t.getAttribute('data-comment-key')].comment = t.value;
      return;
    }
    if (t.matches('[data-basic-earned]')) {
      const key = t.getAttribute('data-basic-earned');
      draft.basic[key].earned = t.value === '' ? null : Number(t.value);
      updateSummary();
      return;
    }
    if (t.matches('[data-pt-fixed]')) {
      const key = t.getAttribute('data-pt-fixed');
      draft.providingTime.fixed[key][t.getAttribute('data-field')] = t.value;
      return;
    }
    if (t.matches('[data-service-comment]')) {
      draft.serviceComments[t.getAttribute('data-service-comment')] = t.value;
      return;
    }
    if (t.id === 'qualityCommentInput') { draft.qualityComment = t.value; return; }
    if (t.id === 'ptCommentInput') { draft.providingTime.comment = t.value; return; }
    if (t.id === 'overallNoteInput') { draft.overallNote = t.value; return; }
  });

  saveBar.querySelector('#saveVisitBtn').addEventListener('click', () => {
    if (!draft.storeId) { showToast('店舗を選択してください'); return; }
    if (!draft.date) { showToast('訪店日を入力してください'); return; }
    draft.updatedAt = Date.now();
    if (isEdit) {
      const idx = DB.visits.findIndex((v) => v.id === editId);
      DB.visits[idx] = draft;
    } else {
      DB.visits.push(draft);
    }
    const ok = persist();
    if (!ok) return;
    location.hash = `#/visit/${draft.id}`;
    showToast('保存しました');
  });

  return wrap;
}
