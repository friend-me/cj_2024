import { OYSTER_ODDS, OYSTER_BONUS, systems } from './systems.js';

// 黄金矿工式抓生蚝：钩子来回摆，按空格/点击发射，抓住就收杆。
// Driven by the main loop's dt, so it also works with the frame-pumping test hook.

const NAMES = ['小蚝球', '生蚝精', '千年生蚝精', '万年生蚝精'];
const COLORS = ['#b9a88f', '#7fd6a0', '#6fb8ff', '#ffc23a'];
const SIZES = [16, 22, 30, 40];
const REEL = [260, 200, 150, 110]; // retract speed px/s by tier

export class OysterGame {
  constructor(canvas, { onCatch, onEnd }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onCatch = onCatch;
    this.onEnd = onEnd;
    this.active = false;
    this.time = 0;
  }

  /** @param throwsLeft number of attempts this session */
  open(throwsLeft) {
    this.active = true;
    this.time = 0;
    this.doneAt = 0;
    this.lastCatch = undefined;
    this.throwsLeft = throwsLeft;
    this.score = 0;
    this.phase = 'swing';
    this.angle = 0;
    this.len = 40;
    this.grabbed = null;
    this.items = [];
    const rnd = Math.random.bind(Math);
    // rows of prey under the waterline; deeper rows hold rarer tiers
    for (let r = 0; r < 4; r++) {
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const tier = Math.min(3, Math.max(0, r + (rnd() < 0.3 ? (rnd() < 0.5 ? -1 : 1) : 0)));
        this.items.push({
          x: 40 + rnd() * 520,
          y: 190 + r * 55 + rnd() * 24,
          tier,
          alive: true,
          w: rnd() * TAUish(),
        });
      }
    }
  }

  close() {
    this.active = false;
    this.onEnd?.(this.score);
  }

  press() {
    if (!this.active) return;
    if (this.phase === 'swing' && this.throwsLeft > 0) {
      this.phase = 'fire';
      this.throwsLeft--;
    } else if (this.phase === 'done') {
      const over = this.throwsLeft <= 0;
      const msg = over ? `收工！本次共 ${this.score} RP 进账` : `+${this.score} RP · 剩 ${this.throwsLeft} 次`;
      this.onCatch?.({ done: over, msg });
      if (over) this.close();
      else this.phase = 'swing';
    }
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const ox = W / 2;
    const oy = 86;
    if (this.phase === 'swing') {
      this.angle = Math.sin(this.time * 1.9) * 1.15;
    } else if (this.phase === 'fire') {
      this.len += 420 * dt;
      const hx = ox + Math.sin(this.angle) * this.len;
      const hy = oy + Math.cos(this.angle) * this.len;
      for (const it of this.items) {
        if (it.alive && Math.hypot(it.x - hx, it.y - hy) < SIZES[it.tier] + 8) {
          it.alive = false;
          this.grabbed = it;
          this.phase = 'retract';
          break;
        }
      }
      if (this.len > Math.hypot(W, H)) this.phase = 'retract';
    } else if (this.phase === 'retract') {
      const sp = this.grabbed ? REEL[this.grabbed.tier] : 420;
      this.len -= sp * dt;
      if (this.len <= 40) {
        if (this.grabbed) {
          const t = this.grabbed.tier;
          const bonus = OYSTER_BONUS[t];
          systems.rp += bonus;
          systems.addPet('oyster', t);
          this.score += bonus;
          this.lastCatch = t;
          this.phase = 'done';
          this.grabbed = null;
        } else {
          this.phase = 'swing';
        }
      }
    } else if (this.phase === 'done') {
      if (this.throwsLeft <= 0 && this.time - this.doneAt > 1.4) {
        const msg = `收工！本次共 ${this.score} RP 进账`;
        this.onCatch?.({ done: true, msg });
        this.close();
      }
    }
    if (this.phase === 'done' && !this.doneAt) this.doneAt = this.time;
    if (this.phase !== 'done') this.doneAt = 0;
  }

  draw() {
    if (!this.active) return;
    const { ctx, canvas: c } = this;
    const W = c.width;
    const H = c.height;
    const ox = W / 2;
    const oy = 86;

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7db4e0');
    sky.addColorStop(0.3, '#4f93c9');
    sky.addColorStop(1, '#12395e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 湖底
    ctx.fillStyle = '#3a4a3a';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 60) ctx.lineTo(x, 420 + Math.sin(x * 0.02) * 14);
    ctx.lineTo(W, H);
    ctx.fill();

    // 码头 + 小人
    ctx.fillStyle = '#8a6a48';
    ctx.fillRect(ox - 70, 54, 140, 14);
    ctx.fillStyle = '#5d442c';
    for (let i = -1; i <= 1; i++) ctx.fillRect(ox + i * 50 - 4, 54, 8, 40);
    ctx.fillStyle = '#2a3244';
    ctx.fillRect(ox - 9, 18, 18, 30);
    ctx.beginPath();
    ctx.arc(ox, 14, 11, 0, Math.PI * 2);
    ctx.fill();

    // 猎物
    for (const it of this.items) {
      if (!it.alive) continue;
      const r = SIZES[it.tier] / 2;
      ctx.save();
      ctx.translate(it.x, it.y + Math.sin(this.time * 1.5 + it.w) * 4);
      ctx.fillStyle = '#4d4438';
      ctx.beginPath();
      ctx.ellipse(0, 2, r * 1.2, r * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS[it.tier];
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 0.12, r * 0.12, 0, Math.PI * 2);
      ctx.arc(r * 0.18, -r * 0.12, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 绳 + 钩
    const hx = ox + Math.sin(this.angle) * this.len;
    const hy = oy + Math.cos(this.angle) * this.len;
    ctx.strokeStyle = '#f2e2b8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(this.angle + Math.PI);
    ctx.fillStyle = '#c8cdd6';
    ctx.fillRect(-4, -2, 8, 16);
    ctx.restore();

    if (this.grabbed) {
      const g = this.grabbed;
      ctx.save();
      ctx.translate(hx, hy + SIZES[g.tier] / 2 + 4);
      ctx.fillStyle = COLORS[g.tier];
      ctx.beginPath();
      ctx.arc(0, 0, SIZES[g.tier] / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // HUD
    ctx.fillStyle = 'rgba(8,12,24,0.72)';
    ctx.fillRect(12, 12, 220, 30);
    ctx.fillStyle = '#ffd76a';
    ctx.font = '700 17px "Microsoft YaHei", sans-serif';
    ctx.fillText(`剩 ${this.throwsLeft} 次 · 本次 ${this.score} RP`, 22, 33);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 15px "Microsoft YaHei", sans-serif';
    ctx.fillText(this.phase === 'done' && this.lastCatch !== undefined ? `抓到了 ${NAMES[this.lastCatch]}！` : '空格 / 点击 发射钩子', 18, H - 18);
    if (this.phase === 'done' && this.throwsLeft > 0) {
      ctx.fillStyle = '#ffd76a';
      ctx.fillText('空格继续', 250, H - 18);
    }
  }
}

function TAUish() {
  return Math.PI * 2;
}
