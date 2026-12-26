import * as THREE from 'three';
import { Stickman } from './characters/rig.js';
import { SKINS, IDLE_STATE } from './characters/skins.js';
import { systems, PET_INFO, OYSTER_COST } from './systems.js';
import { Critter, birdMesh, melonMesh, oysterMesh } from './creatures.js';
import { toonMat, canvasTexture, roundRect, makeSky, labelSprite, dotTexture, rng, clamp, damp, lerp, wrapAngle, TAU } from './util.js';
import { WorldClock } from './time.js';
import { SHOP_GOODS } from './shop.js';
import { getTravelSpot } from './travel-data.js';

/**
 * The open world: 广场 (center) / 步行街·人间 (north) / 居民小区+湖 (south) /
 * 仙境 (west) / 魔界·CCF领地 (east). Home interiors live on a floor at y=60.
 */

const WALK = 3.6;
const RUN = 6.3;
const JUMP_V = 6.6;
const GRAVITY = 18;
const SENS = 0.0023;
const ROOM_Y = 60;
const BOUND = { x: 84, z: 104 }; // z 放宽到 104，给步行街后方的试炼场留地方
const CAM_PAD = 0.35; // 相机碰撞时把墙体盒向外扩，避免第三视角贴脸穿墙看到外面
const SKILLS = {
  slash: { id: 'slash', name: '挥砍', cd: 0.45, dmg: 25, range: 3.2, angle: 1.1, aoe: false },
  quake: { id: 'quake', name: '震地', cd: 2.4, dmg: 55, range: 5.0, aoe: true },
};

const HOMES = [
  { id: 'qzl', name: 'RP狂魔', x: -16, z: -30, side: -1, color: 0x3a56d6, accent: '#ffc53d' },
  { id: 'hyz', name: '修正者', x: -16, z: -44, side: -1, color: 0xd97a3a, accent: '#6ea4ff' },
  { id: 'czy', name: '撕裂者', x: 16, z: -30, side: 1, color: 0x3c6ed8, accent: '#ffe3a0' },
  { id: 'tsq', name: '人体拆卸者', x: 16, z: -44, side: 1, color: 0x8d3a46, accent: '#ff5a66' },
];

const _v = new THREE.Vector3();
const _t = new THREE.Vector3();
const _m4 = new THREE.Matrix4();

/** 24 小时天色关键帧；魔界会在普通昼夜之上再覆盖一层紫黑夜色。 */
const DAY = { top: new THREE.Color('#4f93ea'), horizon: new THREE.Color('#dcecfb'), fog: new THREE.Color(0xcfe6f7) };
const NIGHT = { top: new THREE.Color('#080a18'), horizon: new THREE.Color('#2a1038'), fog: new THREE.Color('#1b1030') };
const MAGIC_SUN = new THREE.Color('#b9a5ff');
const DAY_GROUND = new THREE.Color('#e8dcc4');
const NIGHT_GROUND = new THREE.Color('#171d30');
const BULB_DAY = new THREE.Color('#7c8496');
const BULB_NIGHT = new THREE.Color('#ffd28a');
const MOON_COLOR = new THREE.Color('#cfdcff');
const TIME_KEYS = [
  { h: 0, top: '#060a18', horizon: '#131b35', fog: '#10182b', sun: '#a9c7ff', sunlight: 0.22, ambient: 0.5, night: 1, power: 0.18 },
  { h: 5, top: '#283553', horizon: '#b87679', fog: '#8c737d', sun: '#ffaf83', sunlight: 0.65, ambient: 0.75, night: 0.75, power: 0.65 },
  { h: 7, top: '#63a4e5', horizon: '#f4cf9e', fog: '#d5dcd7', sun: '#fff0cf', sunlight: 2.2, ambient: 1.35, night: 0.15, power: 1.1 },
  { h: 12, top: '#4f93ea', horizon: '#dcecfb', fog: '#cfe6f7', sun: '#fff6dc', sunlight: 3.0, ambient: 1.5, night: 0, power: 1.2 },
  { h: 17, top: '#5c8fd2', horizon: '#f6bd8a', fog: '#d8b99b', sun: '#ffd0a0', sunlight: 2.0, ambient: 1.25, night: 0.15, power: 1.0 },
  { h: 19, top: '#202b51', horizon: '#c87878', fog: '#796879', sun: '#ff9d83', sunlight: 0.55, ambient: 0.7, night: 0.65, power: 0.55 },
  { h: 22, top: '#080d22', horizon: '#1b2542', fog: '#151d32', sun: '#a9c7ff', sunlight: 0.24, ambient: 0.5, night: 1, power: 0.18 },
  { h: 24, top: '#060a18', horizon: '#131b35', fog: '#10182b', sun: '#a9c7ff', sunlight: 0.22, ambient: 0.5, night: 1, power: 0.18 },
].map((k) => ({ ...k, top: new THREE.Color(k.top), horizon: new THREE.Color(k.horizon), fog: new THREE.Color(k.fog), sun: new THREE.Color(k.sun) }));
const _skyTop = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _skyFog = new THREE.Color();
const _skySun = new THREE.Color();

function css(c) {
  return '#' + c.getHexString();
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const _paint = new Map();
function paint(color) {
  let m = _paint.get(color);
  if (!m) {
    m = toonMat(color);
    _paint.set(color, m);
  }
  return m;
}

function signTexture(name, accent = '#48dbfb') {
  return canvasTexture(512, 136, (ctx, w, h) => {
    ctx.fillStyle = '#141a2c';
    roundRect(ctx, 0, 0, w, h, 20);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    roundRect(ctx, 5, 5, w - 10, h - 10, 16);
    ctx.stroke();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#eef6ff';
    ctx.font = '700 72px "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, w / 2, h / 2 + 4);
  });
}

function pavingTexture(base, grout, cells = 4) {
  const r = rng(hash(base + grout));
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, w, h);
    const s = w / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const bx = x * s + 2;
        const by = y * s + 2;
        const bw = s - 4;
        const bh = s - 4;
        ctx.fillStyle = css(new THREE.Color(base).multiplyScalar(0.9 + r() * 0.18));
        ctx.fillRect(bx, by, bw, bh);
        // 顶边高光 + 底边阴影：给平铺地砖一点厚度
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(bx, by, bw, 1.5);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(bx, by + bh - 2, bw, 2);
        // 磨损斑驳
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.02 + r() * 0.04})` : `rgba(0,0,0,${0.02 + r() * 0.04})`;
          ctx.beginPath();
          ctx.ellipse(bx + r() * bw, by + r() * bh, 1 + r() * 7, 1 + r() * 4, r() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(0,0,0,${r() * 0.025})`;
      ctx.fillRect(r() * w, r() * h, 1, 1);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** 草地不再是纯色平面：色斑 + 短草笔触，靠重复纹理铺满远景而不堆几何体。 */
function grassTexture(base = '#c5dcae') {
  const r = rng(hash(base));
  const c = new THREE.Color(base);
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = css(c.clone().multiplyScalar(0.86 + r() * 0.26));
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 6 + r() * 22, 4 + r() * 12, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 700; i++) {
      const x = r() * w;
      const y = r() * h;
      ctx.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.11)' : 'rgba(30,60,30,0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 2, y - 1 - r() * 3);
      ctx.stroke();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  tex.anisotropy = 4;
  return tex;
}

const M = {
  glass: new THREE.MeshStandardMaterial({ color: 0x9cc8e6, roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.38, depthWrite: false, emissive: 0xffc978, emissiveIntensity: 0 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x6b7787, roughness: 0.4, metalness: 0.7 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x39424f, roughness: 0.35, metalness: 0.8 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x9a744e, roughness: 0.7 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.5, metalness: 0.3 }),
  bulb: new THREE.MeshBasicMaterial({ color: 0xfff2d0 }),
  water: new THREE.MeshStandardMaterial({ color: 0x3f8fd4, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.82 }),
  lava: new THREE.MeshBasicMaterial({ color: 0xff5a1f, toneMapped: false }),
  rust: new THREE.MeshStandardMaterial({ color: 0x7d6455, roughness: 0.9 }),
};

function shadows(obj) {
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.transparent;
      o.receiveShadow = true;
    }
  });
}

/** Shape of the little product sitting on a shop shelf. */
function productGeometry(shape) {
  switch (shape) {
    case 'box': return new THREE.BoxGeometry(0.5, 0.5, 0.5);
    case 'cone': return new THREE.ConeGeometry(0.34, 0.7, 14);
    case 'cylinder': return new THREE.CylinderGeometry(0.28, 0.28, 0.62, 14);
    case 'torus': return new THREE.TorusGeometry(0.3, 0.11, 10, 20);
    case 'octa': return new THREE.OctahedronGeometry(0.42);
    default: return new THREE.SphereGeometry(0.34, 16, 12);
  }
}

function rayBox(o, d, b) {
  let tmin = 0;
  let tmax = Infinity;
  const axes = [[o.x, d.x, b.minX, b.maxX], [o.y, d.y, 0, b.h], [o.z, d.z, b.minZ, b.maxZ]];
  for (const [ov, dv, mn, mx] of axes) {
    if (Math.abs(dv) < 1e-8) {
      if (ov < mn || ov > mx) return null;
      continue;
    }
    let t1 = (mn - ov) / dv;
    let t2 = (mx - ov) / dv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

export class World {
  constructor({ envTex, ui, shadowSize = 2048 }) {
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.scene.environment = envTex;
    this.scene.fog = new THREE.Fog(DAY.fog.getHex(), 70, 330);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
    this.circles = []; // round props the player bumps into
    this.walls = []; // solid AABBs the player is pushed out of
    this.viewBoxes = []; // AABBs that block the camera
    this.interactables = []; // { x, y, z, r, area, label, action }
    this.mobs = [];
    this.critters = [];
    this.birds = [];
    this.clouds = [];
    this.rooms = {}; // roomId -> { x, z, spawn }
    this.zone = '';
    this.equippedId = SKINS[0].id;
    this.area = 'world';
    this.groundY = 0;
    this.swimming = false;
    this.speedBuff = 0;
    this.slowBuff = 0;
    this.studyT = 0;
    this.mobCd = 0;
    this.critterRespawn = [];
    this.time = 0;
    this.clock = new WorldClock();
    this.nightLights = [];
    this.fairyLights = [];
    this.fairyGlowMaterials = [];
    this.fairyFloaters = [];
    this.fairyLanterns = [];
    this.shopDisplays = [];
    this.shopInteriors = [];
    this.nightFactor = 0;
    this.sunOffset = new THREE.Vector3(14, 38, 10);
    this.magicMix = 0; // 0 = 普通昼夜, 1 = 魔界的紫黑夜色
    this.skillCd = {}; // 技能冷却剩余秒数
    this.skillFx = []; // 技能特效（扩散环）
    this.floaters = []; // 伤害飘字
    this.dummies = []; // 试炼场稻草人
    this.atkT = 0; // 攻击动作残留时间，用于覆盖角色手臂姿势

    this.player = { x: 0, y: 0, z: 8, vx: 0, vy: 0, vz: 0, yaw: Math.PI, grounded: true, coyote: 0, buffer: 0 };
    this.yaw = Math.PI;
    this.pitch = 0.62; // 蛋仔派对式：默认俯角，可按住鼠标拖动微调
    this.dist = 5.6;
    this.distTarget = 5.6;
    this.camT = new THREE.Vector3(0, 1.25, 8);

    this.buildLights(shadowSize);
    this.sky = makeSky({ top: DAY.top.getHex(), horizon: DAY.horizon.getHex(), sunDir: new THREE.Vector3(0.42, 0.78, 0.36).normalize(), sunColor: '#fff6dc', sunPower: 1.2, radius: 400 });
    this.scene.add(this.sky);
    this.buildGround();
    this.buildPlaza();
    this.buildStreet();
    this.buildEstate();
    this.buildLake();
    this.buildFairy();
    this.buildMagic();
    this.buildTrial();
    this.buildRooms();
    this.buildActors();
    this.applyDayNight(); // 按存档时间初始化天色，别等第一帧才跳变
  }

  buildLights(shadowSize) {
    this.shadowSize = shadowSize;
    this.sun = new THREE.DirectionalLight(0xfff3df, 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const sc = this.sun.shadow.camera;
    sc.left = -20;
    sc.right = 20;
    sc.top = 20;
    sc.bottom = -20;
    sc.near = 1;
    sc.far = 100;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0xe8dcc4, 1.5);
    this.scene.add(this.hemi);
  }

  /**
   * 24 小时天色：在关键帧之间插值天空 / 雾 / 太阳方位 / 环境光 / 街灯，
   * 最后再叠一层魔界的紫黑夜色（CCF 的地盘永远没有白天）。
   */
  applyDayNight() {
    const hour = this.clock.hour;
    let i = 0;
    while (i < TIME_KEYS.length - 2 && hour >= TIME_KEYS[i + 1].h) i++;
    const a = TIME_KEYS[i];
    const b = TIME_KEYS[i + 1];
    const t = clamp((hour - a.h) / (b.h - a.h), 0, 1);
    _skyTop.copy(a.top).lerp(b.top, t);
    _skyHorizon.copy(a.horizon).lerp(b.horizon, t);
    _skyFog.copy(a.fog).lerp(b.fog, t);
    _skySun.copy(a.sun).lerp(b.sun, t);
    let sunlight = lerp(a.sunlight, b.sunlight, t);
    let ambient = lerp(a.ambient, b.ambient, t);
    let night = lerp(a.night, b.night, t);
    let power = lerp(a.power, b.power, t);

    // 太阳 6 点东升、12 点当顶、18 点西落；夜里把天球上的光盘换成月亮。
    const ang = ((hour - 6) / 24) * TAU;
    const sd = _v.set(-Math.cos(ang), Math.sin(ang), 0.35).normalize();
    this.sunOffset.copy(sd).multiplyScalar(46);
    this.sunOffset.y = Math.max(14, this.sunOffset.y);
    const isMoon = sd.y < 0;
    _t.copy(sd);
    if (isMoon) _t.negate();

    const m = this.magicMix;
    _skyTop.lerp(NIGHT.top, m);
    _skyHorizon.lerp(NIGHT.horizon, m);
    _skyFog.lerp(NIGHT.fog, m);
    _skySun.lerp(MAGIC_SUN, m);
    sunlight = lerp(sunlight, 0.85, m);
    ambient = lerp(ambient, 0.85, m);
    night = lerp(night, 1, m);
    power = lerp(power, 0.12, m);

    const u = this.sky.material.uniforms;
    u.top.value.copy(_skyTop);
    u.horizon.value.copy(_skyHorizon);
    u.bottom.value.copy(_skyHorizon);
    u.sunDir.value.copy(_t);
    u.sunColor.value.copy(isMoon ? MOON_COLOR : _skySun);
    u.sunPower.value = isMoon ? lerp(0.42, 0.12, m) : power;

    this.scene.fog.color.copy(_skyFog);
    this.scene.fog.near = lerp(70, 45, night);
    this.scene.fog.far = lerp(330, 210, night);
    this.sun.intensity = sunlight;
    this.sun.color.copy(_skySun);
    this.hemi.intensity = ambient;
    this.hemi.color.copy(_skyHorizon);
    this.hemi.groundColor.copy(DAY_GROUND).lerp(NIGHT_GROUND, night);

    // 街灯与橱窗：白天暗着，入夜暖起来
    M.bulb.color.copy(BULB_DAY).lerp(BULB_NIGHT, night);
    M.glass.emissiveIntensity = 0.04 + night * 0.72;
    for (const l of this.nightLights) l.intensity = night * 7;
    for (const l of this.fairyLights) l.intensity = l.userData.baseIntensity * (0.18 + night * 0.82);
    for (const m of this.fairyGlowMaterials) {
      m.emissiveIntensity = lerp(m.userData.dayGlow, m.userData.nightGlow, night);
    }
    this.nightFactor = night;
  }

  /* ================= ground & zones ================= */

  buildGround() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), toonMat(0xffffff, { map: grassTexture() }));
    grass.receiveShadow = true;
    this.scene.add(grass);

    const patch = (color, x, z, w, d, map = null) => {
      const m = map ? toonMat(0xffffff, { map }) : paint(color);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
      p.position.set(x, 0.02, z);
      p.receiveShadow = true;
      this.scene.add(p);
      return p;
    };
    const street = pavingTexture('#4a5568', '#3d4757');
    street.repeat.set(6, 13);
    patch(0, 0, 49, 27, 52, street); // 步行街：从广场北缘开始，不和圆形广场重叠（否则两块地面会闪面）
    const estate = pavingTexture('#e8dfc8', '#d9d0b8');
    estate.repeat.set(8, 8);
    patch(0, 0, -36, 54, 40, estate); // 居民小区
    patch(0xa8d8b0, -48, 0, 62, 56); // 仙境
    patch(0x4a3a34, 48, 0, 62, 56); // 魔界
    patch(0xe8d8a8, 0, -58, 60, 12); // 湖滩
    this.buildGroundDetail();
  }

  /** 地面铺装细节与远景轮廓：纯装饰，不注册任何碰撞体。 */
  buildGroundDetail() {
    // 广场同心环 + 放射状接缝
    const mark = new THREE.MeshBasicMaterial({ color: 0xf1e6cd, transparent: true, opacity: 0.42, depthWrite: false });
    for (const r of [5.2, 10.6, 13.2]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.16, 64).rotateX(-Math.PI / 2), mark);
      ring.position.y = 0.075;
      this.scene.add(ring);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 3.2).rotateX(-Math.PI / 2), mark);
      line.position.set(Math.cos(a) * 11.9, 0.075, Math.sin(a) * 11.9);
      line.rotation.y = -a;
      this.scene.add(line);
    }
    // 步行街引导虚线与双侧路缘
    const road = new THREE.MeshBasicMaterial({ color: 0xe9e2cd, transparent: true, opacity: 0.38, depthWrite: false });
    for (let i = 0; i < 9; i++) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.4).rotateX(-Math.PI / 2), road);
      dash.position.set(0, 0.035, 30 + i * 5.2);
      this.scene.add(dash);
    }
    for (const sx of [-12.9, 12.9]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 52), paint(0x8b95a4));
      curb.position.set(sx, 0.07, 49);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }
    // 远景林线：边界之外的低多边形轮廓，只用来填地平线，不参与碰撞
    const rnd = rng(909);
    const N = 96;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1.0, 5, 5), paint(0x6f7d68), N);
    const canopies = new THREE.InstancedMesh(new THREE.ConeGeometry(3.4, 8, 6), paint(0x7fa87c), N);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const rr = 125 + rnd() * 40;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const s = 0.8 + rnd() * 1.3;
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.set(s, s, s);
      dummy.position.set(x, 2.5 * s, z);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 9 * s, z);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, canopies);
  }

  buildPlaza() {
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(14, 48).rotateX(-Math.PI / 2), paint(0xd9d3c7));
    plaza.position.y = 0.06;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // 广场北口的牌坊 + 游戏标题
    const archMat = paint(0x2a3046);
    for (const px of [-12.5, 12.5]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 5.6, 0.8), archMat);
      pillar.position.set(px, 2.8, 23);
      this.scene.add(pillar);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.8, 0.08), new THREE.MeshBasicMaterial({ color: 0x48dbfb, toneMapped: false }));
      glow.position.set(px, 2.8, 22.55);
      this.scene.add(glow);
      this.circles.push({ x: px, z: 23, r: 0.6, h: 5 });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(25.8, 0.7, 0.6), archMat);
    beam.position.set(0, 5.75, 23);
    this.scene.add(beam);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 2.4),
      new THREE.MeshBasicMaterial({ map: canvasTexture(1024, 224, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.font = '900 132px "STXingkai", "KaiTi", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = '#feca57';
        ctx.shadowBlur = 26;
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText('冲奖王朝：2024', w / 2, h / 2 + 6);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fffbe6';
        ctx.fillText('冲奖王朝：2024', w / 2, h / 2 + 6);
      }), transparent: true, toneMapped: false }),
    );
    title.position.set(0, 5.75, 22.66);
    title.rotation.y = Math.PI; // 朝向广场
    this.scene.add(title);
    shadows(beam);

    // 喷泉
    const f = new THREE.Group();
    f.position.set(0, 0, 0);
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.5, 28), paint(0xbfb8a8));
    tier1.position.y = 0.25;
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 24), paint(0xb2ab9c));
    tier2.position.y = 0.8;
    const water = new THREE.Mesh(new THREE.CircleGeometry(2.4, 28).rotateX(-Math.PI / 2), M.water);
    water.position.y = 0.52;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.6, 12), paint(0xb2ab9c));
    pillar.position.y = 1.6;
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), M.water);
    top.position.y = 2.5;
    f.add(tier1, tier2, water, pillar, top);
    shadows(f);
    this.scene.add(f);
    this.circles.push({ x: 0, z: 0, r: 2.9, h: 2 });

    for (const [i, [x, z]] of [[-6, 5], [6, 5], [-6, -5], [6, -5]].entries()) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8), M.metal);
      pole.position.set(x, 1.7, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), M.bulb);
      bulb.position.set(x, 3.5, z);
      this.scene.add(pole, bulb);
      if (i < 2) {
        const glow = new THREE.PointLight(0xffd28a, 0, 9, 2);
        glow.position.set(x, 3.45, z);
        this.scene.add(glow);
        this.nightLights.push(glow);
      }
      this.circles.push({ x, z, r: 0.2, h: 3 });
    }
    for (const [x, z, ry] of [[-9, 8, 0.6], [9, 8, -0.6], [-9, -8, -0.6]]) {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.5), M.wood);
      seat.position.set(x, 0.45, z);
      seat.rotation.y = ry;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.06), M.wood);
      back.position.set(x - Math.sin(ry) * 0.22, 0.75, z - Math.cos(ry) * 0.22);
      back.rotation.y = ry;
      this.scene.add(seat, back);
      this.circles.push({ x, z, r: 0.8, h: 0.6 });
    }
    // 花坛
    for (const [x, z] of [[-11, 0], [11, 0]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.4, 16), paint(0xc9b8a0));
      pot.position.set(x, 0.2, z);
      const flowers = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 10), paint(0xe56b7c));
      flowers.position.set(x, 0.62, z);
      this.scene.add(pot, flowers);
      this.circles.push({ x, z, r: 1.3, h: 0.7 });
    }
  }

  /* ================= 步行街（北） ================= */

  /**
   * 空心店铺：四面墙 + 门洞 + 玻璃橱窗 + 店内地台 + 实体商品货架。
   * 走近货架按 E 直接买，不再弹商店窗口。
   */
  makeShop(side, z, name, color, accent, w = 8, h = 6, d = 7) {
    const fx = side * 13.5;            // 朝街的门面 x
    const bx = fx + side * d;           // 背墙 x
    const cx = (fx + bx) / 2;
    const ac = new THREE.Color(accent);
    const goods = SHOP_GOODS[name] || [];

    // 地台（步行街铺装只到 |x| = 13.5，店内需要自己的地板）
    const floor = new THREE.Mesh(new THREE.BoxGeometry(d - 0.28, 0.12, w - 0.28), paint(0xe9dfc9));
    floor.position.set(cx, 0.06, z);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const addWall = (x, zz, sx, sz, low, full, glassAbove) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(sx, low, sz), paint(color));
      base.position.set(x, low / 2, zz);
      this.scene.add(base);
      shadows(base);
      if (glassAbove && full > low + 0.15) {
        const gh = full - low - 0.06;
        // 长的那一维贴满墙，厚的那一维保持薄玻璃
        const gx = sx > 0.5 ? sx * 0.96 : 0.1;
        const gz = sz > 0.5 ? sz * 0.96 : 0.1;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(gx, gh, gz), M.glass);
        glass.position.set(x, low + gh / 2, zz);
        this.scene.add(glass);
      }
      const bb = { minX: x - sx / 2, maxX: x + sx / 2, minZ: zz - sz / 2, maxZ: zz + sz / 2 };
      this.walls.push(bb);
      // viewBox 加高到至少 3.8，配合相机碰撞的 CAM_PAD，避免俯视角越过矮墙看到店外
      this.viewBoxes.push({ ...bb, h: Math.max(low + 1.0, 3.8), shopId: name });
    };

    // 背墙：整面实心，作为货架背景
    addWall(bx - side * 0.12, z, 0.24, w, h, h, false);
    // 两侧墙：下半截矮墙 + 上半截玻璃，俯视角能看见店内
    for (const sz of [z - w / 2 + 0.12, z + w / 2 - 0.12]) {
      addWall(cx, sz, d, 0.24, 1.5, h, true);
    }
    // 门面：中间留 2.2 宽的门洞，两侧同样是矮墙 + 玻璃
    const halfDoor = 1.1;
    for (const [z0, z1] of [[z - w / 2, z - halfDoor], [z + halfDoor, z + w / 2]]) {
      if (z1 - z0 < 0.2) continue;
      addWall(fx - side * 0.12, (z0 + z1) / 2, 0.24, z1 - z0, 1.3, h, true);
    }
    // 门框（不挡路）
    for (const dz of [-halfDoor, halfDoor]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.8, 0.12), M.metal);
      post.position.set(fx - side * 0.12, 1.4, z + dz);
      this.scene.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, halfDoor * 2), M.metal);
    lintel.position.set(fx - side * 0.12, 2.8, z);
    this.scene.add(lintel);

    // 雨棚 + 招牌
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.16, w + 0.5), paint(ac.getHex()));
    awning.position.set(fx - side * 0.42, h, z);
    this.scene.add(awning);
    shadows(awning);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.25, w * 0.7), M.dark);
    board.position.set(fx - side * 0.16, h - 0.82, z);
    this.scene.add(board);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.62, 1.05), new THREE.MeshBasicMaterial({ map: signTexture(name, accent), toneMapped: false }));
    sign.position.set(fx - side * 0.25, h - 0.82, z);
    sign.rotation.y = -side * Math.PI / 2;
    this.scene.add(sign);
    // 门面灯：夜里和街灯一起亮
    const shopLamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, w * 0.5), M.bulb);
    shopLamp.position.set(fx - side * 0.3, h - 0.22, z);
    this.scene.add(shopLamp);

    this.shopInteriors.push({ name, minX: Math.min(fx, bx) + 0.35, maxX: Math.max(fx, bx) - 0.35, minZ: z - w / 2 + 0.3, maxZ: z + w / 2 - 0.3 });

    // 实体货架：沿 z 最多 3 列，超过就往后墙方向再排一行
    const cols = Math.min(3, goods.length);
    goods.forEach((g, idx) => {
      const row = Math.floor(idx / 3);
      const col = idx % 3;
      const x = bx - side * (1.35 + row * 1.85);
      const zz = cols <= 1 ? z : z - ((cols - 1) * 2.35) / 2 + col * 2.35;
      const stand = new THREE.Group();
      stand.position.set(x, 0, zz);

      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.95), M.wood);
      pedestal.position.y = 0.35;
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.09, 1.08), paint(ac.getHex()));
      top.position.y = 0.745;
      stand.add(pedestal, top);
      shadows(stand);

      const product = new THREE.Mesh(productGeometry(g.shape), new THREE.MeshStandardMaterial({ color: g.color, emissive: g.color, emissiveIntensity: 0.3, roughness: 0.45, metalness: 0.12 }));
      product.position.y = 1.2;
      stand.add(product);
      this.scene.add(stand);

      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ac, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
      ring.position.set(x, 0.13, zz);
      this.scene.add(ring);
      const tag = labelSprite(g.cost ? `${g.name} · ${g.cost} RP` : g.name, { accent, width: 2.5 });
      tag.position.set(x, 2.12, zz);
      this.scene.add(tag);

      const display = { goods: g, product, ring, tag, pulse: 0, baseY: 1.2 };
      this.shopDisplays.push(display);
      this.circles.push({ x, z: zz, r: 0.6, h: 0.85 });
      this.interactables.push({
        x, z: zz, r: 1.85, area: 'world',
        label: () => (g.cost ? `购买 ${g.name} · ${g.cost} RP` : `查看 ${g.name}`),
        sub: g.desc,
        action: () => this.buyDisplay(display),
      });
    });
    return { fx, bx, cx, z, w, h, d, name };
  }

  /** 在货架旁按 E：直接走已有的经济逻辑，配一条轻量反馈，不打开任何窗口。 */
  buyDisplay(display) {
    const g = display.goods;
    display.pulse = 1;
    if (g.effect === 'info') {
      this.ui.toast(g.desc);
      return;
    }
    if (g.effect === 'oyster') {
      this.startOyster();
      return;
    }
    if (g.effect === 'seed') {
      const r = this.ui.onBuySeed();
      this.ui.toast(r.msg);
      this.ui.setRp(systems.rp);
      return;
    }
    const msg = this.ui.onEat({ id: g.id, cost: g.cost, name: g.name });
    this.ui.toast(msg);
    this.ui.setRp(systems.rp);
  }

  buildStreet() {
    // 路灯
    for (let z = 16; z <= 64; z += 12) {
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 8), M.metal);
        pole.position.set(side * 12, 2.1, z);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), M.bulb);
        head.position.set(side * 11.6, 4.2, z);
        this.scene.add(pole, head);
        // 只给一部分路灯配真实点光源，避免夜里几十盏灯一起拖慢渲染
        if (z === 16 || z === 40 || z === 64) {
          const glow = new THREE.PointLight(0xffd28a, 0, 10, 2);
          glow.position.set(side * 11.6, 4.15, z);
          this.scene.add(glow);
          this.nightLights.push(glow);
        }
        this.circles.push({ x: side * 12, z, r: 0.2, h: 3 });
      }
    }

    this.makeShop(-1, 18, '宠物店', 0x5a6cd8, '#8fe06a', 8, 5.6, 7);
    this.makeShop(-1, 30, '电脑刺身', 0x3a4a6a, '#48dbfb', 8, 6.5, 7);
    this.makeShop(-1, 42, '鸡鸭鹅', 0x6a5a48, '#f7dc6f', 8, 5, 7);
    this.makeShop(-1, 54, '便利店', 0x4a6a5a, '#7fd6a0');
    this.makeShop(1, 18, '鬼包子', 0x7a3a4a, '#ff9ff3', 8, 6.5, 7);
    this.makeShop(1, 30, '码力特色小吃', 0x8a5a2a, '#feca57', 10, 5.5, 8);
    this.makeShop(1, 44, '潮玩数码', 0x4a5a6a, '#48dbfb');
    this.makeShop(1, 56, '便利店', 0x3a4a5a, '#7fd6a0');

    // 鬼包子旁边的外挂楼梯：顺着台阶走到二楼平台，就是码力王国自习室
    for (let i = 0; i < 12; i++) {
      const hStep = 0.3 * (i + 1);
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.46, hStep, 1.2), M.metal);
      step.position.set(14.4 + (i + 0.5) * 0.46, hStep / 2, 23.5);
      this.scene.add(step);
      shadows(step);
    }
    const landing = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.24, 0.9), M.metal);
    landing.position.set(18.5, 3.48, 22.45);
    this.scene.add(landing);
    shadows(landing);
    const railMat = M.iron;
    for (const [rx0, ry0] of [[14.6, 1.2], [17.2, 2.9], [19.9, 4.4]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), railMat);
      post.position.set(rx0, ry0, 24.08);
      this.scene.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.06, 0.06), railMat);
    rail.position.set(17.25, 3.25, 24.08);
    rail.rotation.z = Math.atan2(3.3, 5.4);
    this.scene.add(rail);
    const door2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.14), M.dark);
    door2.position.set(18.3, 4.75, 22.06);
    this.scene.add(door2);
    const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.95), new THREE.MeshBasicMaterial({ map: signTexture('二楼 · 码力王国自习室', '#48dbfb'), toneMapped: false }));
    sign2.position.set(18.3, 6.25, 22.08);
    this.scene.add(sign2);
    this.interactables.push({
      x: 18.3,
      y: 3.6,
      z: 22.5,
      r: 1.3,
      area: 'world',
      label: '进入 码力王国自习室',
      action: () => this.enterRoom('study'),
    });

    // 鸡鸭鹅围栏
    const penZ = 42;
    const penX = -22;
    for (const [x0, z0, x1, z1] of [[penX - 4, penZ - 4, penX + 2, penZ - 4], [penX - 4, penZ + 4, penX + 2, penZ + 4], [penX - 4, penZ - 4, penX - 4, penZ + 4]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, x1 - x0), 0.7, Math.max(0.1, z1 - z0)), M.wood);
      rail.position.set((x0 + x1) / 2, 0.5, (z0 + z1) / 2);
      this.scene.add(rail);
    }
    for (const kind of ['chicken', 'duck', 'goose']) {
      const b = birdMesh(kind);
      b.position.set(penX - 3 + Math.random() * 4, 0, penZ - 2.5 + Math.random() * 5);
      this.scene.add(b);
      this.birds.push({ mesh: b, kind, t: Math.random() * 10, home: b.position.clone() });
    }

    // 废墟（尽头）——中央留出通往试炼场的开口，别把路堵死
    const rnd = rng(7);
    for (let i = 0; i < 26; i++) {
      const rx = (rnd() - 0.5) * 24;
      if (Math.abs(rx) < 3.6) continue; // 让出试炼场入口
      const w = 1 + rnd() * 3;
      const h2 = 0.5 + rnd() * 2.2;
      const rubble = new THREE.Mesh(new THREE.BoxGeometry(w, h2, 1 + rnd() * 2), paint(rnd() < 0.5 ? 0x8a8a86 : 0x6e6a66));
      rubble.position.set(rx, h2 / 2, 64 + rnd() * 8);
      rubble.rotation.y = (rnd() - 0.5) * 1.2;
      rubble.rotation.z = (rnd() - 0.5) * 0.3;
      this.scene.add(rubble);
      shadows(rubble);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: signTexture('前方废墟 · 禁止深入', '#ff6b6b'), toneMapped: false }));
    sign.position.set(0, 1.8, 65.5);
    this.scene.add(sign);
    this.streetWall = { minX: -13.5, maxX: 13.5, z: 66 };
  }

  /* ================= 居民小区（南） ================= */

  makeHome(h) {
    const { x, z, side, color, name } = h;
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 5.6), paint(color));
    base.position.set(x, 1.6, z);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 4), paint(0xd8d0c0));
    roof.position.set(x, 4.3, z);
    roof.rotation.y = Math.PI / 4;
    const doorX = x + side * 2.85;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.9, 1.0), M.wood);
    door.position.set(doorX, 1.0, z);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 1.3), M.glass);
    win.position.set(doorX + side * 0.05, 2.3, z);
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 1.6), paint(0xcfc8b8));
    step.position.set(doorX + side * 0.45, 0.08, z);
    g.add(base, roof, door, win, step);
    shadows(g);
    this.scene.add(g);

    const label = labelSprite(`${name}家`, { accent: h.accent, width: 2.6 });
    label.position.set(x, 5.8, z);
    this.scene.add(label);

    this.viewBoxes.push({ minX: Math.min(x - 2.8, x + 2.8), maxX: Math.max(x - 2.8, x + 2.8), minZ: z - 2.8, maxZ: z + 2.8, h: 4.2 });
    this.circles.push({ x, z, r: 2.9, h: 3 });
    const isOwn = () => this.equippedId === h.id;
    this.interactables.push({
      x: doorX + side * 1.1,
      z,
      r: 1.8,
      area: 'world',
      label: () => (isOwn() ? `回家（${name}的家）` : `串门（${name}家）`),
      action: () => this.ui.homeDoor(h.id, name, isOwn()),
    });
    h.doorX = doorX;
    h.doorZ = z;
  }

  buildEstate() {
    // 围墙 + 铁门
    const wallMat = paint(0xd8d0c0);
    const addWall = (x0, z0, x1, z1, h2 = 1.3) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.4, Math.abs(x1 - x0)), h2, Math.max(0.4, Math.abs(z1 - z0))), wallMat);
      w.position.set((x0 + x1) / 2, h2 / 2, (z0 + z1) / 2);
      this.scene.add(w);
      const bb = { minX: Math.min(x0, x1) - 0.3, maxX: Math.max(x0, x1) + 0.3, minZ: Math.min(z0, z1) - 0.3, maxZ: Math.max(z0, z1) + 0.3 };
      this.walls.push(bb);
      this.viewBoxes.push({ ...bb, h: h2 + 1.2 }); // 小区围墙也挡镜头
    };
    addWall(-26, -18, -3, -18);
    addWall(3, -18, 26, -18);
    addWall(-26, -18, -26, -54);
    addWall(26, -18, 26, -54);
    // 南墙留一道通往湖畔的小门，否则小区被封死、湖边和码头都走不到
    addWall(-26, -54, -6, -54);
    addWall(6, -54, 26, -54);
    for (const px of [-6.6, 6.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 1.1), paint(0xc9c0ad));
      post.position.set(px, 1.2, -54);
      this.scene.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), paint(0xd8d0c0));
      cap.position.set(px, 2.5, -54);
      this.scene.add(cap);
      shadows(post);
      this.circles.push({ x: px, z: -54, r: 0.7, h: 2.4 });
    }
    const lakeGate = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('湖畔 · 可游泳', '#7fd6ff'), toneMapped: false }));
    lakeGate.position.set(0, 2.4, -54.7);
    lakeGate.rotation.y = Math.PI;
    this.scene.add(lakeGate);
    for (const px of [-3.6, 3.6]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.6, 0.7), paint(0xc0b8a8));
      pillar.position.set(px, 1.3, -18);
      this.scene.add(pillar);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), M.bulb);
      lamp.position.set(px, 2.75, -18);
      this.scene.add(lamp);
    }
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('居民小区', '#feca57'), toneMapped: false }));
    bar.position.set(0, 2.8, -18);
    this.scene.add(bar);

    for (const h of HOMES) this.makeHome(h);
    // 小区里的小树和长椅
    const rnd = rng(31);
    for (let i = 0; i < 10; i++) {
      const x = -22 + rnd() * 44;
      const z = -22 - rnd() * 28;
      if (Math.abs(x) < 6 || HOMES.some((h) => Math.hypot(h.x - x, h.z - z) < 6)) continue;
      this.makeTree(x, z, 0.8 + rnd() * 0.4, 0x8ecf88);
    }
    for (const [x, z] of [[-6, -26], [6, -26], [-6, -50], [6, -50]]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.5), M.wood);
      bench.position.set(x, 0.45, z);
      this.scene.add(bench);
      this.circles.push({ x, z, r: 0.7, h: 0.6 });
    }
    // 小区南门外就是湖；码头上的钓台另有一个「抓生蚝」入口（见 buildLake）
    this.interactables.push({
      x: 0,
      z: -55.2,
      r: 2.2,
      area: 'world',
      label: '跳进湖里游泳',
      action: () => this.ui.toast('往湖中心走就会游泳，别游过浮标'),
    });
  }

  /* ================= 湖（小区后面） ================= */

  buildLake() {
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(26, 13, 1).rotateX(-Math.PI / 2), M.water);
    water.position.set(0, 0.05, -70);
    this.scene.add(water);
    const sand = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.15, 48).scale(27, 14, 1).rotateX(-Math.PI / 2), paint(0xe8d8a8));
    sand.position.set(0, 0.04, -70);
    this.scene.add(sand);

    // 码头
    const pier = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.9), M.wood);
      plank.position.set(0, 0.5, -58 - i * 0.95);
      pier.add(plank);
      if (i % 2 === 0) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 6), M.wood);
        leg.position.set(0.6, 0.05, -58 - i * 0.95);
        const leg2 = leg.clone();
        leg2.position.x = -0.6;
        pier.add(leg, leg2);
      }
    }
    this.scene.add(pier);
    this.interactables.push({
      x: 0,
      z: -64.4,
      r: 1.6,
      area: 'world',
      label: () => `抓生蚝（${OYSTER_COST} RP / 场）`,
      action: () => this.startOyster(),
    });
    // 远处警示浮标
    for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
      const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), paint(0xe5534b));
      buoy.position.set(Math.sin(a) * 23.5, 0.15, -70 + Math.cos(a) * 11.5);
      this.scene.add(buoy);
    }
  }

  /* ================= 仙境（西） ================= */

  makeTree(x, z, s, leaf = 0x79bf74) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.9, 8), paint(0x8a6a4a));
    trunk.position.set(x, 0.95, z);
    const blob = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), paint(leaf));
    blob.position.set(x, 2.5, z);
    blob.scale.set(1.2, 1.05, 1.2);
    g.add(trunk, blob);
    shadows(g);
    this.scene.add(g);
    this.circles.push({ x, z, r: 0.3 * s, h: 2.5 });
    return g;
  }

  buildFairy() {
    const rnd = rng(55);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const glowMat = (color, emissive, dayGlow, nightGlow, opts = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: dayGlow, roughness: 0.5, ...opts });
      m.userData.dayGlow = dayGlow;
      m.userData.nightGlow = nightGlow;
      this.fairyGlowMaterials.push(m);
      return m;
    };
    const branch = (a, b, r, material) => {
      const dir = b.clone().sub(a);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r, dir.length(), 8), material);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      return mesh;
    };

    // 一条真正的游径贯穿入口、相思树和瀑布，不再让玩家在随机球树之间找路。
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-25, 0, 0), new THREE.Vector3(-34, 0, -1.5),
      new THREE.Vector3(-43, 0, 4.6), new THREE.Vector3(-52, 0, 5.8),
      new THREE.Vector3(-60, 0, 5.2), new THREE.Vector3(-66, 0, 7.8),
    ]);
    const pathPoints = path.getPoints(44);
    const stoneGeo = new THREE.CylinderGeometry(1, 1.06, 0.1, 9);
    const stones = new THREE.InstancedMesh(stoneGeo, paint(0xe5e0d5), pathPoints.length);
    for (let i = 0; i < pathPoints.length; i++) {
      const p = pathPoints[i];
      dummy.position.set(p.x, 0.09, p.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.set(0.55 + rnd() * 0.34, 1, 0.42 + rnd() * 0.24);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      stones.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xd9cde5 : i % 3 === 1 ? 0xe8e2d4 : 0xcfe2d7));
    }
    stones.instanceColor.needsUpdate = true;
    stones.receiveShadow = true;
    this.scene.add(stones);
    const nearPath = (x, z, d = 2.5) => pathPoints.some((p) => Math.hypot(p.x - x, p.z - z) < d);

    // 入口：白石藤蔓月门，作为从广场进入仙境的视觉过渡。
    const gate = new THREE.Group();
    const gateCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-27.5, 0.25, -3.4), new THREE.Vector3(-27.5, 3.8, -2.7),
      new THREE.Vector3(-27.5, 5.4, 0), new THREE.Vector3(-27.5, 3.8, 2.7),
      new THREE.Vector3(-27.5, 0.25, 3.4),
    ]);
    const arch = new THREE.Mesh(new THREE.TubeGeometry(gateCurve, 56, 0.18, 9, false), paint(0xd8d2e4));
    gate.add(arch);
    for (const z of [-3.4, 3.4]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.55, 10), paint(0xb8b2c5));
      base.position.set(-27.5, 0.28, z);
      gate.add(base);
      this.circles.push({ x: -27.5, z, r: 0.58, h: 1 });
    }
    const blossomGeo = new THREE.SphereGeometry(0.15, 9, 7);
    for (let i = 0; i < 18; i++) {
      const p = gateCurve.getPoint((i + 0.5) / 18);
      const blossom = new THREE.Mesh(blossomGeo, paint(i % 3 === 0 ? 0xffc3dd : i % 3 === 1 ? 0xcab6f2 : 0xa7dfd2));
      blossom.position.copy(p);
      blossom.position.x += (rnd() - 0.5) * 0.35;
      blossom.scale.setScalar(0.8 + rnd() * 0.7);
      gate.add(blossom);
    }
    shadows(gate);
    this.scene.add(gate);
    const gateLabel = labelSprite('仙境 · 云栖谷', { accent: '#d9b8ff', width: 3.5 });
    gateLabel.position.set(-27.5, 6.15, 0);
    this.scene.add(gateLabel);

    // 多层次树林：每棵树由独立树干和三团不同高度的树冠组成，实例化控制 draw call。
    const clearForTree = (x, z) => Math.hypot(x + 52, z) > 7 && Math.hypot(x + 66, z - 2) > 7.5 && !nearPath(x, z, 2.8);
    const groves = [];
    for (const [x, z] of [[-36, -15], [-44, -19], [-55, -18], [-65, -15], [-68, 15], [-58, 19], [-45, 18], [-35, 14], [-67, -8], [-63, 20], [-38, -10], [-60, -10]]) {
      if (clearForTree(x, z)) groves.push({ x, z, s: 0.9 + rnd() * 0.45 });
    }
    for (let tries = 0; groves.length < 22 && tries < 120; tries++) {
      const x = -70 + rnd() * 41;
      const z = -22 + rnd() * 44;
      if (clearForTree(x, z) && groves.every((g) => Math.hypot(g.x - x, g.z - z) > 3.8)) groves.push({ x, z, s: 0.75 + rnd() * 0.65 });
    }
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.23, 2.2, 7), paint(0x806a63), groves.length);
    const crowns = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), paint(0xffffff), groves.length * 3);
    const groveColors = [0x82c9a0, 0x9ed6b0, 0xe9a9c7, 0xc3afe1, 0x87c8bd];
    for (let i = 0; i < groves.length; i++) {
      const g = groves[i];
      dummy.position.set(g.x, 1.1 * g.s, g.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(g.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      const base = new THREE.Color(groveColors[Math.floor(rnd() * groveColors.length)]);
      for (let j = 0; j < 3; j++) {
        const a = j * TAU / 3 + rnd() * 0.35;
        dummy.position.set(g.x + Math.cos(a) * 0.55 * g.s, (2.45 + (j === 2 ? 0.6 : 0)) * g.s, g.z + Math.sin(a) * 0.55 * g.s);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set((1.0 + rnd() * 0.25) * g.s, (0.78 + rnd() * 0.18) * g.s, (0.95 + rnd() * 0.25) * g.s);
        dummy.updateMatrix();
        const k = i * 3 + j;
        crowns.setMatrixAt(k, dummy.matrix);
        crowns.setColorAt(k, base.clone().multiplyScalar(0.9 + rnd() * 0.18));
      }
      this.circles.push({ x: g.x, z: g.z, r: 0.27 * g.s, h: 2.5 * g.s });
    }
    crowns.instanceColor.needsUpdate = true;
    shadows(trunks);
    shadows(crowns);
    this.scene.add(trunks, crowns);

    // 相思树：裸露根系、分枝、重叠树冠和垂挂灵灯，主干与许愿点保持原位。
    const tree = new THREE.Group();
    tree.position.set(-52, 0, 0);
    const bark = paint(0x806394);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 1.25, 7.2, 13), bark);
    trunk.position.y = 3.6;
    tree.add(trunk);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      tree.add(branch(new THREE.Vector3(Math.cos(a) * 0.35, 0.55, Math.sin(a) * 0.35), new THREE.Vector3(Math.cos(a) * 2.35, 0.12, Math.sin(a) * 2.35), 0.28, bark));
    }
    const glowColors = [0xf4a8cb, 0xf6c79f, 0xbca8e8, 0x91d7cf, 0xf0d78a, 0xd49fd9];
    const canopyMats = glowColors.map((c) => glowMat(c, c, 0.18, 0.68, { roughness: 0.72 }));
    const canopyGeo = new THREE.SphereGeometry(1, 18, 12);
    this.acaiBlobs = [];
    for (let i = 0; i < 18; i++) {
      const a = i * TAU / 18;
      const r = 2.0 + (i % 3) * 0.72;
      const y = 7.1 + (i % 4) * 0.48;
      const end = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      if (i % 2 === 0) tree.add(branch(new THREE.Vector3(Math.cos(a) * 0.3, 4.7, Math.sin(a) * 0.3), end, 0.25, bark));
      const blob = new THREE.Mesh(canopyGeo, canopyMats[i % canopyMats.length]);
      blob.position.copy(end);
      blob.scale.set(1.45 + rnd() * 0.55, 1.05 + rnd() * 0.42, 1.4 + rnd() * 0.55);
      blob.userData.baseY = y;
      blob.userData.phase = i * 0.73;
      tree.add(blob);
      this.acaiBlobs.push(blob);
    }
    const vineMat = paint(0x568f78);
    const lanternMat = glowMat(0xffe3a4, 0xffbf62, 0.7, 2.0, { roughness: 0.25 });
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9 + 0.2;
      const vine = new THREE.Group();
      vine.position.set(Math.cos(a) * 2.8, 7.15 + (i % 2) * 0.45, Math.sin(a) * 2.8);
      const len = 1.15 + rnd() * 1.25;
      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 5), vineMat);
      thread.position.y = -len / 2;
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), lanternMat);
      lamp.position.y = -len;
      vine.add(thread, lamp);
      tree.add(vine);
      this.fairyLanterns.push({ g: vine, phase: i * 0.8 });
    }
    shadows(tree);
    this.scene.add(tree);
    this.circles.push({ x: -52, z: 0, r: 1.5, h: 7 });
    const dais = new THREE.Mesh(new THREE.RingGeometry(1.65, 4.35, 52).rotateX(-Math.PI / 2), paint(0xcfc4d9));
    dais.position.set(-52, 0.045, 0);
    this.scene.add(dais);
    for (const x of [-54, -50]) {
      const light = new THREE.PointLight(0xffc6dd, 0, 13, 2);
      light.position.set(x, 5.2, 0);
      light.userData.baseIntensity = 16;
      this.scene.add(light);
      this.fairyLights.push(light);
    }
    const label = labelSprite('相思树 · 心愿仍会发光', { accent: '#ffb4dc', width: 3.8 });
    label.position.set(-52, 11.25, 0);
    this.scene.add(label);
    this.interactables.push({
      x: -52, z: 2.2, r: 2.2, area: 'world', label: '在相思树下许愿',
      action: () => {
        this.ui.toast('灵灯轻轻晃了一下……愿望已经被云栖谷记住了');
        this.speedBuff = Math.max(this.speedBuff, 8);
      },
    });

    // 花境、草丛与发光蘑菇全部实例化，密度提升但不给显卡办加班派对。
    const flowerSpots = [];
    for (let tries = 0; flowerSpots.length < 170 && tries < 700; tries++) {
      const x = -70 + rnd() * 42;
      const z = -23 + rnd() * 46;
      if (Math.hypot(x + 52, z) < 4.5 || Math.hypot(x + 66, z - 2) < 6.4 || nearPath(x, z, 1.15)) continue;
      flowerSpots.push({ x, z, s: 0.7 + rnd() * 0.8 });
    }
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.025, 0.3, 5), paint(0x5b9c71), flowerSpots.length);
    const heads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.11, 0), paint(0xffffff), flowerSpots.length);
    const flowerColors = [0xffb4d1, 0xd0b4f0, 0xffdc8f, 0x99dfcf, 0xf6f0ff];
    for (let i = 0; i < flowerSpots.length; i++) {
      const f = flowerSpots[i];
      dummy.position.set(f.x, 0.15 * f.s, f.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.36 * f.s;
      dummy.rotation.set(rnd() * 0.25, rnd() * TAU, rnd() * 0.25);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
      heads.setColorAt(i, new THREE.Color(flowerColors[i % flowerColors.length]));
    }
    heads.instanceColor.needsUpdate = true;
    this.scene.add(stems, heads);
    const grassSpots = [];
    for (let tries = 0; grassSpots.length < 110 && tries < 500; tries++) {
      const x = -70 + rnd() * 42;
      const z = -23 + rnd() * 46;
      if (Math.hypot(x + 52, z) < 4.4 || Math.hypot(x + 66, z - 2) < 6.4 || nearPath(x, z, 0.9)) continue;
      grassSpots.push({ x, z });
    }
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.48, 3), paint(0x70ae83), grassSpots.length);
    for (let i = 0; i < grassSpots.length; i++) {
      const { x, z } = grassSpots[i];
      dummy.position.set(x, 0.22, z);
      dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.2);
      dummy.scale.set(0.7 + rnd(), 0.7 + rnd() * 0.8, 0.7 + rnd());
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(grass);
    const mushroomCount = 24;
    const mushroomStems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.065, 0.3, 7), paint(0xe7dded), mushroomCount);
    const mushroomCaps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 7), glowMat(0xc6a4ef, 0x8756c5, 0.35, 1.3), mushroomCount);
    for (let i = 0; i < mushroomCount; i++) {
      const a = rnd() * TAU;
      const r = 4.8 + rnd() * 4.2;
      const x = -52 + Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const s = 0.65 + rnd() * 0.8;
      dummy.position.set(x, 0.15 * s, z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mushroomStems.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.33 * s;
      dummy.scale.set(s, s * 0.48, s);
      dummy.updateMatrix();
      mushroomCaps.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(mushroomStems, mushroomCaps);

    // 岩壁改成不规则多面岩；瀑布朝向谷内，并带流动纹理、浅潭、涟漪与水雾。
    const cliff = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 13; i++) {
      const h = 4.1 + rnd() * 2.4;
      const rock = new THREE.Mesh(rockGeo, paint(i % 3 === 0 ? 0x7f8796 : i % 3 === 1 ? 0x9396a7 : 0x777f8c));
      rock.position.set(-74 + (rnd() - 0.5) * 0.8, h * 0.65, -23 + i * 3.8);
      rock.scale.set(2.3 + rnd() * 0.8, h, 2.3 + rnd() * 0.8);
      rock.rotation.set(rnd() * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.22);
      cliff.add(rock);
      if (i % 2 === 0) {
        const moss = new THREE.Mesh(rockGeo, paint(0x759b87));
        moss.position.set(rock.position.x + 0.3, h * 1.35, rock.position.z);
        moss.scale.set(1.7, 0.55, 1.8);
        cliff.add(moss);
      }
    }
    shadows(cliff);
    this.scene.add(cliff);
    this.walls.push({ minX: -75, maxX: -71.5, minZ: -23, maxZ: 23 });
    this.viewBoxes.push({ minX: -75, maxX: -71.5, minZ: -23, maxZ: 23, h: 9 }); // 仙境岩壁挡镜头
    const waterTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#75c9d3';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(230,255,255,0.34)';
      ctx.lineWidth = 3;
      for (let y = 12; y < h; y += 24) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.08 + y) * 5);
        ctx.stroke();
      }
    });
    waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.repeat.set(2, 2);
    const pondMat = new THREE.MeshStandardMaterial({ color: 0x9de7e2, map: waterTex, roughness: 0.2, metalness: 0.15, transparent: true, opacity: 0.84, emissive: 0x246b80, emissiveIntensity: 0.16 });
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 64).scale(6.1, 4.6, 1).rotateX(-Math.PI / 2), pondMat);
    pond.position.set(-66, 0.08, 2);
    this.scene.add(pond);
    this.fairyPond = pond;
    const shore = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.1, 64).scale(6.1, 4.6, 1).rotateX(-Math.PI / 2), paint(0xb9c9b1));
    shore.position.set(-66, 0.055, 2);
    this.scene.add(shore);
    const fallTex = canvasTexture(128, 512, (ctx, w, h) => {
      ctx.fillStyle = '#a4dfea';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 34; i++) {
        const x = rnd() * w;
        ctx.strokeStyle = `rgba(255,255,255,${0.18 + rnd() * 0.5})`;
        ctx.lineWidth = 1 + rnd() * 5;
        ctx.beginPath();
        ctx.moveTo(x, -20);
        ctx.bezierCurveTo(x + 10, h * 0.3, x - 8, h * 0.7, x + 4, h + 20);
        ctx.stroke();
      }
    });
    fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
    const fallMat = new THREE.MeshBasicMaterial({ color: 0xd8f7ff, map: fallTex, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
    const falls = new THREE.Mesh(new THREE.PlaneGeometry(7, 9), fallMat);
    falls.rotation.y = Math.PI / 2;
    falls.position.set(-71.05, 4.45, 2);
    const fallsBack = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 9.3), fallMat.clone());
    fallsBack.material.opacity = 0.36;
    fallsBack.rotation.y = Math.PI / 2;
    fallsBack.position.set(-71.18, 4.55, 2);
    this.scene.add(fallsBack, falls);
    this.waterfall = falls;
    this.waterfallLayers = [falls, fallsBack];
    this.fairyRipples = [];
    for (let i = 0; i < 3; i++) {
      const ripple = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe5ffff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
      ripple.position.set(-68.9, 0.13 + i * 0.003, 2);
      ripple.userData.phase = i / 3;
      this.scene.add(ripple);
      this.fairyRipples.push(ripple);
    }
    const crystalMat = glowMat(0xa7eff0, 0x48cfe0, 0.45, 1.8, { roughness: 0.2, metalness: 0.2 });
    this.fairyCrystals = [];
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), crystalMat);
      crystal.position.set(-66 + Math.cos(a) * 6.3, 0.55, 2 + Math.sin(a) * 4.8);
      crystal.scale.set(0.65, 1.3 + rnd(), 0.65);
      crystal.userData.baseY = crystal.position.y;
      crystal.userData.phase = i;
      this.scene.add(crystal);
      this.fairyCrystals.push(crystal);
    }

    // 远处浮岛补出纵向空间，近处云雾与萤光提供动态层次。
    for (const [i, [x, y, z, r]] of [[-65, 12, -19, 2.3], [-57, 15, 21, 2.8], [-75, 17, -8, 2.0]].entries()) {
      const island = new THREE.Group();
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r, 3.6, 7), paint(0x7e8293));
      rock.rotation.z = Math.PI;
      rock.position.y = -1.5;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r, 0.35, 7), paint(0x8fc5a2));
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
      gem.position.y = 1.05;
      island.add(rock, top, gem);
      island.position.set(x, y, z);
      shadows(island);
      this.scene.add(island);
      this.fairyFloaters.push({ g: island, baseY: y, phase: i * 1.7 });
    }
    this.clouds = [];
    const mistMat = new THREE.SpriteMaterial({ map: dotTexture(), color: 0xe7f4ff, transparent: true, opacity: 0.14, depthWrite: false });
    for (let i = 0; i < 20; i++) {
      const cloud = new THREE.Sprite(mistMat);
      const high = i < 8;
      cloud.position.set(-72 + rnd() * 44, high ? 8 + rnd() * 6 : 0.55 + rnd() * 0.65, high ? -23 + rnd() * 46 : (i % 2 ? -1 : 1) * (15 + rnd() * 8));
      cloud.scale.set(high ? 9 + rnd() * 5 : 6 + rnd() * 4, high ? 3 + rnd() * 2 : 1.3 + rnd(), 1);
      cloud.userData.baseX = cloud.position.x;
      cloud.userData.baseY = cloud.position.y;
      cloud.userData.phase = rnd() * TAU;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
    const N = 180;
    const pos = new Float32Array(N * 3);
    const colors = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -70 + rnd() * 40;
      pos[i * 3 + 1] = 0.4 + rnd() * 9;
      pos[i * 3 + 2] = -21 + rnd() * 42;
      const c = new THREE.Color(i % 3 === 0 ? 0xffd2ec : i % 3 === 1 ? 0xffedac : 0xb6fff1);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.fairyPtBase = pos.slice();
    this.fairyPts = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTexture(), color: 0xffffff, vertexColors: true, size: 0.2, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.fairyPts);

    // 随机刷新的瓜球/生蚝
    const spawnCritter = () => {
      const kind = Math.random() < 0.7 ? 'melon' : 'oyster';
      const tier = Math.random() < 0.55 ? 0 : Math.random() < 0.75 ? 1 : 2;
      const x = -68 + Math.random() * 40;
      const z = -16 + Math.random() * 32;
      const c = new Critter(kind, tier, x, z, (Math.random() * 1e9) | 0);
      this.scene.add(c.mesh);
      this.critters.push(c);
    };
    for (let i = 0; i < 4; i++) spawnCritter();
    this.spawnCritter = spawnCritter;
    this.fairyBounds = { x0: -70, x1: -30, z0: -18, z1: 18, r: 9 };
  }

  /* ================= 魔界（东） ================= */

  buildMagic() {
    const rnd = rng(77);
    // 岩浆边界
    const lavaStrip = (x, z, w, d) => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M.lava);
      l.position.set(x, 0.06, z);
      this.scene.add(l);
      const light = new THREE.PointLight(0xff5a1f, 60, 26, 2);
      light.position.set(x, 1.6, z);
      this.scene.add(light);
    };
    lavaStrip(48, 27.5, 60, 5);
    lavaStrip(48, -27.5, 60, 5);
    lavaStrip(78.5, 0, 5, 60);
    // 起点避开步行街店铺的后墙（店铺最深的背墙在 x=21.5），否则店内会被这堵墙推出去
    this.walls.push({ minX: 21.6, maxX: 76, minZ: 24.6, maxZ: 30.4 });
    this.walls.push({ minX: 21.6, maxX: 76, minZ: -30.4, maxZ: -24.6 });
    this.walls.push({ minX: 75.6, maxX: 81.4, minZ: -30, maxZ: 30 });
    // 魔界边界墙也挡第三视角镜头
    this.viewBoxes.push({ minX: 21.6, maxX: 76, minZ: 24.6, maxZ: 30.4, h: 6 });
    this.viewBoxes.push({ minX: 21.6, maxX: 76, minZ: -30.4, maxZ: -24.6, h: 6 });
    this.viewBoxes.push({ minX: 75.6, maxX: 81.4, minZ: -30, maxZ: 30, h: 6 });

    // 能量水晶
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.6), new THREE.MeshStandardMaterial({ color: 0x8fe0ff, emissive: 0x3ab0ff, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.92 }));
    crystal.position.set(58, 3.4, 0);
    this.scene.add(crystal);
    this.crystal = crystal;
    const cLight = new THREE.PointLight(0x4ab8ff, 120, 30, 2);
    cLight.position.set(58, 3.6, 0);
    this.scene.add(cLight);
    const cLabel = labelSprite('能量水晶', { accent: '#8fe0ff', width: 2.4 });
    cLabel.position.set(58, 7.2, 0);
    this.scene.add(cLabel);
    this.circles.push({ x: 58, z: 0, r: 3, h: 6 });

    // CCF 研发基地
    const base = new THREE.Group();
    const bBody = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8), paint(0x2a2d38));
    bBody.position.set(44, 3, -16);
    const bAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5, 6), M.metal);
    bAnt.position.set(47, 8.5, -18);
    base.add(bBody, bAnt);
    const bSign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({ map: signTexture('CCF 研发基地', '#ff5a5a'), toneMapped: false }));
    bSign.position.set(44, 4.6, -11.9);
    base.add(bSign);
    shadows(base);
    this.scene.add(base);
    this.viewBoxes.push({ minX: 39, maxX: 49, minZ: -20, maxZ: -12, h: 6 });
    this.circles.push({ x: 44, z: -16, r: 5.4, h: 6 });

    // CCF 城堡
    const castle = new THREE.Group();
    const keep = new THREE.Mesh(new THREE.BoxGeometry(9, 11, 9), paint(0x26262e));
    keep.position.set(44, 5.5, 16);
    castle.add(keep);
    for (const [tx, tz] of [[39.5, 11.5], [48.5, 11.5], [39.5, 20.5], [48.5, 20.5]]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 13, 10), paint(0x2c2c34));
      tower.position.set(tx, 6.5, tz);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2, 3, 10), paint(0x8a1f2a));
      cone.position.set(tx, 14.5, tz);
      castle.add(tower, cone);
    }
    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4, 0.6), paint(0x1a1a20));
    gate.position.set(44, 2, 11.4);
    castle.add(gate);
    const cSign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ map: signTexture('CCF 城堡 · 禁止闯入', '#ff5a5a'), toneMapped: false }));
    cSign.position.set(44, 5.4, 11);
    castle.add(cSign);
    shadows(castle);
    this.scene.add(castle);
    this.viewBoxes.push({ minX: 39, maxX: 49, minZ: 11.5, maxZ: 20.5, h: 11 });
    this.circles.push({ x: 44, z: 16, r: 6.2, h: 11 });

    // 小怪：GESP 1~8 级 + CSP 精英
    const addMob = (kind, level, x, z) => {
      const elite = kind === 'csp';
      const r = elite ? (level === 2 ? 0.55 : 0.68) : 0.26 + level * 0.02;
      const color = elite ? (level === 2 ? 0xe04040 : 0xe0a030) : 0x30365a;
      const body = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.5 }));
      body.scale.y = 1.15;
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffefef, toneMapped: false });
      const eyes = [];
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(r * 0.18, 8, 6), eyeMat);
        e.position.set(s * r * 0.38, r * 0.15, r * 0.82);
        eyes.push(e);
        body.add(e);
      }
      body.position.set(x, r * 1.2 + 0.2, z);
      this.scene.add(body);
      const tag = canvasTexture(128, 64, (ctx, w, h) => {
        ctx.font = '900 40px "Arial Black", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(kind === 'csp' ? `CSP-${level === 1 ? 'J' : 'S'}` : `${level}`, w / 2, h / 2);
        ctx.fillStyle = kind === 'csp' ? (level === 2 ? '#ff7a7a' : '#ffd24a') : '#a8b4ff';
        ctx.fillText(kind === 'csp' ? `CSP-${level === 1 ? 'J' : 'S'}` : `${level}`, w / 2, h / 2);
      });
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag, transparent: true, depthWrite: false }));
      sprite.scale.set(0.7, 0.35, 1);
      sprite.position.y = r * 2 + 0.4;
      body.add(sprite);
      shadows(body);
      this.mobs.push({ body, kind, level, home: { x, z }, t: rnd() * 10, dir: rnd() * TAU, cd: 0, r });
    };
    for (let lv = 1; lv <= 8; lv++) addMob('gesp', lv, 24 + rnd() * 46, -20 + rnd() * 40);
    addMob('csp', 1, 32, 8);
    addMob('csp', 2, 54, -19);
  }

  /* ================= 试炼场（步行街后方） ================= */

  /**
   * 在步行街废墟后面新开一块试炼场：入口在 z=66 中央，场地纵深到 z=100。
   * 里面摆了一排排稻草人，按 F 挥砍、Q 震地可以打它们试用技能。
   */
  buildTrial() {
    // 场地地板
    const dirt = pavingTexture('#9a8a6e', '#847458');
    dirt.repeat.set(7, 9);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 40).rotateX(-Math.PI / 2), toonMat(0xffffff, { map: dirt }));
    floor.position.set(0, 0.02, 83);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 招牌拱门
    const archMat = paint(0x4a3f30);
    for (const px of [-3.4, 3.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), archMat);
      pillar.position.set(px, 2.1, 66);
      this.scene.add(pillar);
      this.circles.push({ x: px, z: 66, r: 0.4, h: 4 });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.5, 0.5), archMat);
    beam.position.set(0, 4.1, 66);
    this.scene.add(beam);
    shadows(beam);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 1.2),
      new THREE.MeshBasicMaterial({ map: signTexture('试炼场 · 稻草人陪练', '#ffd24a'), toneMapped: false }),
    );
    sign.position.set(0, 4.1, 65.66);
    this.scene.add(sign);

    // 边界墙（做厚一点，既挡人又挡第三视角镜头）
    const wallMat = paint(0x6a5a48);
    const addTrialWall = (x, z, sx, sz, h = 4) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
      w.position.set(x, h / 2, z);
      this.scene.add(w);
      shadows(w);
      const bb = { minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2 };
      this.walls.push(bb);
      this.viewBoxes.push({ ...bb, h: h + 1.2 });
    };
    addTrialWall(-15.4, 83, 0.6, 36); // 左墙
    addTrialWall(15.4, 83, 0.6, 36); // 右墙
    addTrialWall(0, 101, 32, 0.6); // 后墙
    addTrialWall(-9, 66, 12, 0.6); // 入口左半墙（x -15..-3）
    addTrialWall(9, 66, 12, 0.6); // 入口右半墙（x 3..15）

    // 稻草人：三排 × 三列
    const spots = [
      [-8, 74], [0, 74], [8, 74],
      [-8, 83], [0, 83], [8, 83],
      [-8, 92], [0, 92], [8, 92],
    ];
    for (const [x, z] of spots) this.makeScarecrow(x, z);

    // 角落几个木桩当障碍
    for (const [x, z] of [[-12, 72], [12, 72], [-12, 96], [12, 96]]) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.8, 10), M.wood);
      stump.position.set(x, 0.4, z);
      this.scene.add(stump);
      this.circles.push({ x, z, r: 0.55, h: 0.8 });
    }
  }

  makeScarecrow(x, z) {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 8), paint(0x8a6a4a));
    post.position.y = 1.2;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd8c18a, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.4, 12), bodyMat);
    body.position.y = 1.55;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), new THREE.MeshStandardMaterial({ color: 0xe6d3a0, roughness: 0.8 }));
    head.position.y = 2.45;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.55, 12), paint(0x5a4a2e));
    hat.position.y = 2.82;
    const arms = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.1), paint(0x8a6a4a));
    arms.position.y = 1.85;
    // 两只扣子眼睛
    for (const s of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x222222, toneMapped: false }));
      eye.position.set(s, 2.5, 0.3);
      g.add(eye);
    }
    g.add(post, body, head, hat, arms);
    shadows(g);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.circles.push({ x, z, r: 0.5, h: 2.6 });
    this.dummies.push({ mesh: g, bodyMat, x, z, hp: 100, max: 100, dead: false, respawn: 0, flash: 0, phase: x * 0.7 + z });
  }

  /** 试用技能：F 挥砍（前方扇形），Q 震地（自身周围圆形）。 */
  trySkill(skill) {
    const cd = this.skillCd[skill.id] || 0;
    if (cd > 0) {
      this.ui.toast(`${skill.name} 冷却中（${cd.toFixed(1)} 秒）`);
      return;
    }
    this.skillCd[skill.id] = skill.cd;
    this.atkT = 0.32;
    const p = this.player;
    this.spawnSkillFx(skill, p.x, p.y, p.z, p.yaw);

    // 命中判定：以玩家朝向为基准。移动方向用的是 (-sin,yaw,-cos) 这套，和这里一致。
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    let hitAny = false;
    for (const d of this.dummies) {
      if (d.dead) continue;
      const dx = d.x - p.x;
      const dz = d.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > skill.range) continue;
      if (skill.aoe) {
        this.hitDummy(d, skill.dmg);
        hitAny = true;
      } else {
        const dot = (fx * dx + fz * dz) / (dist || 1);
        if (dot > Math.cos(skill.angle)) {
          this.hitDummy(d, skill.dmg);
          hitAny = true;
        }
      }
    }
    if (!hitAny && this.zone === '试炼场') this.ui.toast('没砍到，靠近稻草人再试试');
  }

  hitDummy(d, dmg) {
    d.hp -= dmg;
    d.flash = 0.3;
    this.floatText(`-${dmg}`, d.x, 1.6, d.z, '#ffdc8a');
    if (d.hp <= 0 && !d.dead) {
      d.dead = true;
      d.respawn = 8;
      this.ui.toast('击倒一个稻草人！它会原地复活');
    }
  }

  spawnSkillFx(skill, x, y, z, yaw) {
    const isQuake = skill.aoe;
    const mat = new THREE.MeshBasicMaterial({
      color: isQuake ? 0x8fd6ff : 0xffd24a,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const geo = isQuake
      ? new THREE.RingGeometry(0.25, 0.5, 40)
      : new THREE.RingGeometry(0.25, 0.5, 24, 1, -skill.angle, skill.angle * 2);
    const fx = new THREE.Mesh(geo, mat);
    fx.rotation.x = -Math.PI / 2;
    if (!isQuake) fx.rotation.z = -yaw; // 扇形朝向玩家面朝的方向
    fx.position.set(x, y + 0.15, z);
    this.scene.add(fx);
    this.skillFx.push({ mesh: fx, t: 0, dur: isQuake ? 0.45 : 0.3, range: skill.range });
  }

  floatText(text, x, y, z, color = '#ffffff') {
    const tex = canvasTexture(128, 72, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '900 44px "Arial Black", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeText(text, w / 2, h / 2);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h / 2);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.position.set(x, y, z);
    sp.scale.set(1.3, 0.73, 1);
    this.scene.add(sp);
    this.floaters.push({ sp, t: 0, dur: 0.8, y0: y });
  }

  updateTrial(dt) {
    // 稻草人：呼吸摇晃、受击发光、击倒后倒地并定时复活
    for (const d of this.dummies) {
      if (d.dead) {
        d.respawn -= dt;
        d.mesh.rotation.z = -1.35;
        if (d.respawn <= 0) {
          d.dead = false;
          d.hp = d.max;
          d.mesh.rotation.z = 0;
          d.flash = 0.35;
        }
        continue;
      }
      d.flash = Math.max(0, d.flash - dt);
      d.bodyMat.emissive.setHex(d.flash > 0 ? 0xff5a5a : 0x000000);
      d.bodyMat.emissiveIntensity = d.flash > 0 ? 0.9 : 0;
      d.mesh.rotation.z = Math.sin(this.time * 1.6 + d.phase) * 0.05;
    }
    // 技能特效：扩散并淡出
    for (let i = this.skillFx.length - 1; i >= 0; i--) {
      const f = this.skillFx[i];
      f.t += dt;
      const k = f.t / f.dur;
      const s = 0.4 + k * f.range;
      f.mesh.scale.set(s, s, 1);
      f.mesh.material.opacity = 0.85 * (1 - k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        this.skillFx.splice(i, 1);
      }
    }
    // 伤害飘字：上浮并淡出
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const fl = this.floaters[i];
      fl.t += dt;
      const k = fl.t / fl.dur;
      fl.sp.position.y = fl.y0 + k * 1.6;
      fl.sp.material.opacity = 1 - k;
      if (k >= 1) {
        this.scene.remove(fl.sp);
        fl.sp.material.map?.dispose();
        fl.sp.material.dispose();
        this.floaters.splice(i, 1);
      }
    }
    // 技能冷却
    for (const id of Object.keys(this.skillCd)) {
      this.skillCd[id] = Math.max(0, this.skillCd[id] - dt);
    }
    // 攻击动作残留
    this.atkT = Math.max(0, this.atkT - dt);
  }

  /**
   * 全图传送的落点执行者。界面只负责选点，坐标与朝向统一取自 travel-data.js，
   * 避免地图节点与真实落点各说各话。室内落点走 enterRoom，其余回到开放世界。
   */
  teleportTo(id) {
    const spot = getTravelSpot(id);
    if (!spot) return false;
    if (spot.area === 'study') {
      this.enterRoom('study');
      this.ui.banner(`已传送：${spot.label}`);
      return true;
    }
    const p = this.player;
    this.area = 'world';
    this.groundY = 0;
    this.swimming = false;
    p.x = spot.x;
    p.z = spot.z;
    p.y = 0;
    p.vx = 0;
    p.vz = 0;
    p.vy = 0;
    p.yaw = spot.yaw;
    this.yaw = spot.yaw;
    this.pitch = 0.62;
    this.distTarget = 5.6;
    this.camT.set(spot.x, 1.25, spot.z);
    this.ui.banner(`已传送：${spot.label}`);
    return true;
  }

  /* ================= 家（室内） & 自习室 ================= */

  buildRoom(id, rx, rz, theme) {
    const Y = ROOM_Y;
    const g = new THREE.Group();
    const wood = new THREE.Mesh(new THREE.PlaneGeometry(12, 10).rotateX(-Math.PI / 2), toonMat(0xb98d5f));
    wood.position.set(rx, Y, rz);
    wood.receiveShadow = true;
    g.add(wood);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24).rotateX(-Math.PI / 2), toonMat(theme));
    rug.position.set(rx, Y + 0.02, rz + 0.6);
    g.add(rug);
    const wallMat = toonMat(0xe8ddc8);
    const H2 = 3.1;
    const mkWall = (w, d, x, z) => {
      const wl = new THREE.Mesh(new THREE.BoxGeometry(w, H2, d), wallMat);
      wl.position.set(x, Y + H2 / 2, z);
      g.add(wl);
    };
    mkWall(12, 0.3, rx, rz - 5); // 北墙
    mkWall(0.3, 10, rx - 6, rz); // 西墙
    mkWall(0.3, 10, rx + 6, rz); // 东墙
    mkWall(4.2, 0.3, rx - 3.9, rz + 5); // 南墙（留门洞）
    mkWall(4.2, 0.3, rx + 3.9, rz + 5);
    // 窗
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.4), new THREE.MeshBasicMaterial({ color: 0xbfe0ff }));
    win.position.set(rx, Y + 1.9, rz - 4.82);
    g.add(win);
    // 门廊：从门洞往外看是一截过道，而不是直接看到天
    const porch = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 3.1, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x141722, side: THREE.BackSide, roughness: 0.95 }),
    );
    porch.position.set(rx, Y + 1.55, rz + 6.0);
    g.add(porch);
    const porchSign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshBasicMaterial({ map: signTexture('出 门 ▶', '#7fd6a0'), toneMapped: false }));
    porchSign.position.set(rx, Y + 2.0, rz + 6.75);
    porchSign.rotation.y = Math.PI;
    g.add(porchSign);

    // 沙发（西墙）
    const sofa = new THREE.Group();
    const sSeat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.45, 2.2), toonMat(theme));
    sSeat.position.set(rx - 5.1, Y + 0.28, rz - 1.8);
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.8, 2.2), toonMat(theme));
    sBack.position.set(rx - 5.65, Y + 0.75, rz - 1.8);
    sofa.add(sSeat, sBack);
    // 床（东墙）
    const bed = new THREE.Group();
    const bFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 2.8), toonMat(0xc8a878));
    bFrame.position.set(rx + 4.7, Y + 0.25, rz - 2.4);
    const bMatt = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 2.7), toonMat(0xf2ede0));
    bMatt.position.set(rx + 4.7, Y + 0.5, rz - 2.4);
    const bPillow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.5), toonMat(0xffffff));
    bPillow.position.set(rx + 4.7, Y + 0.65, rz - 3.4);
    const bBlanket = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 1.7), toonMat(theme));
    bBlanket.position.set(rx + 4.7, Y + 0.62, rz - 1.8);
    bed.add(bFrame, bMatt, bPillow, bBlanket);
    // 餐桌
    const table = new THREE.Group();
    const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 20), toonMat(0xa87848));
    tTop.position.set(rx + 2.2, Y + 0.75, rz + 2.4);
    const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.75, 10), toonMat(0x8a6a4a));
    tLeg.position.set(rx + 2.2, Y + 0.38, rz + 2.4);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), toonMat(0xe5534b));
    bowl.scale.y = 0.5;
    bowl.position.set(rx + 2.2, Y + 0.84, rz + 2.4);
    table.add(tTop, tLeg, bowl);
    // 生态管（北墙）
    const tank = new THREE.Group();
    const stand = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 0.9), toonMat(0x8a6a4a));
    stand.position.set(rx, Y + 0.4, rz - 4.3);
    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.75), new THREE.MeshStandardMaterial({ color: 0x9cd8f0, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.2 }));
    glassBox.position.set(rx, Y + 1.35, rz - 4.3);
    const waterBox = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.85, 0.6), new THREE.MeshStandardMaterial({ color: 0x3f8fd4, transparent: true, opacity: 0.45, roughness: 0.2 }));
    waterBox.position.set(rx, Y + 1.3, rz - 4.3);
    const petsGroup = new THREE.Group(); // 养在管子里的宠物（进门时按玩家的宠物填）
    petsGroup.position.set(rx, Y + 1.3, rz - 4.3);
    tank.add(stand, glassBox, waterBox, petsGroup);
    // 落地灯
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), M.metal);
    lampPole.position.set(rx - 4.8, Y + 0.8, rz + 3.6);
    const lampTop = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.4, 10), toonMat(0xf2d8a0));
    lampTop.position.set(rx - 4.8, Y + 1.75, rz + 3.6);
    const lampLight = new THREE.PointLight(0xffd8a0, 30, 10, 2);
    lampLight.position.set(rx - 4.8, Y + 1.8, rz + 3.6);
    g.add(sofa, bed, table, tank, lampPole, lampTop, lampLight);
    shadows(g);
    this.scene.add(g);

    this.rooms[id] = { x: rx, z: rz, spawn: { x: rx, z: rz + 3.6 }, theme, tankGroup: petsGroup, tankPets: [] };
    const at = (dx, dz) => ({ x: rx + dx, y: Y, z: rz + dz, r: 1.6, area: id });
    this.interactables.push({ ...at(0, 4.6), label: '出门', action: () => this.exitRoom() });
    if (id !== 'study') {
      this.interactables.push({ ...at(-4.6, -1.8), label: '沙发', action: () => this.ui.sofa() });
      this.interactables.push({ ...at(4.7, -2.4), label: '床', action: () => this.ui.bed() });
      this.interactables.push({ ...at(2.2, 2.4), label: '餐桌', action: () => this.ui.table() });
      this.interactables.push({ ...at(0, -3.9), label: () => `生态管（${systems.pets.length} 只宠物 · ${systems.rate} RP/分）`, action: () => this.ui.tank(id === this.equippedId) });
    } else {
      this.interactables.push({ ...at(0, -2.4), label: '自习桌（站在这儿涨 RP）', action: () => this.ui.toast('坐下来刷题吧，站在这里每 10 秒 +1 RP') });
    }
    return this.rooms[id];
  }

  buildRooms() {
    HOMES.forEach((h, i) => {
      this.buildRoom(h.id, (i - 1.5) * 30, -60 - i * 4, h.color);
    });
    // 码力王国自习室
    const study = this.buildRoom('study', 70, -70, 0x4a5a78);
    // 自习室的课桌
    for (let i = 0; i < 4; i++) {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.8), toonMat(0xa87848));
      desk.position.set(study.x - 3 + (i % 2) * 3.2, ROOM_Y + 0.72, study.z - 3 + ((i / 2) | 0) * 2);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.1), M.metal);
      leg.position.set(desk.position.x, ROOM_Y + 0.36, desk.position.z);
      this.scene.add(desk, leg);
    }
    const sSign = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.0), new THREE.MeshBasicMaterial({ map: signTexture('码力王国自习室', '#48dbfb'), toneMapped: false }));
    sSign.position.set(study.x, ROOM_Y + 2.5, study.z + 5.1);
    this.scene.add(sSign);
  }

  buildActors() {
    this.actors = new Map();
    for (const def of SKINS) {
      const s = new Stickman(def);
      s.addTo(this.scene);
      s.setVisible(false);
      this.actors.set(def.id, s);
    }
  }

  setEquipped(id) {
    this.equippedId = id;
    for (const [k, s] of this.actors) s.setVisible(k === id);
  }

  /* ================= 面积 / 移动 ================= */

  zoneName() {
    if (this.area !== 'world') {
      if (this.area === 'study') return '码力王国自习室';
      const h = HOMES.find((h) => h.id === this.area);
      return h ? `${h.name}的家` : '家';
    }
    const { x, z } = this.player;
    const shop = this.shopInteriors.find((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ);
    if (shop) return `${shop.name} · 店内`;
    if (z < -56 && Math.abs(x) < 32) return '湖畔';
    if (z < -16 && Math.abs(x) < 28) return '居民小区';
    if (z > 66 && Math.abs(x) < 16) return '试炼场';
    if (z > 12 && Math.abs(x) < 20) return z > 64 ? '废墟' : '步行街 · 人间';
    if (x < -20 && Math.abs(z) < 28) return '仙境';
    if (x > 20 && Math.abs(z) < 28) return '魔界 · CCF领地';
    return '中央广场';
  }

  inWater(x, z) {
    return z < -57 && Math.abs(x) < 30 && (x / 26) ** 2 + ((z + 70) / 13) ** 2 < 1.3;
  }

  collide(p) {
    // 圆形道具
    for (const c of this.circles) {
      if (p.y > c.h) continue;
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const rr = c.r + 0.3;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        p.x = c.x + (dx / d) * rr;
        p.z = c.z + (dz / d) * rr;
      }
    }
    // 实体墙（AABB 推出）——墙体碰撞厚度从 0.3 加到 0.4，降低贴墙时第三视角穿模的概率
    if (this.area === 'world') {
      for (const w of this.walls) {
        if (p.x > w.minX - 0.4 && p.x < w.maxX + 0.4 && p.z > w.minZ - 0.4 && p.z < w.maxZ + 0.4) {
          const dl = Math.abs(p.x - w.minX);
          const dr = Math.abs(w.maxX - p.x);
          const dn = Math.abs(p.z - w.minZ);
          const df = Math.abs(w.maxZ - p.z);
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) p.x = w.minX - 0.4;
          else if (m === dr) p.x = w.maxX + 0.4;
          else if (m === dn) p.z = w.minZ - 0.4;
          else p.z = w.maxZ + 0.4;
        }
      }
      // 步行街尽头不再是硬墙：中央开口通往试炼场，只挡试炼场后墙
      if (Math.abs(p.x) < 14 && p.z > 100) p.z = 100;
      if (this.swimming) {
        const ex = (p.x / 24) ** 2 + ((p.z + 70) / 12) ** 2;
        if (ex > 1) {
          const k = Math.sqrt(1 / ex);
          p.x *= k;
          p.z = (p.z + 70) * k - 70;
        }
      }
    } else {
      const room = this.rooms[this.area];
      if (room) {
        p.x = clamp(p.x, room.x - 5.4, room.x + 5.4);
        p.z = clamp(p.z, room.z - 4.4, room.z + 4.4);
      }
    }
    p.x = clamp(p.x, -BOUND.x, BOUND.x);
    p.z = clamp(p.z, -BOUND.z, BOUND.z);
  }

  tryInteract() {
    const it = this.nearestInteractable();
    if (it) it.action();
  }

  nearestInteractable() {
    const p = this.player;
    let best = null;
    let bd = 1e9;
    for (const it of this.interactables) {
      if (it.area !== this.area) continue;
      const label = typeof it.label === 'function' ? it.label() : it.label;
      if (!label) continue;
      // 两个高度都是世界坐标：以前这里减了一次 groundY，房间里的家具永远够不着
      const dy = Math.abs((it.y ?? 0) - p.y);
      const d = Math.hypot(it.x - p.x, it.z - p.z) + Math.abs(dy) * 0.5;
      if (d < it.r && d < bd) {
        bd = d;
        best = it;
      }
    }
    // 仙境小动物捕捉
    if (this.area === 'world' && this.zone === '仙境') {
      for (const c of this.critters) {
        const d = Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z);
        if (d < 1.6 && d < bd) {
          bd = d;
          best = {
            label: `捕捉 ${c.kind === 'melon' ? '瓜球' : '生蚝'}！`,
            action: () => this.catchCritter(c),
          };
        }
      }
    }
    return best;
  }

  catchCritter(c) {
    systems.addPet(c.kind, c.tier);
    const name = { melon: '瓜球', oyster: '生蚝' }[c.kind];
    this.ui.toast(`抓到了一只${name}！已放进生态管`);
    this.scene.remove(c.mesh);
    this.critters.splice(this.critters.indexOf(c), 1);
    this.critterRespawn.push(this.time + 45 + Math.random() * 60);
  }

  startOyster() {
    if (systems.rp < OYSTER_COST) {
      this.ui.toast(`RP 不够，抓生蚝一场要 ${OYSTER_COST} RP`);
      return;
    }
    systems.rp -= OYSTER_COST;
    systems.save();
    this.oyster?.open(8);
  }

  enterRoom(id) {
    const room = this.rooms[id];
    if (!room) return;
    this.area = id;
    this.groundY = ROOM_Y;
    this.player.x = room.spawn.x;
    this.player.z = room.spawn.z;
    this.player.y = ROOM_Y;
    this.player.vy = 0;
    this.player.yaw = Math.PI;
    this.yaw = Math.PI;
    this.pitch = 0.5;
    this.distTarget = 4.0;
    this.ui.banner(this.zoneName());
    // 生态管宠物摆件
    this.refreshTank(id);
  }

  exitRoom() {
    const room = this.rooms[this.area];
    const prev = this.area;
    this.area = 'world';
    this.groundY = 0;
    this.distTarget = 5.6;
    if (prev === 'study') {
      // 从二楼平台出来，还站在楼梯口
      this.player.x = 19.4;
      this.player.y = 3.6;
      this.player.z = 22.5;
      this.camT.set(19.4, 3.6 + 1.25, 22.5);
      this.yaw = Math.PI / 2; // 面朝楼梯，顺着走下去
    } else {
      const h = HOMES.find((h) => h.id === prev);
      if (h) {
        this.player.x = h.doorX + h.side * 1.4;
        this.player.z = h.doorZ;
      }
      this.player.y = 0;
    }
    this.player.vy = 0;
    this.ui.banner(this.zoneName());
  }

  /** 把玩家养着的宠物缩小摆进这个房间的生态管（自习室、别人家都没有） */
  refreshTank(id) {
    const room = this.rooms[id];
    if (!room || !room.tankGroup) return;
    room.tankGroup.clear();
    room.tankPets = [];
    if (id === 'study' || id !== this.equippedId) return; // 别人家的生态管看不到自家宠物
    const list = systems.pets.slice(0, 12);
    list.forEach((pet, i) => {
      const t = PET_INFO[pet.kind].tiers[pet.tier];
      const m = pet.kind === 'melon' ? melonMesh({ color: t.color, size: 0.3 }) : oysterMesh({ color: t.color, size: 0.3 });
      const col = i % 6;
      const row = (i / 6) | 0;
      const y = 0.08 + ((i * 7) % 5) * 0.07 + row * 0.05;
      m.position.set(-0.85 + col * 0.34, y, row ? 0.14 : -0.12);
      room.tankGroup.add(m);
      room.tankPets.push({ m, y, p: i * 1.3 });
    });
  }

  /** 脚下的地面高度：室外是 0，房间里是楼层，鬼包子旁的楼梯按台阶升高 */
  groundHeight() {
    if (this.area !== 'world') return ROOM_Y;
    const { x, z } = this.player;
    if (z > 22.9 && z < 24.1 && x > 14.4 && x < 20.6) return clamp(Math.floor((x - 14.4) / 0.46) + 1, 0, 12) * 0.3;
    if (x > 16.4 && x < 20.8 && z > 21.6 && z <= 22.9) return 3.6; // 二楼平台
    return 0;
  }

  /* ================= 主循环 ================= */

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  followSun(x, z) {
    const texel = 40 / this.shadowSize;
    const snap = (v) => Math.round(v / texel) * texel;
    _t.set(snap(x), 0, snap(z));
    this.sun.target.position.set(_t.x, this.groundY, _t.z);
    this.sun.position.set(_t.x + this.sunOffset.x, this.groundY + this.sunOffset.y, _t.z + this.sunOffset.z);
  }

  update(dt, input, { active = true } = {}) {
    this.time += dt;
    const p = this.player;

    // 区域
    const z2 = this.zoneName();
    if (z2 !== this.zone) {
      this.zone = z2;
      this.ui.banner(z2);
    }
    // 世界时钟自动流逝（暂停 / 弹窗 / 小游戏时停表），再按当前小时渲染天色
    this.clock.update(dt, active);
    // 魔界只有黑夜：天色 / 雾 / 光照随所在区域缓慢过渡
    const inMagic = this.area === 'world' && this.zone === '魔界 · CCF领地';
    this.magicMix = damp(this.magicMix, inMagic ? 1 : 0, 2.2, dt);
    this.applyDayNight();

    // 视角：蛋仔派对式——PC 按住鼠标拖 canvas 转 yaw/pitch，触屏右半屏拖动。
    // 不锁定指针，松开即停。
    const look = input.consumeLook();
    if (active) {
      this.yaw -= look.x * SENS;
      this.pitch = clamp(this.pitch + look.y * SENS, this.area === 'world' ? 0.15 : 0.2, this.area === 'world' ? 1.0 : 1.05);
    }

    // 移动
    const wasSwim = this.swimming;
    this.swimming = this.area === 'world' && this.inWater(p.x, p.z) && p.y <= 0.05;
    if (this.swimming && !wasSwim) this.ui.banner('游泳中 · 别游太远');
    let mx = active ? input.moveX : 0;
    let my = active ? input.moveY : 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    let top = input.running && !this.swimming ? RUN : WALK;
    if (this.swimming) top = 2.2;
    if (this.speedBuff > 0) {
      top *= 1.25;
      this.speedBuff -= dt;
    }
    if (this.slowBuff > 0) {
      top *= 0.7;
      this.slowBuff -= dt;
    }
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const accel = this.swimming ? 4 : p.grounded ? 11 : 4.5;
    p.vx = damp(p.vx, (fx * my + rx * mx) * top, accel, dt);
    p.vz = damp(p.vz, (fz * my + rz * mx) * top, accel, dt);

    // 跳跃 / 游泳
    const jumped = input.consumeJump();
    p.buffer = active && jumped && !this.swimming ? 0.12 : p.buffer - dt;
    p.coyote = p.grounded ? 0.1 : p.coyote - dt;
    if (p.buffer > 0 && p.coyote > 0 && !this.swimming) {
      p.vy = JUMP_V;
      p.grounded = false;
      p.buffer = 0;
      p.coyote = 0;
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.collide(p);

    // 地面高度按移动后的位置算（上楼梯时每帧踩上新的一级）
    const gh = this.groundHeight();
    this.groundY = gh;
    if (this.swimming) {
      p.vy = 0;
      p.y = -0.3;
      p.grounded = true;
    } else {
      p.vy = Math.max(-22, p.vy - GRAVITY * dt);
      p.y += p.vy * dt;
      if (p.y <= gh) {
        // still rising: never eat the jump (e.g. a zero-length frame right after take-off)
        if (p.vy > 0) {
          p.y = gh;
          p.grounded = false;
        } else {
          p.y = gh;
          p.vy = 0;
          p.grounded = true;
        }
      } else if (p.grounded && p.y - gh < 0.45) {
        p.y = gh; // 站着走过台阶边缘：直接踏上去，不掉下去
        p.vy = 0;
      } else {
        p.grounded = false;
      }
    }

    // 面向
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.35) {
      const want = Math.atan2(p.vx, p.vz);
      p.yaw += wrapAngle(want - p.yaw) * (1 - Math.exp(-14 * dt));
    }

    // 玩家模型
    const me = this.actors.get(this.equippedId);
    me.object.position.set(p.x, p.y, p.z);
    me.object.rotation.y = p.yaw;
    _v.set(p.vx, p.vy, p.vz);
    me.update(dt, { speed: this.swimming ? speed * 0.6 : speed, grounded: this.swimming ? true : p.grounded, velocity: _v });
    // 攻击动作残留：覆盖右手臂，做一个挥砍姿势（仅视觉，不影响其它逻辑）
    if (this.atkT > 0) {
      const r = me.rig;
      r.shoulderR.rotation.set(-2.2, 0, -0.2);
      r.elbowR.rotation.set(-0.5, 0, 0);
    }

    // 小怪 / 小动物 / 鸟
    this.updateMobs(dt, active);
    for (const c of this.critters) c.update(dt, this.fairyBounds);
    for (const b of this.birds) {
      b.t += dt;
      b.mesh.rotation.y = Math.sin(b.t * 0.5) * 2.4;
      b.mesh.position.y = Math.abs(Math.sin(b.t * 3)) * 0.06;
    }
    // 生态管里的宠物慢慢漂
    const roomNow = this.rooms[this.area];
    if (roomNow && roomNow.tankPets) {
      for (const tp of roomNow.tankPets) {
        tp.m.position.y = tp.y + Math.sin(this.time * 2 + tp.p) * 0.03;
        tp.m.rotation.y += dt * 0.7;
      }
    }
    // 仙境刷新
    while (this.critterRespawn.length && this.critterRespawn[0] < this.time) {
      this.critterRespawn.shift();
      this.spawnCritter();
    }
    // 货架商品：平时轻轻转，购买后弹一下作为实体反馈
    for (const d of this.shopDisplays) {
      d.product.rotation.y += dt * 0.55;
      d.pulse = Math.max(0, d.pulse - dt * 1.7);
      d.product.position.y = d.baseY + Math.sin(this.time * 2.2 + d.baseY * 8) * 0.045 + d.pulse * 0.16;
      d.product.scale.setScalar(1 + d.pulse * 0.18);
      d.ring.material.opacity = 0.28 + d.pulse * 0.5 + this.nightFactor * 0.14;
    }
    // 仙境动态：树冠呼吸、灵灯摇摆、浮岛漂移、浅水涟漪和流动瀑布。
    if (this.acaiBlobs) {
      for (const blob of this.acaiBlobs) {
        blob.position.y = blob.userData.baseY + Math.sin(this.time * 1.1 + blob.userData.phase) * 0.075;
        blob.rotation.y += dt * 0.025;
      }
    }
    for (const l of this.fairyLanterns) {
      l.g.rotation.z = Math.sin(this.time * 0.85 + l.phase) * 0.055;
      l.g.rotation.x = Math.cos(this.time * 0.67 + l.phase) * 0.035;
    }
    for (const f of this.fairyFloaters) {
      f.g.position.y = f.baseY + Math.sin(this.time * 0.55 + f.phase) * 0.32;
      f.g.rotation.y = Math.sin(this.time * 0.18 + f.phase) * 0.08;
    }
    for (const c of this.clouds) {
      c.position.x = c.userData.baseX + Math.sin(this.time * 0.08 + c.userData.phase) * 2.2;
      c.position.y = c.userData.baseY + Math.sin(this.time * 0.23 + c.userData.phase) * 0.12;
    }
    if (this.fairyCrystals) {
      for (const c of this.fairyCrystals) {
        c.rotation.y += dt * 0.35;
        c.position.y = c.userData.baseY + Math.sin(this.time * 1.25 + c.userData.phase) * 0.055;
      }
    }
    if (this.fairyPts) {
      const arr = this.fairyPts.geometry.attributes.position.array;
      const base = this.fairyPtBase;
      for (let i = 0; i < arr.length; i += 3) {
        const n = i / 3;
        arr[i] = base[i] + Math.sin(this.time * 0.45 + n * 1.71) * 0.28;
        arr[i + 1] = base[i + 1] + Math.sin(this.time * 0.7 + n * 0.83) * 0.32;
        arr[i + 2] = base[i + 2] + Math.cos(this.time * 0.38 + n * 1.13) * 0.24;
      }
      this.fairyPts.geometry.attributes.position.needsUpdate = true;
      this.fairyPts.material.opacity = 0.5 + this.nightFactor * 0.4;
    }
    if (this.waterfall) {
      this.waterfall.material.map.offset.y = -this.time * 0.72;
      this.waterfall.material.opacity = 0.78 + Math.sin(this.time * 5) * 0.05;
      this.waterfallLayers[1].material.opacity = 0.3 + Math.sin(this.time * 3.7) * 0.05;
    }
    if (this.fairyPond) {
      this.fairyPond.material.map.offset.x = this.time * 0.018;
      this.fairyPond.material.map.offset.y = Math.sin(this.time * 0.2) * 0.08;
    }
    if (this.fairyRipples) {
      for (const r of this.fairyRipples) {
        const u = (this.time * 0.24 + r.userData.phase) % 1;
        r.scale.setScalar(0.65 + u * 3.0);
        r.material.opacity = (1 - u) * 0.42;
      }
    }
    if (this.crystal) {
      this.crystal.rotation.y += dt * 0.6;
      this.crystal.position.y = 3.4 + Math.sin(this.time * 1.3) * 0.15;
    }

    // 试炼场：稻草人 / 技能特效 / 伤害飘字 / 冷却 / 攻击动作计时
    this.updateTrial(dt);
    // 技能按键（即便暂停也消耗掉按下的事件，免得恢复后突然触发）
    if (input.consumePress('KeyF')) { if (active) this.trySkill(SKILLS.slash); }
    if (input.consumePress('KeyQ')) { if (active) this.trySkill(SKILLS.quake); }

    // 自习室挂机
    if (this.area === 'study' && active) {
      this.studyT += dt;
      if (this.studyT >= 10) {
        this.studyT -= 10;
        systems.rp += 1;
        systems.save();
        this.ui.toast('自习 +1 RP（码力王国鼓励你好好学习）');
      }
    } else {
      this.studyT = 0;
    }

    // 经济系统（含 CCF 收税）
    systems.update(dt, { inMagic: this.zone === '魔界 · CCF领地' });

    // 交互提示
    const it = this.nearestInteractable();
    this.ui.setPrompt(it ? (typeof it.label === 'function' ? it.label() : it.label) : null, it?.sub || '');
    if (active && input.consumePress('KeyE')) this.tryInteract();

    // 相机
    this.dist = damp(this.dist, this.distTarget, 8, dt);
    _t.set(p.x, p.y + 1.25, p.z);
    this.camT.x = damp(this.camT.x, _t.x, 16, dt);
    this.camT.y = damp(this.camT.y, _t.y, 16, dt);
    this.camT.z = damp(this.camT.z, _t.z, 16, dt);
    const cp = Math.cos(this.pitch);
    _v.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    let d = this.dist;
    if (this.area === 'world') {
      // 人在店里时，本店的墙不再挡镜头，否则会被硬拉到贴脸视角
      const inside = this.shopInteriors.find((s) => p.x > s.minX && p.x < s.maxX && p.z > s.minZ && p.z < s.maxZ);
      for (const b of this.viewBoxes) {
        if (inside && b.shopId === inside.name) continue;
        // 把墙体盒向外扩 CAM_PAD，让镜头在贴墙时更早被拉回，减少穿墙看外面
        const hit = rayBox(this.camT, _v, { minX: b.minX - CAM_PAD, maxX: b.maxX + CAM_PAD, minZ: b.minZ - CAM_PAD, maxZ: b.maxZ + CAM_PAD, h: b.h });
        if (hit !== null && hit < d) d = Math.max(0.9, hit - 0.35);
      }
    }
    const cam = this.camera;
    cam.position.set(this.camT.x + _v.x * d, Math.max(this.groundY + 0.45, this.camT.y + _v.y * d), this.camT.z + _v.z * d);
    // 室内：把镜头钳在房间范围内，防止从墙缝看到 y=60 层外面的天
    if (this.area !== 'world') {
      const room = this.rooms[this.area];
      if (room) {
        cam.position.x = clamp(cam.position.x, room.x - 5.0, room.x + 5.0);
        cam.position.z = clamp(cam.position.z, room.z - 4.0, room.z + 4.0);
        cam.position.y = clamp(cam.position.y, this.groundY + 0.5, this.groundY + 3.2);
      }
    }
    cam.lookAt(this.camT.x, this.camT.y + 0.05, this.camT.z);
    this.sky.position.set(cam.position.x, 0, cam.position.z);
    this.followSun(p.x, p.z);

    this.ui.setRp(systems.rp);
  }

  updateMobs(dt, active) {
    const p = this.player;
    this.mobCd -= dt;
    const inMagic = this.area === 'world' && p.x > 20 && Math.abs(p.z) < 28 && p.z > -54 + 0;
    for (const m of this.mobs) {
      m.t += dt;
      const b = m.body;
      const px = b.position.x;
      const pz = b.position.z;
      const dx = p.x - px;
      const dz = p.z - pz;
      const dist = Math.hypot(dx, dz);
      let chase = false;
      if (active && inMagic && dist < 7.5 && this.mobCd <= 0) chase = true;
      if (chase) {
        const sp = (m.kind === 'csp' ? 3.6 : 2.2 + m.level * 0.18);
        b.position.x += (dx / dist) * sp * dt;
        b.position.z += (dz / dist) * sp * dt;
        b.rotation.y = Math.atan2(dx, dz);
        if (dist < 1.2 + m.r) {
          const cost = m.kind === 'csp' ? 6 + m.level * 4 : 2 + m.level;
          systems.rp = Math.max(0, systems.rp - cost);
          systems.save();
          this.mobCd = 2.5;
          const kb = 3.2;
          p.vx = (dx / dist) * -kb;
          p.vz = (dz / dist) * -kb;
          this.ui.toast(`${m.kind === 'csp' ? 'CSP 精英怪' : `GESP ${m.level} 级`}袭击了你！-${cost} RP`);
        }
      } else {
        if (m.t > 2.5) {
          m.t = 0;
          m.dir = Math.random() * TAU;
          m.moving = Math.random() < 0.6;
        }
        if (m.moving) {
          b.position.x += Math.sin(m.dir) * 0.8 * dt;
          b.position.z += Math.cos(m.dir) * 0.8 * dt;
          b.rotation.y = m.dir;
          // 别离开魔界
          b.position.x = clamp(b.position.x, 21, 74);
          b.position.z = clamp(b.position.z, -24, 24);
        }
      }
      b.position.y = m.r * 1.2 + 0.2 + Math.abs(Math.sin(this.time * 3 + m.home.x)) * 0.12;
    }
  }
}
