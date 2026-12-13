import { PET_INFO, SEED_COST, OYSTER_COST, systems } from './systems.js';
import { auth, GENDERS } from './auth.js';

// HUD (RP counter / zone banner / E prompt) + modal panels (shop, menu, home, tank).

const $ = (id) => document.getElementById(id);

// 极简 Markdown → HTML（先转义，再做行内/块级替换）。仅供个人简介预览用。
function renderMd(src) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return s;
  };
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  const out = [];
  let list = null;
  const flush = () => {
    if (!list) return;
    out.push((list.ordered ? '<ol>' : '<ul>') + list.items.join('') + (list.ordered ? '</ol>' : '</ul>'));
    list = null;
  };
  for (const raw of lines) {
    if (/^###\s+/.test(raw)) { flush(); out.push('<h3>' + inline(raw.replace(/^###\s+/, '')) + '</h3>'); continue; }
    if (/^##\s+/.test(raw)) { flush(); out.push('<h2>' + inline(raw.replace(/^##\s+/, '')) + '</h2>'); continue; }
    if (/^#\s+/.test(raw)) { flush(); out.push('<h1>' + inline(raw.replace(/^#\s+/, '')) + '</h1>'); continue; }
    const ul = /^[-*]\s+/.exec(raw);
    const ol = /^\d+\.\s+/.exec(raw);
    if (ul || ol) {
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) flush();
      if (!list) list = { ordered, items: [] };
      list.items.push('<li>' + inline(raw.replace(ul ? /^[-*]\s+/ : /^\d+\.\s+/, '')) + '</li>');
      continue;
    }
    flush();
    out.push(raw.trim() === '' ? '' : '<p>' + inline(raw) + '</p>');
  }
  flush();
  return out.join('\n');
}

export class UI {
  constructor({ onBuySeed, onEat, onSleep, onOyster, onGoHome, onVisit, onRelease, onExitRoom }) {
    this.rpVal = $('rpVal');
    this.promptEl = $('ePrompt');
    this.bannerEl = $('zoneBanner');
    this.toastEl = $('toast');
    this.modal = $('modal');
    this.modalTitle = $('modalTitle');
    this.modalBody = $('modalBody');
    this.fade = $('fade');
    this._toastTimer = 0;
    this._bannerTimer = 0;
    this.onBuySeed = onBuySeed;
    this.onEat = onEat;
    this.onSleep = onSleep;
    this.onOyster = onOyster;
    this.onGoHome = onGoHome;
    this.onVisit = onVisit;
    this.onRelease = onRelease;
    this.onExitRoom = onExitRoom;
    $('modalClose').addEventListener('click', () => this.closeModal());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.closeModal();
    });
  }

  get modalOpen() {
    return !this.modal.classList.contains('hidden');
  }

  setRp(v) {
    const n = Math.floor(v);
    if (n === this._rpShown) return; // 每帧都会调用：数字没变就别反复触发动画
    const first = this._rpShown === undefined;
    this._rpShown = n;
    this.rpVal.textContent = n;
    if (first) return;
    const chip = this.rpVal.parentElement;
    chip.classList.remove('bump');
    void chip.offsetWidth;
    chip.classList.add('bump');
    clearTimeout(this._rpT);
    this._rpT = setTimeout(() => chip.classList.remove('bump'), 320);
  }

  setPrompt(text) {
    if (text) {
      if (this.promptEl.textContent !== text) this.promptEl.textContent = text;
      this.promptEl.classList.add('show');
    } else {
      this.promptEl.classList.remove('show');
    }
  }

  banner(text) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), 2200);
  }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1800);
  }

  closeModal() {
    this.modal.classList.add('hidden');
  }

  openModal(title, build) {
    this.modalTitle.textContent = title;
    this.modalBody.innerHTML = '';
    build(this.modalBody, this);
    this.modal.classList.remove('hidden');
  }

  row(parent, left, right, onClick, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `m-row ${cls}`;
    const l = document.createElement('span');
    l.textContent = left;
    const r = document.createElement('span');
    r.className = 'm-right';
    r.textContent = right;
    b.append(l, r);
    b.addEventListener('click', onClick);
    parent.append(b);
    return b;
  }

  /* ---------- panels ---------- */

  petShop() {
    this.openModal('宠物店 · 神秘种子', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '种子是盲盒：小瓜球 50% · 大瓜球 25% · 千年大瓜球 12.5% · 万年大瓜球 10.5% · 种子坏了 2%。种出的瓜球养在自家生态管里，会持续产生 RP。';
      body.append(p);
      this.row(body, `🌱 买一颗神秘种子`, `${SEED_COST} RP`, () => {
        const res = this.onBuySeed();
        if (!res.ok) this.toast(res.msg);
        else {
          this.toast(res.msg);
          this.setRp(systems.rp);
          this.petShop(); // refresh
        }
      });
      this.row(body, '🦪 去湖边码头抓生蚝', `${OYSTER_COST} RP / 场`, () => {
        this.closeModal();
        this.onOyster();
      });
      const rate = document.createElement('p');
      rate.className = 'm-note';
      rate.textContent = `你当前宠物总产出：${systems.rate} RP/分钟`;
      body.append(rate);
    });
  }

  snackMenu(menu) {
    this.openModal('码力特色小吃', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '老板娘说：不好吃不要钱——但你还是要付钱。';
      body.append(p);
      for (const it of menu) {
        this.row(body, it.icon + ' ' + it.name, `${it.cost} RP`, () => {
          const res = this.onEat(it);
          this.toast(res);
          this.setRp(systems.rp);
        });
      }
    });
  }

  computerShop() {
    this.openModal('电脑刺身（店）', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '今日刺身：RTX 4090 · i9-14900K · 内存条（含服务费）。刺身即正义。';
      body.append(p);
      this.row(body, '🖥️ 来一份电脑刺身', '12 RP', () => {
        const res = this.onEat({ id: 'pc', cost: 12, name: '电脑刺身' });
        this.toast(res);
        this.setRp(systems.rp);
      });
    });
  }

  baozi() {
    this.openModal('鬼包子', (body) => {
      this.row(body, '👻 鬼包子（吃了跑得快）', '6 RP', () => {
        const res = this.onEat({ id: 'baozi', cost: 6, name: '鬼包子' });
        this.toast(res);
        this.setRp(systems.rp);
      });
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '码力王国自习室在二楼：出店门从旁边的楼梯上去。';
      body.append(p);
    });
  }

  birdPen() {
    this.openModal('鸡鸭鹅观赏区', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '鸡会打鸣，鸭会摆尾，鹅会追人。观赏免费，投喂自负。';
      body.append(p);
      this.row(body, '🌽 投喂一把玉米', '3 RP', () => {
        const res = this.onEat({ id: 'corn', cost: 3, name: '玉米' });
        this.toast(res);
        this.setRp(systems.rp);
      });
    });
  }

  homeDoor(skinId, skinName, isOwn) {
    this.openModal(isOwn ? `${skinName}的家 · 回家` : `${skinName}的家`, (body) => {
      if (isOwn) {
        this.row(body, '🏠 回家（进入自己的家）', '', () => {
          this.closeModal();
          this.onGoHome(skinId);
        });
      }
      this.row(body, '🚪 串门（去TA家里看看）', '', () => {
        this.closeModal();
        this.onVisit(skinId);
      });
      if (!isOwn) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '串门请文明：别人家的东西不能带走。';
        body.append(p);
      }
    });
  }

  tank(isOwn) {
    this.openModal(isOwn ? '生态管' : '生态管 · 别人家', (body, ui) => {
      // 别人家的生态管只让看：不列自家宠物，也拿不走
      if (!isOwn) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '管里养着别人家的几只宠物，正贴着玻璃看你。看看就好，别人家的东西不能带走。';
        body.append(p);
        this.row(body, '👀 隔着玻璃看看', '', () => ui.toast('它们冲你吐了个泡泡'));
        return;
      }
      if (!systems.pets.length) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '里面空空如也。去步行街的宠物店买种子，或去码头抓生蚝吧。';
        body.append(p);
        return;
      }
      const head = document.createElement('p');
      head.className = 'm-note';
      head.textContent = `共 ${systems.pets.length} 只 · 产出 ${systems.rate} RP/分钟`;
      body.append(head);
      const counts = {};
      systems.pets.forEach((p, i) => {
        const key = `${p.kind}|${p.tier}`;
        if (!counts[key]) counts[key] = { info: PET_INFO[p.kind].tiers[p.tier], kind: p.kind, idxs: [] };
        counts[key].idxs.push(i);
      });
      for (const k of Object.keys(counts)) {
        const c = counts[k];
        this.row(body, `✨ ${c.info.n} × ${c.idxs.length}`, `${c.info.rate} RP/分/只`, () => {
          const p = document.createElement('p');
          p.className = 'm-note';
          p.textContent = '点击「放生一只」会送走一只（没有退款）。';
          p.id = 'releaseNote';
          const old = body.querySelector('#releaseNote');
          if (old) old.remove();
          body.append(p);
          const btn = this.row(body, `放生一只${c.info.n}`, '', () => {
            systems.removePet(c.idxs.pop());
            systems.save();
            this.toast('放生成功，江湖再见');
            this.setRp(systems.rp);
            this.onTankChange?.();
            this.tank(isOwn);
          }, 'danger');
          btn.id = 'releaseBtn';
        });
      }
    });
  }

  /* ---------- 我的资料 ---------- */

  profile() {
    const p = auth.profile;
    if (!p) {
      this.toast('还没有登录');
      return;
    }
    this.openModal('我的资料', (body, ui) => {
      const how = { phone: '手机号注册', email: '邮箱注册', github: 'GitHub 注册', system: '系统自带' }[p.method] || p.method;
      const info = document.createElement('p');
      info.className = 'm-note';
      info.textContent = `UID ${p.uid}${p.admin ? '（系统管理员）' : ''} · ${how} · 性别：${GENDERS[p.gender] || '不显示'}`;
      body.append(info);

      // 昵称
      const nickLabel = document.createElement('div');
      nickLabel.className = 'm-label';
      nickLabel.textContent = '昵称';
      const nick = document.createElement('input');
      nick.className = 'm-input';
      nick.maxLength = 12;
      nick.value = p.nickname;
      body.append(nickLabel, nick);
      ui.row(body, '保存昵称', '', () => {
        const r = auth.setNickname(nick.value);
        if (!r.ok) return ui.toast(r.msg);
        ui.toast(`昵称已改为「${r.profile.nickname}」`);
        ui.onProfile?.();
      });

      // 性别
      const genderLabel = document.createElement('div');
      genderLabel.className = 'm-label';
      genderLabel.textContent = '性别';
      const seg = document.createElement('div');
      seg.className = 'm-seg';
      let curGender = p.gender || 'hidden';
      const opts = ['male', 'female', 'other', 'hidden'];
      const btns = opts.map((g) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = GENDERS[g];
        if (g === curGender) b.classList.add('on');
        b.addEventListener('click', () => {
          const r = auth.setGender(g);
          if (!r.ok) return ui.toast(r.msg);
          curGender = g;
          btns.forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
          info.textContent = `UID ${p.uid}${p.admin ? '（系统管理员）' : ''} · ${how} · 性别：${GENDERS[g]}`;
          ui.toast(`性别已设为「${GENDERS[g]}」`);
        });
        seg.appendChild(b);
        return b;
      });
      body.append(genderLabel, seg);

      // 简介
      const bioLabel = document.createElement('div');
      bioLabel.className = 'm-label';
      bioLabel.textContent = '个人简介';
      const fmtSeg = document.createElement('div');
      fmtSeg.className = 'm-seg';
      let curType = p.bioType === 'md' ? 'md' : 'text';
      const fmtBtns = [];
      const fmtBuild = () => {
        fmtSeg.innerHTML = '';
        const items = [['text', '纯文本'], ['md', 'Markdown']];
        for (const [v, label] of items) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          if (v === curType) b.classList.add('on');
          b.addEventListener('click', () => {
            curType = v;
            fmtBtns.forEach((x) => x.classList.toggle('on', x.dataset.fmt === v));
            drawPreview();
          });
          b.dataset.fmt = v;
          fmtBtns.push(b);
          fmtSeg.appendChild(b);
        }
      };
      body.append(bioLabel, fmtSeg);

      const bio = document.createElement('textarea');
      bio.className = 'm-bio';
      bio.maxLength = 500;
      bio.value = p.bio || '';
      bio.placeholder = '写点自我介绍吧（最多 500 字）';
      const counter = document.createElement('div');
      counter.className = 'm-counter';
      const updCounter = () => (counter.textContent = `${bio.value.length} / 500`);
      bio.addEventListener('input', () => { updCounter(); drawPreview(); });

      const previewWrap = document.createElement('div');
      const drawPreview = () => {
        previewWrap.innerHTML = '';
        if (!bio.value.trim()) return;
        if (curType === 'md') {
          const box = document.createElement('div');
          box.className = 'm-bio-preview md';
          box.innerHTML = renderMd(bio.value);
          previewWrap.append(box);
        } else {
          const box = document.createElement('div');
          box.className = 'm-bio-preview';
          box.textContent = bio.value;
          previewWrap.append(box);
        }
      };
      body.append(bio, counter, previewWrap);
      fmtBuild();
      updCounter();
      drawPreview();

      ui.row(body, '保存简介', '', () => {
        const r = auth.setBio(bio.value, curType);
        if (!r.ok) return ui.toast(r.msg);
        ui.toast('简介已保存');
        drawPreview();
      });

      ui.row(body, '退出登录', '', () => {
        auth.logout();
        ui.closeModal();
        ui.onLogout?.();
      }, 'danger');
    });
  }

  desk() {
    this.openModal('书桌', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '桌上摊着五三、错题本和一台风扇。';
      body.append(p);
      this.row(body, '✍️ 学习一会儿', '', () => this.onSleep('desk'));
      this.row(body, '😴 趴着睡一觉（收取 1 分钟产出）', '', () => this.onSleep('deskNap'));
    });
  }

  bed() {
    this.openModal('床', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '被子蓬松，枕头刚拍过，还有一点阳光的味道。';
      body.append(p);
      this.row(body, '😴 睡一觉（收取 1 分钟宠物产出）', '', () => this.onSleep('bed'));
    });
  }

  sofa() {
    this.openModal('沙发', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '一坐下去就会发出「塌——」的声音的那种好沙发。';
      body.append(p);
      this.row(body, '🛋️ 瘫一会儿', '', () => this.onSleep('sofa'));
    });
  }

  table() {
    this.openModal('餐桌', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '桌上有果盘和一杯温开水。';
      body.append(p);
      this.row(body, '🍽️ 吃点水果', '', () => this.onSleep('fruit'));
    });
  }
}
