import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Showcase } from './showcase.js';
import { SkinUI } from './skinui.js';
import { SKINS, getSkin } from './characters/skins.js';

/**
 * 原版 2.0 选皮肤界面的独立运行入口。
 * 复用 2.0 的 Showcase / SkinUI / 角色模型，去掉大厅、登录与世界渲染，
 * 只保留角色图鉴本身，便于直接挂在 art/ 下查看。
 */

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1);

let equippedId = SKINS[0].id;
try {
  const saved = localStorage.getItem('stickman.equippedSkin');
  if (saved && getSkin(saved)) equippedId = saved;
} catch (e) { /* storage unavailable */ }

const hashMatch = /^#skin=([a-z0-9_-]+)$/i.exec(location.hash);
const selectedId = hashMatch && getSkin(hashMatch[1]) ? hashMatch[1] : equippedId;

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
  onSelect: (id) => {
    showcase.select(id);
    skinui.select(id);
    history.replaceState(null, '', `#skin=${id}`);
  },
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
  onBack: () => { location.href = './index.html'; },
});

skinui.setEquipped(equippedId);
skinui.select(selectedId, false);
showcase.open(selectedId);
showcase.resize(window.innerWidth, window.innerHeight);

/* ---------- 展示台交互：拖动旋转 / 滚轮缩放 / Esc 返回 ---------- */
let dragX = 0;
let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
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
  e.preventDefault();
  showcase.zoomBy(e.deltaY * 0.0012);
}, { passive: false });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') location.href = './index.html';
});
addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  showcase.resize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  showcase.update(dt);
  showcase.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
