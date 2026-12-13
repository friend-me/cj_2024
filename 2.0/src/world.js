import * as THREE from 'three';
import { Stickman } from './characters/rig.js';
import { SKINS, IDLE_STATE } from './characters/skins.js';
import { systems, PET_INFO, SEED_COST, OYSTER_COST } from './systems.js';
import { Critter, birdMesh, melonMesh, oysterMesh } from './creatures.js';
import { toonMat, canvasTexture, roundRect, makeSky, labelSprite, rng, clamp, damp, lerp, wrapAngle, TAU } from './util.js';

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
const BOUND = { x: 84, z: 84 };

const HOMES = [
  { id: 'qzl', name: 'RP狂魔', x: -16, z: -30, side: -1, color: 0x3a56d6, accent: '#ffc53d' },
  { id: 'hyz', name: '修正者', x: -16, z: -44, side: -1, color: 0xd97a3a, accent: '#6ea4ff' },
  { id: 'czy', name: '撕裂者', x: 16, z: -30, side: 1, color: 0x3c6ed8, accent: '#ffe3a0' },
  { id: 'tsq', name: '人体拆卸者', x: 16, z: -44, side: 1, color: 0x8d3a46, accent: '#ff5a66' },
];

const MENU = [
  { id: 'kfc', icon: '🍗', name: 'KFC 疯狂星期四套餐', cost: 25 },
  { id: 'ren', icon: '🔥', name: '烤全人', cost: 20 },
  { id: 'yao', icon: '🫘', name: '爆炒腰花', cost: 15 },
  { id: 'pc', icon: '🖥️', name: '电脑刺身', cost: 12 },
  { id: 'hao', icon: '🦪', name: '蒜蓉生蚝', cost: 8 },
  { id: 'oj', icon: '🧃', name: 'OJ（橙汁）', cost: 6 },
  { id: 'yj', icon: '🥤', name: '阴间饮料 · 你敢不敢喝一口', cost: 5 },
  { id: 'shi', icon: '💩', name: 'shi（屎）', cost: 1 },
];

const _v = new THREE.Vector3();
const _t = new THREE.Vector3();
const _m4 = new THREE.Matrix4();

/** 白天与魔界黑夜的两套天色（applyDayNight 会在两者之间插值）。 */
const DAY = { top: new THREE.Color('#4f93ea'), horizon: new THREE.Color('#dcecfb'), fog: new THREE.Color(0xcfe6f7) };
const NIGHT = { top: new THREE.Color('#080a18'), horizon: new THREE.Color('#2a1038'), fog: new THREE.Color('#1b1030') };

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
        ctx.fillStyle = css(new THREE.Color(base).multiplyScalar(0.96 + r() * 0.08));
        ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const M = {
  glass: new THREE.MeshStandardMaterial({ color: 0x9cc8e6, roughness: 0.08, metalness: 0.6 }),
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
    this.magicMix = 0; // 0 = 白天, 1 = 魔界的黑夜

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
    this.buildRooms();
    this.buildActors();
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

  /** 全图共用一套天空，只有魔界会慢慢入夜（CCF 的地盘只有黑夜）。 */
  applyDayNight() {
    const m = this.magicMix;
    const u = this.sky.material.uniforms;
    u.top.value.copy(DAY.top).lerp(NIGHT.top, m);
    u.horizon.value.copy(DAY.horizon).lerp(NIGHT.horizon, m);
    u.bottom.value.copy(DAY.horizon).lerp(NIGHT.horizon, m);
    u.sunPower.value = lerp(1.2, 0.12, m);
    this.scene.fog.color.copy(DAY.fog).lerp(NIGHT.fog, m);
    this.scene.fog.near = lerp(70, 45, m);
    this.scene.fog.far = lerp(330, 210, m);
    this.sun.intensity = lerp(3.0, 0.85, m);
    this.hemi.intensity = lerp(1.5, 0.85, m);
  }

  /* ================= ground & zones ================= */

  buildGround() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), paint(0xc5dcae));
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

    for (const [x, z] of [[-6, 5], [6, 5], [-6, -5], [6, -5]]) {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8), M.metal);
      pole.position.set(x, 1.7, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), M.bulb);
      bulb.position.set(x, 3.5, z);
      this.scene.add(pole, bulb);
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

  makeShop(side, z, name, color, accent, w = 8, h = 6, d = 7, action = null) {
    const fx = side * 13.5;
    const cx = side * (13.5 + d / 2);
    const body = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), paint(color));
    body.position.set(cx, h / 2, z);
    this.scene.add(body);
    shadows(body);
    this.viewBoxes.push({ minX: fx, maxX: cx + side * (d / 2), minZ: z - w / 2, maxZ: z + w / 2, h });
    this.circles.push({ x: fx + side * d * 0.25, z, r: d * 0.35, h: h });

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6, w * 0.5), M.glass);
    glass.position.set(fx - side * 0.03, 1.5, z + w * 0.15);
    this.scene.add(glass);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 1.1), M.dark);
    door.position.set(fx - side * 0.03, 1.45, z - w * 0.28);
    this.scene.add(door);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.2, w * 0.7), M.dark);
    board.position.set(fx - side * 0.06, 3.7, z);
    this.scene.add(board);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.62, 1.05), new THREE.MeshBasicMaterial({ map: signTexture(name, accent), toneMapped: false }));
    sign.position.set(fx - side * 0.14, 3.7, z);
    sign.rotation.y = -side * Math.PI / 2;
    this.scene.add(sign);
    // 立体感：楼体侧面竖条
    for (let i = -1; i <= 1; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, h * 0.8, 0.3), M.metal);
      fin.position.set(fx + side * (d / 2 - 0.2), h * 0.45, z + i * (w / 3));
      this.scene.add(fin);
    }
    // 窗
    for (let f2 = 0; f2 < Math.floor((h - 3.6) / 1.7); f2++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, w * 0.55), M.glass);
      win.position.set(fx + side * 0.05, 4.6 + f2 * 1.7, z);
      this.scene.add(win);
    }
    if (action) {
      this.interactables.push({ x: fx - side * 0.8, z, r: 1.9, area: 'world', label: `进入 ${name}`, action });
    }
    return { fx, cx, z, w };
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
        this.circles.push({ x: side * 12, z, r: 0.2, h: 3 });
      }
    }

    this.makeShop(-1, 18, '宠物店', 0x5a6cd8, '#8fe06a', 8, 5.6, 7, () => this.ui.petShop());
    this.makeShop(-1, 30, '电脑刺身', 0x3a4a6a, '#48dbfb', 8, 6.5, 7, () => this.ui.computerShop());
    this.makeShop(-1, 42, '鸡鸭鹅', 0x6a5a48, '#f7dc6f', 8, 5, 7, () => this.ui.birdPen());
    this.makeShop(-1, 54, '便利店', 0x4a6a5a, '#7fd6a0');
    this.makeShop(1, 18, '鬼包子', 0x7a3a4a, '#ff9ff3', 8, 6.5, 7, () => this.ui.baozi());
    this.makeShop(1, 30, '码力特色小吃', 0x8a5a2a, '#feca57', 10, 5.5, 8, () => this.ui.snackMenu(MENU));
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

    // 废墟（尽头）
    const rnd = rng(7);
    for (let i = 0; i < 26; i++) {
      const w = 1 + rnd() * 3;
      const h2 = 0.5 + rnd() * 2.2;
      const rubble = new THREE.Mesh(new THREE.BoxGeometry(w, h2, 1 + rnd() * 2), paint(rnd() < 0.5 ? 0x8a8a86 : 0x6e6a66));
      rubble.position.set((rnd() - 0.5) * 24, h2 / 2, 64 + rnd() * 8);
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

    this.viewBoxes.push({ minX: Math.min(x - 2.8, x + 2.8), maxX: Math.max(x - 2.8, x + 2.8), minZ: z - 2.8, maxZ: z + 2.8, h: 3.2 });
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
      this.walls.push({ minX: Math.min(x0, x1) - 0.3, maxX: Math.max(x0, x1) + 0.3, minZ: Math.min(z0, z1) - 0.3, maxZ: Math.max(z0, z1) + 0.3 });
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
    for (let i = 0; i < 16; i++) {
      const x = -70 + rnd() * 44;
      const z = -22 + rnd() * 44;
      if (Math.hypot(x + 52, z) < 6 || Math.hypot(x + 48, z) < 5) continue;
      this.makeTree(x, z, 1, rnd() < 0.3 ? 0xf5a8c8 : 0x8ecf88);
    }
    // 相思树
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 7.5, 14), paint(0x9a7bb8));
    trunk.position.set(-52, 3.75, 0);
    tree.add(trunk);
    const glowColors = [0xff9ff3, 0xfeca57, 0x48dbfb, 0xff6b6b, 0x1dd1a1, 0xc56cf0, 0xf5cd47, 0x7fd6ff];
    this.acaiBlobs = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const r = 2.2 + rnd() * 1.6;
      const c = glowColors[i % glowColors.length]; // 9 blobs, 8 colours: wrap instead of leaving one unpainted
      const blob = new THREE.Mesh(
        new THREE.SphereGeometry(1.7 + rnd() * 1.2, 16, 12),
        new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7, roughness: 0.4 }),
      );
      blob.position.set(-52 + Math.cos(a) * r, 7.2 + rnd() * 1.8, Math.sin(a) * r);
      tree.add(blob);
      this.acaiBlobs.push(blob);
    }
    shadows(tree);
    this.scene.add(tree);
    this.circles.push({ x: -52, z: 0, r: 1.6, h: 7 });
    const label = labelSprite('相思树', { accent: '#ff9ff3', width: 2.2 });
    label.position.set(-52, 10.5, 0);
    this.scene.add(label);
    this.interactables.push({
      x: -52,
      z: 2.2,
      r: 2.2,
      area: 'world',
      label: '在相思树下许愿',
      action: () => {
        this.ui.toast('你在相思树下许了个愿……说不定明天就实现了');
        this.speedBuff = Math.max(this.speedBuff, 8);
      },
    });
    // 光尘
    const N = 80;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -52 + (rnd() - 0.5) * 16;
      pos[i * 3 + 1] = rnd() * 9;
      pos[i * 3 + 2] = (rnd() - 0.5) * 16;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.fairyPts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffe9a8, size: 0.08, transparent: true, opacity: 0.8, depthWrite: false }));
    this.scene.add(this.fairyPts);

    // 瀑布与岩壁（尽头，不能下去）
    const wall = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const rock = new THREE.Mesh(new THREE.BoxGeometry(3 + rnd() * 2, 6 + rnd() * 5, 3.4), paint(0x8a9298));
      rock.position.set(-73.5, 3.4, -21 + i * 3.8);
      rock.rotation.z = (rnd() - 0.5) * 0.12;
      wall.add(rock);
    }
    shadows(wall);
    this.scene.add(wall);
    this.walls.push({ minX: -75, maxX: -71.5, minZ: -23, maxZ: 23 });
    const falls = new THREE.Mesh(new THREE.PlaneGeometry(7, 9), new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
    falls.position.set(-71.2, 4.2, 2);
    this.scene.add(falls);
    this.waterfall = falls;
    const mist = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }));
    mist.position.set(-70.5, 0.6, 2);
    this.scene.add(mist);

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
    this.walls.push({ minX: 20, maxX: 76, minZ: 24.6, maxZ: 30.4 });
    this.walls.push({ minX: 20, maxX: 76, minZ: -30.4, maxZ: -24.6 });
    this.walls.push({ minX: 75.6, maxX: 81.4, minZ: -30, maxZ: 30 });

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
    if (z < -56 && Math.abs(x) < 32) return '湖畔';
    if (z < -16 && Math.abs(x) < 28) return '居民小区';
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
    // 实体墙（AABB 推出）
    if (this.area === 'world') {
      for (const w of this.walls) {
        if (p.x > w.minX - 0.3 && p.x < w.maxX + 0.3 && p.z > w.minZ - 0.3 && p.z < w.maxZ + 0.3) {
          const dl = Math.abs(p.x - w.minX);
          const dr = Math.abs(w.maxX - p.x);
          const dn = Math.abs(p.z - w.minZ);
          const df = Math.abs(w.maxZ - p.z);
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) p.x = w.minX - 0.3;
          else if (m === dr) p.x = w.maxX + 0.3;
          else if (m === dn) p.z = w.minZ - 0.3;
          else p.z = w.maxZ + 0.3;
        }
      }
      // 街区尽头废墟 / 湖的边界
      if (Math.abs(p.x) < 14 && p.z > 66) p.z = 66;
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
    this.sun.position.set(_t.x + 14, this.groundY + 38, _t.z + 10);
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
    // 相思树光效
    if (this.acaiBlobs) {
      for (let i = 0; i < this.acaiBlobs.length; i++) {
        this.acaiBlobs[i].position.y += Math.sin(this.time * 1.2 + i) * 0.003;
      }
    }
    if (this.fairyPts) {
      const arr = this.fairyPts.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] -= dt * 0.35;
        if (arr[i] < 0) arr[i] = 9;
      }
      this.fairyPts.geometry.attributes.position.needsUpdate = true;
    }
    if (this.waterfall) this.waterfall.material.opacity = 0.68 + Math.sin(this.time * 7) * 0.06;
    if (this.crystal) {
      this.crystal.rotation.y += dt * 0.6;
      this.crystal.position.y = 3.4 + Math.sin(this.time * 1.3) * 0.15;
    }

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
    this.ui.setPrompt(it ? `[E] ${typeof it.label === 'function' ? it.label() : it.label}` : null);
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
      for (const b of this.viewBoxes) {
        const hit = rayBox(this.camT, _v, b);
        if (hit !== null && hit < d) d = Math.max(0.9, hit - 0.35);
      }
    }
    const cam = this.camera;
    cam.position.set(this.camT.x + _v.x * d, Math.max(this.groundY + 0.45, this.camT.y + _v.y * d), this.camT.z + _v.z * d);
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
