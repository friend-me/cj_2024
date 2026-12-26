import { TRAVEL_SPOTS, getTravelSpot } from './travel-data.js';

const $ = (id) => document.getElementById(id);

/** 可点选的全图传送界面。只负责 UI；坐标与区域切换由 World 执行。 */
export class FastTravelUI {
  constructor({ onTravel, getCurrent }) {
    this.root = $('teleportScreen');
    this.map = $('travelMap');
    this.list = $('travelDestinations');
    this.confirm = $('travelConfirm');
    this.onTravel = onTravel;
    this.getCurrent = getCurrent;
    this.selectedId = 'plaza';
    this.nodeButtons = new Map();
    this.rowButtons = new Map();
    this._build();
    $('teleportClose').addEventListener('click', () => this.close());
    this.confirm.addEventListener('click', () => this.travel());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  _build() {
    for (const spot of TRAVEL_SPOTS) {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = `travel-node${spot.danger ? ' danger' : ''}`;
      node.style.left = `${spot.mapX}%`;
      node.style.top = `${spot.mapY}%`;
      node.style.setProperty('--spot-tone', spot.tone);
      node.dataset.spot = spot.id;
      node.setAttribute('aria-label', `选择传送点：${spot.label}`);
      const code = document.createElement('b');
      code.textContent = spot.index;
      const name = document.createElement('span');
      name.textContent = spot.label;
      node.append(code, name);
      node.addEventListener('click', () => this.select(spot.id));
      this.map.append(node);
      this.nodeButtons.set(spot.id, node);

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'travel-row';
      row.dataset.spot = spot.id;
      row.setAttribute('aria-label', `传送到${spot.label}`);
      const rowCode = document.createElement('small');
      rowCode.textContent = spot.index;
      const copy = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = spot.label;
      const hint = document.createElement('small');
      hint.textContent = spot.hint;
      copy.append(title, hint);
      row.append(rowCode, copy);
      row.addEventListener('click', () => this.select(spot.id));
      this.list.append(row);
      this.rowButtons.set(spot.id, row);
    }
  }

  select(id) {
    const spot = getTravelSpot(id);
    if (!spot) return;
    this.selectedId = id;
    for (const [key, button] of this.nodeButtons) {
      button.classList.toggle('selected', key === id);
      button.setAttribute('aria-pressed', key === id ? 'true' : 'false');
    }
    for (const [key, button] of this.rowButtons) {
      button.classList.toggle('selected', key === id);
      button.setAttribute('aria-pressed', key === id ? 'true' : 'false');
    }
    $('travelSelectedIndex').textContent = `DESTINATION / ${spot.index}`;
    $('travelSelectedTitle').textContent = spot.label;
    $('travelSelectedEn').textContent = spot.en;
    $('travelSelectedHint').textContent = spot.hint;
    $('travelSelectedHint').classList.toggle('danger-text', !!spot.danger);
    this.confirm.style.setProperty('--spot-tone', spot.tone);
  }

  open() {
    if (this.isOpen) return;
    $('travelCurrent').textContent = this.getCurrent?.() || '码力王国';
    this.select(this.selectedId);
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

  travel() {
    if (!this.isOpen) return;
    const id = this.selectedId;
    this.close();
    this.onTravel?.(id);
  }
}
