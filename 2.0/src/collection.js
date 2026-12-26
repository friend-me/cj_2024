const $ = (id) => document.getElementById(id);

const CATEGORIES = [
  { id: 'world', name: '王国见闻', en: 'WORLD NOTES', code: 'A', tone: '#6ea5ff', count: 6 },
  { id: 'character', name: '角色逸闻', en: 'CHARACTER NOTES', code: 'B', tone: '#b394ed', count: 6 },
  { id: 'journey', name: '旅途纪念', en: 'JOURNEY KEEPSAKES', code: 'C', tone: '#62c6b0', count: 6 },
  { id: 'special', name: '特殊档案', en: 'SPECIAL ARCHIVES', code: 'D', tone: '#e39a86', count: 6 },
];

/** 收藏集浏览界面。当前只渲染占位条目，不接解锁、掉落或存档逻辑。 */
export class CollectionUI {
  constructor() {
    this.root = $('collectionScreen');
    this.tabs = $('collectionTabs');
    this.grid = $('collectionGrid');
    this.categoryId = CATEGORIES[0].id;
    this.selectedIndex = 0;
    this.total = CATEGORIES.reduce((n, c) => n + c.count, 0);
    this._buildTabs();
    $('collectionClose').addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    $('collectionTotal').textContent = String(this.total).padStart(2, '0');
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  _buildTabs() {
    for (const cat of CATEGORIES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'collection-tab';
      b.dataset.category = cat.id;
      b.style.setProperty('--cat-tone', cat.tone);
      const code = document.createElement('span');
      code.className = 'collection-tab-code';
      code.textContent = cat.code;
      const copy = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = cat.name;
      const en = document.createElement('small');
      en.textContent = cat.en;
      copy.append(title, en);
      const count = document.createElement('em');
      count.textContent = `00 / ${String(cat.count).padStart(2, '0')}`;
      b.append(code, copy, count);
      b.addEventListener('click', () => this.selectCategory(cat.id));
      this.tabs.append(b);
    }
  }

  selectCategory(id) {
    const cat = CATEGORIES.find((c) => c.id === id);
    if (!cat) return;
    this.categoryId = id;
    this.selectedIndex = 0;
    for (const b of this.tabs.children) {
      const on = b.dataset.category === id;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    $('collectionCategoryTitle').textContent = cat.name;
    $('collectionCategoryEn').textContent = cat.en;
    this._buildGrid(cat);
    this.selectEntry(0);
  }

  _buildGrid(cat) {
    this.grid.innerHTML = '';
    for (let i = 0; i < cat.count; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'collection-entry';
      b.dataset.index = String(i);
      b.style.setProperty('--cat-tone', cat.tone);
      b.style.setProperty('--entry-index', i);
      b.setAttribute('aria-label', `查看占位档案 ${cat.code}-${String(i + 1).padStart(3, '0')}`);
      const thumb = document.createElement('span');
      thumb.className = 'collection-thumb';
      const code = document.createElement('span');
      code.className = 'collection-thumb-code';
      code.textContent = `${cat.code}${String(i + 1).padStart(2, '0')}`;
      const mark = document.createElement('i');
      thumb.append(code, mark);
      const copy = document.createElement('span');
      copy.className = 'collection-entry-copy';
      const title = document.createElement('b');
      title.textContent = '未收录档案';
      const small = document.createElement('small');
      small.textContent = 'PLACEHOLDER';
      copy.append(title, small);
      b.append(thumb, copy);
      b.addEventListener('click', () => this.selectEntry(i));
      this.grid.append(b);
    }
  }

  selectEntry(index) {
    const cat = CATEGORIES.find((c) => c.id === this.categoryId);
    if (!cat || index < 0 || index >= cat.count) return;
    this.selectedIndex = index;
    for (const b of this.grid.children) {
      const on = Number(b.dataset.index) === index;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const serial = `${cat.code}-${String(index + 1).padStart(3, '0')}`;
    $('collectionDetailVisual').style.setProperty('--cat-tone', cat.tone);
    $('collectionDetailVisual').dataset.code = `${cat.code}${String(index + 1).padStart(2, '0')}`;
    $('collectionDetailCode').textContent = `ARCHIVE / ${serial}`;
    $('collectionDetailTitle').textContent = '未收录档案';
    $('collectionDetailText').textContent = '这里是收藏品内容占位符。档案正文、获得方式与插图尚未收录，后续可在这里接入真实内容。';
    $('collectionDetailMeta').textContent = `${cat.name} · 占位条目 ${index + 1} / ${cat.count}`;
  }

  open() {
    if (this.isOpen) return;
    this.selectCategory(this.categoryId);
    this.root.classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('mobile').classList.add('hidden');
  }

  close() {
    this.root.classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1)) {
      $('mobile').classList.remove('hidden');
    }
  }
}
