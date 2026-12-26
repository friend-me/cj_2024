import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Input } from './input.js';
import { World } from './world.js';
import { Showcase } from './showcase.js';
import { SkinUI } from './skinui.js';
import { OysterGame } from './oyster.js';
import { UI } from './ui.js';
import { systems } from './systems.js';
import { SKINS, getSkin } from './characters/skins.js';
import { auth } from './auth.js';
import { AuthUI } from './authui.js';
import { FastTravelUI } from './fasttravel.js';
import { CollectionUI } from './collection.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1);
// 生蚝小游戏画布的内部分辨率（宽高比 0.66，和 CSS 里一致）
const OYSTER_W = 960;
const OYSTER_H = 634;

/* ---------- app state ---------- */
const app = {
  screen: 'lobby', // 'lobby' | 'skin'
  equippedId: SKINS[0].id,
  selectedId: SKINS[0].id,
  paused: !isTouch,
  freeLook: false,
  authed: false, // 登录后才能操作
};
try {
  const saved = localStorage.getItem('stickman.equippedSkin');
  if (saved && getSkin(saved)) app.equippedId = saved;
} catch (e) {
  /* storage unavailable: keep the default skin */
}
app.selectedId = app.equippedId;

/* ---------- renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').querySelector('.load-text').textContent = '无法启动 WebGL：请换一个浏览器，或开启硬件加速后重试';
  document.querySelector('.spinner').style.display = 'none';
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

/** 收尾调色：轻微提升饱和与对比、加暖调和暗角，别把 UI 之外的画面压成灰片。 */
const AtmosphereShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.24 },
    uSaturation: { value: 1.07 },
    uContrast: { value: 1.035 },
    uWarm: { value: 0.008 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarm;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col.r += uWarm;
      col.b -= uWarm * 0.6;
      float v = 1.0 - smoothstep(0.26, 0.78, length(vUv - 0.5));
      col *= mix(1.0 - uVignette, 1.0, v);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

/* ---------- world + ui ---------- */
const input = new Input(canvas, { joyBase: $('joyBase'), joyKnob: $('joyKnob'), jumpBtn: $('btnJump'), actBtn: $('btnAct') });

// 生蚝小游戏先建好；world 之后接上
const oyster = new OysterGame($('oysterCanvas'), {
  onCatch: (r) => {
    ui.toast(r.msg);
    ui.setRp(systems.rp);
  },
  onEnd: () => input.clearPresses(), // 游戏里按过的键别带进大厅
});

const world = new World({ envTex, shadowSize: isTouch ? 1024 : 2048 });
world.setEquipped(app.equippedId);
world.oyster = oyster;

/* ---------- 大厅渲染管线 ----------
   之前大厅是直出 renderer.render，纯色几何体在 flat 光照下显得很“塑料”。
   现在走 MSAA 离屏目标 + 克制泛光 + 色调收尾；任何一步失败都退回直接渲染。 */
let worldComposer = null;
try {
  const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: isTouch ? 0 : 4, // 补回后处理会丢掉的多重采样抗锯齿
  });
  worldComposer = new EffectComposer(renderer, rt);
  worldComposer.setPixelRatio(renderer.getPixelRatio());
  worldComposer.setSize(window.innerWidth, window.innerHeight);
  worldComposer.addPass(new RenderPass(world.scene, world.camera));
  worldComposer.addPass(new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    isTouch ? 0.2 : 0.3, 0.55, 0.86,
  ));
  worldComposer.addPass(new OutputPass());
  worldComposer.addPass(new ShaderPass(AtmosphereShader));
} catch (e) {
  worldComposer = null;
}

const fade = $('fade');
const startOverlay = $('startOverlay');

const ui = new UI({
  onBuySeed: () => systems.buySeed(),
  onEat: eat,
  onSleep: sleep,
  onGoHome: (id) => world.enterRoom(id),
  onVisit: (id) => world.enterRoom(id),
});
world.ui = ui; // World 构造早于 UI 创建，这里补上引用
const fastTravel = new FastTravelUI({ onTravel: travelTo, getCurrent: () => world.zoneName() });
const collection = new CollectionUI();
ui.onTankChange = () => {
  if (world.area !== 'world') world.refreshTank(world.area); // 放生后生态管同步更新
};
ui.setRp(systems.rp);
ui.getEquippedColor = () => getSkin(app.equippedId).body;

/* ---------- 登录 / 注册 ---------- */
function updateProfileHud() {
  const p = auth.profile;
  $('hudUid').textContent = p ? `UID ${p.uid}` : '未登录';
  $('hudNick').textContent = p ? p.nickname : '';
  $('hudAvatar').textContent = p ? (p.nickname || '?').slice(0, 1) : '?';
}
ui.onProfile = updateProfileHud;
ui.onLogout = () => {
  app.authed = false;
  fastTravel.close();
  collection.close();
  startOverlay.classList.add('hidden');
  $('mobile').classList.add('hidden');
  authui.show('login');
};

const authui = new AuthUI({
  onSuccess: (profile) => {
    app.authed = true;
    updateProfileHud();
    ui.toast(profile ? `欢迎，${profile.nickname}！你的 UID 是 ${profile.uid}` : '欢迎回来');
    if (isTouch) {
      $('mobile').classList.remove('hidden');
      app.paused = false;
    } else {
      showStart(false);
    }
  },
});
$('btnProfile').addEventListener('click', () => { setTimePanel(false); ui.profile(); });

// CCF 收税提示
systems.onTax = () => {
  if (app.screen === 'lobby') ui.toast('CCF 扣走了 1 RP！（进入魔界每 2 秒收税）');
};

function eat(item) {
  if (systems.rp < item.cost) return `RP 不够啦，还差 ${Math.ceil(item.cost - systems.rp)} RP`;
  systems.rp -= item.cost;
  systems.save();
  if (['kfc', 'ren', 'yao', 'pc', 'pcPlatter', 'baozi', 'ghostCombo'].includes(item.id)) {
    world.speedBuff = Math.max(world.speedBuff, 20);
    return `${item.name} 真香！速度 +20%（20 秒）`;
  }
  if (item.id === 'shi') {
    world.slowBuff = 10;
    return '你居然真的吃了？！速度 -30%（10 秒）……';
  }
  if (item.id === 'yj') return '你敢喝一口……感觉整个人都阴间了';
  if (item.id === 'hao') return '蒜蓉生蚝，鲜掉眉毛';
  if (item.id === 'oj') return 'OJ 过后，神清气爽';
  if (item.id === 'corn') return '鸡鸭鹅围着你叫，快乐很简单';
  return `${item.name} 好吃！`;
}

function sleep(mode) {
  ui.closeModal();
  const collect = () => {
    const gain = systems.rate;
    if (gain > 0) {
      systems.rp += gain;
      systems.save();
      ui.toast(`睡了个好觉！宠物们帮你赚了 ${gain} RP`);
    } else {
      ui.toast('睡了个好觉！（生态管还是空的，去宠物店买点种子吧）');
    }
    ui.setRp(systems.rp);
  };
  if (mode === 'bed' || mode === 'deskNap') {
    fade.classList.add('show');
    setTimeout(() => {
      collect();
      fade.classList.remove('show');
    }, 900);
  } else if (mode === 'sofa') ui.toast('你在沙发上瘫了一会儿，充电完成');
  else if (mode === 'desk') ui.toast('学习了一会儿，头脑清醒多了');
  else if (mode === 'fruit') ui.toast('水果很甜，桌子擦得很干净');
}

/* ---------- skin screen（沿用展示台） ---------- */
let skinui; // showcase 通过它读取头像窗口位置
const showcase = new Showcase({ renderer, envTex, getPortraits: () => skinui.getPortraits() });
skinui = new SkinUI({
  onSelect: (id) => selectSkin(id),
  onLocked: () => skinui.toast('更多皮肤，敬请期待'),
  onEquip: equipSkin,
  onBack: closeSkins,
});
const skinScreen = $('skinScreen');

function transition(swap) {
  fade.classList.add('show');
  setTimeout(() => {
    swap();
    requestAnimationFrame(() => fade.classList.remove('show'));
  }, 330);
}

function enterSkinScreen() {
  if (ui.profileOpen) ui.closeProfile();
  app.screen = 'skin';
  input.touchEnabled = false;
  input.exitLock();
  input.releaseAll();
  input.clearPresses();
  $('hud').classList.add('hidden');
  $('mobile').classList.add('hidden');
  startOverlay.classList.add('hidden');
  setTimePanel(false);
  skinui.setEquipped(app.equippedId);
  skinui.select(app.selectedId, false);
  skinui.show();
  showcase.open(app.selectedId);
  showcase.resize(window.innerWidth, window.innerHeight);
}

function enterLobby() {
  app.screen = 'lobby';
  input.touchEnabled = true;
  input.clearPresses();
  skinui.hide();
  $('hud').classList.remove('hidden');
  if (isTouch) {
    $('mobile').classList.remove('hidden');
    app.paused = false;
  } else {
    showStart(true);
  }
  world.resize(window.innerWidth, window.innerHeight);
}

function openSkins() {
  if (app.screen === 'skin' || overlaysBusy() || !app.authed) return;
  transition(enterSkinScreen);
}

function closeSkins() {
  if (app.screen === 'lobby') return;
  transition(enterLobby);
}

function selectSkin(id) {
  if (!getSkin(id)) return;
  app.selectedId = id;
  showcase.select(id);
  skinui.select(id);
}

function equipSkin() {
  const id = app.selectedId;
  if (id === app.equippedId) {
    skinui.toast('这款皮肤已经在使用了');
    return;
  }
  app.equippedId = id;
  try {
    localStorage.setItem('stickman.equippedSkin', id);
  } catch (e) {
    /* session only */
  }
  world.setEquipped(id);
  skinui.setEquipped(id);
  showcase.flash();
  updateHud();
  skinui.toast(`已穿戴 · ${getSkin(id).name}`);
}

/* ---------- HUD + 输入 ---------- */

function updateHud() {
  const def = getSkin(app.equippedId);
  $('hudSkin').textContent = def.name;
  $('hudDot').style.background = def.body;
  $('hudAvatar').style.background = `radial-gradient(circle at 35% 30%, ${def.body}, rgba(8,13,24,0.92))`;
}

function showStart(again) {
  if (fastTravel.isOpen) fastTravel.close();
  if (collection.isOpen) collection.close();
  $('btnStartLabel').textContent = again ? '继续探索' : '进入世界';
  $('startTips').textContent = again ? '世界已暂停。调整好状态，随时继续你的故事。' : '调整视角，选择角色，然后继续你的故事。';
  startOverlay.classList.remove('hidden');
  app.paused = true;
}

/* ---------- 世界时间 ---------- */
const timePanel = $('timePanel');
const timeSlider = $('timeSlider');
const btnTime = $('btnTime');
const timeAuto = $('timeAuto');

function setTimePanel(open) {
  timePanel.classList.toggle('hidden', !open);
  btnTime.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function renderClock(s) {
  $('timeText').textContent = s.text;
  $('timePhase').textContent = s.period;
  $('timeBigText').textContent = s.text;
  $('timePeriodText').textContent = s.period;
  // 拖动中不回写滑块，免得自动流逝把 thumb 从手指底下抢走
  if (document.activeElement !== timeSlider) timeSlider.value = String(Math.round(s.hour * 60) % 1440);
  timeAuto.classList.toggle('on', s.auto);
  timeAuto.setAttribute('aria-pressed', s.auto ? 'true' : 'false');
}
world.clock.connect(renderClock);

btnTime.addEventListener('click', () => setTimePanel(timePanel.classList.contains('hidden')));
timeAuto.addEventListener('click', () => world.clock.toggleAuto());
timeSlider.addEventListener('input', () => {
  world.clock.setAuto(false); // 手动拖时间就停表，免得滑块和秒针打架
  world.clock.setHour(Number(timeSlider.value) / 60);
});
for (const b of document.querySelectorAll('.time-presets button')) {
  b.addEventListener('click', () => {
    world.clock.setAuto(false);
    world.clock.setHour(Number(b.dataset.hour));
  });
}
document.addEventListener('pointerdown', (e) => {
  if (timePanel.classList.contains('hidden')) return;
  if (e.target && e.target.closest && e.target.closest('.time-control')) return;
  setTimePanel(false);
});

$('btnSkins').addEventListener('click', openSkins);
$('btnStartSkins').addEventListener('click', openSkins);

/* ---------- 全图传送 & 收藏集 ---------- */
/** 传送界面确认后的落点执行；世界坐标由 travel-data.js 统一维护。 */
function travelTo(id) {
  if (!world.teleportTo(id)) return;
  startOverlay.classList.add('hidden');
  app.paused = false;
  input.clearPresses();
}

function overlaysBusy() {
  return ui.modalOpen || ui.profileOpen || oyster.active || fastTravel.isOpen || collection.isOpen;
}

function openTravel() {
  if (app.screen !== 'lobby' || !app.authed || ui.modalOpen || ui.profileOpen || oyster.active) return;
  if (collection.isOpen) collection.close();
  setTimePanel(false);
  fastTravel.open();
}
function openCollection() {
  if (app.screen !== 'lobby' || !app.authed || ui.modalOpen || ui.profileOpen || oyster.active) return;
  if (fastTravel.isOpen) fastTravel.close();
  setTimePanel(false);
  collection.open();
}
$('btnTeleport').addEventListener('click', openTravel);
$('btnStartTeleport').addEventListener('click', openTravel);
$('btnCollection').addEventListener('click', openCollection);
$('btnStartCollection').addEventListener('click', openCollection);

$('btnStart').addEventListener('click', () => {
  startOverlay.classList.add('hidden');
  app.paused = false;
});

// 2.5D 视角：不再用指针锁定 / 鼠标看视角。鼠标完全解放，只用于点 UI 和（皮肤界面）拖动。
// 相机固定俯角跟随角色，方向键/WASD 相对屏幕移动。
input.onLockChange = null;

input.onKeyDown = (e) => {
  if (!app.authed) return; // 登录页输入框里的按键不触发游戏快捷键
  if (e.code === 'Escape' && !timePanel.classList.contains('hidden')) {
    setTimePanel(false);
    return;
  }
  // 全屏界面优先吃掉 Esc，避免一次按键顺带把游戏也暂停了
  if (e.code === 'Escape' && (fastTravel.isOpen || collection.isOpen)) {
    fastTravel.close();
    collection.close();
    return;
  }
  if (e.code === 'KeyT') {
    if (app.screen === 'lobby' && !overlaysBusy()) {
      setTimePanel(timePanel.classList.contains('hidden'));
    }
    return;
  }
  if (e.code === 'KeyM') {
    if (app.screen === 'lobby' && app.authed && !oyster.active) {
      if (fastTravel.isOpen) fastTravel.close();
      else if (!ui.modalOpen && !ui.profileOpen) openTravel();
    }
    return;
  }
  if (e.code === 'KeyC') {
    if (app.screen === 'lobby' && app.authed && !oyster.active) {
      if (collection.isOpen) collection.close();
      else if (!ui.modalOpen && !ui.profileOpen) openCollection();
    }
    return;
  }
  if (e.code === 'KeyK' || e.code === 'Tab' || e.code === 'KeyB') {
    if (app.screen === 'skin') closeSkins();
    else openSkins();
  } else if (e.code === 'Escape') {
    if (ui.profileOpen) {
      ui.closeProfile();
    } else if (oyster.active) {
      oyster.close();
      input.clearPresses();
      $('oysterWrap').classList.add('hidden');
    } else if (ui.modalOpen) {
      ui.closeModal();
    } else if (app.screen === 'skin') {
      closeSkins();
    } else if (app.screen === 'lobby') {
      if (app.paused) {
        startOverlay.classList.add('hidden');
        app.paused = false;
      } else {
        showStart(true);
      }
    }
  } else if (e.code === 'Space' && oyster.active) {
    oyster.press();
  }
};

// 生蚝小游戏：画布点击 = 发射
$('oysterCanvas').addEventListener('pointerdown', () => {
  if (oyster.active) oyster.press();
});
// 提前退出小游戏（手机上没有 Esc）
$('oysterClose').addEventListener('click', () => {
  if (!oyster.active) return;
  oyster.close();
  input.clearPresses();
  $('oysterWrap').classList.add('hidden');
});

// 展示台拖动 / 缩放（皮肤界面）；大厅时按住鼠标拖 canvas 转视角（蛋仔派对式）
let dragId = null;
let dragX = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (app.screen === 'skin') {
    dragId = e.pointerId;
    dragX = e.clientX;
    showcase.dragging = true;
    canvas.classList.add('grabbing');
  } else if (app.screen === 'lobby' && !isTouch && app.authed && !overlaysBusy()) {
    // 按住鼠标拖动转视角：不锁定指针，松开即停
    input.dragLook = true;
    canvas.classList.add('grabbing');
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (app.screen === 'skin' && e.pointerId === dragId) {
    showcase.turnBy((e.clientX - dragX) * 0.012);
    dragX = e.clientX;
  }
});
const endDrag = (e) => {
  if (e.pointerId === dragId) {
    dragId = null;
    showcase.dragging = false;
  }
  input.dragLook = false;
  canvas.classList.remove('grabbing');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
// 鼠标离开窗口也要停 dragLook，不然视角一直转
window.addEventListener('pointerup', () => { input.dragLook = false; canvas.classList.remove('grabbing'); });
canvas.addEventListener('wheel', (e) => {
  if (app.screen !== 'skin') return;
  e.preventDefault();
  showcase.zoomBy(e.deltaY * 0.0012);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('button');
  if (b) b.blur();
});

/* ---------- resize + 主循环 ---------- */

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
  renderer.setSize(w, h);
  if (worldComposer) {
    worldComposer.setPixelRatio(renderer.getPixelRatio());
    worldComposer.setSize(w, h);
  }
  world.resize(w, h);
  showcase.resize(w, h);
  // 生蚝画布用固定内部分辨率（CSS 负责适配屏幕）。以前按 getBoundingClientRect 量，
  // 而 #oysterWrap 常年 display:none，量出来是 0×0，小游戏就画不出来。
  const oc = $('oysterCanvas');
  if (oc.width !== OYSTER_W || oc.height !== OYSTER_H) {
    oc.width = OYSTER_W;
    oc.height = OYSTER_H;
  }
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let firstFrame = true;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  if (app.screen === 'lobby') {
    input.touchEnabled = true;
    if (!timePanel.classList.contains('hidden') && overlaysBusy()) setTimePanel(false);
    if (oyster.active) {
      // 小游戏期间世界暂停；清掉期间攒下的输入，回去不会突然跳一下
      input.consumeJump();
      input.consumeLook();
      input.consumePress('KeyE');
      oyster.update(dt);
      oyster.draw();
      $('oysterWrap').classList.remove('hidden');
    } else {
      $('oysterWrap').classList.add('hidden');
      const paused = app.paused || overlaysBusy() || !app.authed;
      world.update(dt, input, { active: !paused });
      if (worldComposer) worldComposer.render(dt);
      else renderer.render(world.scene, world.camera);
    }
  } else {
    showcase.update(dt);
    showcase.render(dt);
  }

  if (firstFrame) {
    firstFrame = false;
    loading.classList.add('done');
  }
}

const loading = $('loading');

/* ---------- go ---------- */
updateHud();
app.authed = !!auth.profile;
updateProfileHud();
if (!app.authed) {
  // 先登录：3D 世界在后面照常渲染，登录卡片浮在上面
  startOverlay.classList.add('hidden');
  app.paused = true;
  authui.show('login');
} else if (isTouch) {
  $('mobile').classList.remove('hidden');
  startOverlay.classList.add('hidden');
} else {
  showStart(false);
}

const deep = /#skin(?:=([a-z]+))?/.exec(window.location.hash);
if (deep) {
  if (deep[1] && getSkin(deep[1])) app.selectedId = deep[1];
  enterSkinScreen();
}

requestAnimationFrame(frame);

// 关页面前把还没落盘的 RP 存一次
addEventListener('pagehide', () => systems.save());

// Debug hooks for automated checks. Only exposed on a local dev machine; the public
// build has no console shortcuts to the world / save data.
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
if (isLocal) {
  // rAF is throttled to zero in background tabs, so automated checks pump frames by
  // hand and read the pixels straight off the canvas (same task => buffer intact)
  window.__zPump = (steps = 1, dt = 1 / 30) => {
    for (let i = 0; i < steps; i++) frame(last + (i + 1) * dt * 1000);
    return true;
  };
  window.__zShot = () => canvas.toDataURL('image/jpeg', 0.85);
  window.__zDebug = { world, systems, ui, oyster, auth };
}
