import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Showcase } from './showcase.js';
import { SkinUI } from './skinui.js';
import { SKINS, getSkin } from './characters/skins.js';
import { CHARACTER_NOTES, CLASSIC_SKINS } from './overview-data.js';

/**
 * CJ2024 皮肤全览：在原版 3D 展示台与角色图鉴之上，汇总
 * 2.0 的 7 款角色皮肤 + 2 个待解锁槽位，以及 1.0 的 11 款经典配色皮肤。
 */

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1);

let equippedId = SKINS[0].id;
try {
  const saved = localStorage.getItem('stickman.equippedSkin');
  if (saved && getSkin(saved)) equippedId = saved;
} catch (e) { /* storage unavailable */ }

const hashSkin = /^#skin=([a-z0-9_-]+)$/i.exec(location.hash);
let selectedId = hashSkin && getSkin(hashSkin[1]) ? hashSkin[1] : equippedId;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<div class="toast show">无法启动 WebGL，请换一个浏览器或开启硬件加速</div>');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

let skinui;
const showcase = new Showcase({ renderer, envTex, getPortraits: () => skinui.getPortraits() });
skinui = new SkinUI({
  onSelect: (id) => selectSkin(id),
  onLocked: () => skinui.toast('更多皮肤，敬请期待'),
  onEquip: () => {
    const id = skinui.selectedId;
    if (id === equippedId) {
      skinui.toast('这款皮肤已经在使用了');
      return;
    }
    equippedId = id;
    try { localStorage.setItem('stickman.equippedSkin', id); } catch (e) { /* session only */ }
    skinui.setEquipped(id);
    showcase.flash();
    skinui.toast(`已穿戴 · ${getSkin(id).name}`);
  },
  onBack: () => { location.href = './skin-select.html'; },
});

/* ---------- 详情面板 ---------- */
function swatch(label, color) {
  return `<span class="ov-swatch"><i style="background:${color}"></i>${label}<b>${color}</b></span>`;
}

function renderDetail(id) {
  const def = getSkin(id);
  const note = CHARACTER_NOTES[id];
  if (!def || !note) return;
  $('detailFeatures').innerHTML = note.highlights.map((line) => `<li>${line}</li>`).join('');
  $('detailStage').innerHTML = `<b>STAGE EFFECT / 舞台表现</b>${note.stage}`;
  $('detailSwatches').innerHTML = [
    swatch('主体', def.body),
    swatch('强调', def.accent),
    swatch('氛围', def.theme.rim),
  ].join('');
  $('skinDetail').style.setProperty('--accent', def.accent);
}

function selectSkin(id, animate = true) {
  if (!getSkin(id)) return;
  showcase.select(id);
  skinui.select(id, animate);
  renderDetail(id);
  history.replaceState(null, '', `#skin=${id}`);
}

/* ---------- 1.0 经典配色网格 ---------- */
function buildClassicGrid() {
  $('classicGrid').innerHTML = CLASSIC_SKINS.map((s) => `
    <article class="classic-card${s.rainbow ? ' rainbow' : ''}" style="--sw-color:${s.color};--sw-emis:${s.emis}">
      <div class="classic-visual"><div class="classic-figure"></div></div>
      <span class="classic-id">${s.id.toUpperCase()}</span>
      <h3 class="classic-name">${s.name}</h3>
      <p class="classic-note">${s.note}</p>
      <div class="classic-hex"><i></i>${s.color}</div>
      <div class="classic-params">
        <div class="classic-param"><span>金属度</span><b>${s.metal.toFixed(2)}</b></div>
        <div class="classic-param"><span>粗糙度</span><b>${s.rough.toFixed(2)}</b></div>
        <div class="classic-param"><span>自发光</span><b>${s.ei.toFixed(2)}</b></div>
      </div>
    </article>
  `).join('');
}

/* ---------- 标签切换 ---------- */
let activeTab = 'characters';
function setTab(tab) {
  activeTab = tab === 'classic' ? 'classic' : 'characters';
  $('tabCharacters').classList.toggle('hidden', activeTab !== 'characters');
  $('tabClassic').classList.toggle('hidden', activeTab !== 'classic');
  for (const b of document.querySelectorAll('.ov-tab')) {
    const on = b.dataset.tab === activeTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  }
  if (activeTab === 'characters') {
    showcase.resize(window.innerWidth, window.innerHeight);
  }
}

for (const b of document.querySelectorAll('.ov-tab')) {
  b.addEventListener('click', () => setTab(b.dataset.tab));
}

/* ---------- 初始化 ---------- */
buildClassicGrid();
skinui.setEquipped(equippedId);
skinui.select(selectedId, false);
renderDetail(selectedId);
showcase.open(selectedId);
showcase.resize(window.innerWidth, window.innerHeight);
if (/^#tab=classic$/i.test(location.hash)) setTab('classic');

/* ---------- 展示台交互 ---------- */
let dragX = 0;
let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
  if (activeTab !== 'characters') return;
  dragging = true;
  dragX = e.clientX;
  showcase.dragging = true;
  canvas.classList.add('grabbing');
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  showcase.turnBy((e.clientX - dragX) * 0.012);
  dragX = e.clientX;
});
const endDrag = () => {
  dragging = false;
  showcase.dragging = false;
  canvas.classList.remove('grabbing');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  if (activeTab !== 'characters') return;
  e.preventDefault();
  showcase.zoomBy(e.deltaY * 0.0012);
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeTab === 'classic') setTab('characters');
});
addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  showcase.resize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (activeTab === 'characters') {
    showcase.update(dt);
    showcase.render(dt);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
