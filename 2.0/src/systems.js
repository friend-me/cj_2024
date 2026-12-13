// RP economy, pets, gacha and persistence. A plain singleton the world / UI both read.

const SAVE_KEY = 'stickman.save2';

export const PET_INFO = {
  melon: {
    name: '瓜球',
    tiers: [
      { n: '小瓜球', rate: 1, color: 0x8fe06a, size: 0.16 },
      { n: '大瓜球', rate: 3, color: 0x5cc24e, size: 0.24 },
      { n: '千年大瓜球', rate: 10, color: 0x4aa3e0, size: 0.34 },
      { n: '万年大瓜球', rate: 25, color: 0xffd24a, size: 0.46 },
    ],
  },
  oyster: {
    name: '生蚝',
    tiers: [
      { n: '小蚝球', rate: 2, color: 0xb9a88f, size: 0.16 },
      { n: '生蚝精', rate: 6, color: 0x7fd6a0, size: 0.22 },
      { n: '千年生蚝精', rate: 16, color: 0x6fb8ff, size: 0.3 },
      { n: '万年生蚝精', rate: 40, color: 0xffc23a, size: 0.4 },
    ],
  },
};

export const SEED_COST = 10; // 盲盒种子
export const OYSTER_COST = 5; // 抓生蚝开场费
export const MELON_ODDS = [0.5, 0.25, 0.125, 0.105, 0.02]; // 最后一档 = 种子坏了
export const OYSTER_ODDS = [0.55, 0.25, 0.13, 0.07];
export const OYSTER_BONUS = [2, 6, 15, 35]; // 抓上来立刻到手的 RP

class Systems {
  constructor() {
    this.rp = 20;
    this.pets = []; // { kind, tier }
    this.acc = 0;
    this.magicT = 0;
    this._dirty = false;
    this._saveT = 0;
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s) {
        this.rp = Number(s.rp) || 0;
        if (Array.isArray(s.pets)) this.pets = s.pets.filter((p) => PET_INFO[p.kind] && PET_INFO[p.kind].tiers[p.tier]);
      }
    } catch (e) {
      /* no save: fresh start */
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ rp: this.rp, pets: this.pets }));
      this._dirty = false;
    } catch (e) {
      /* storage unavailable: session only */
    }
  }

  /** Total RP per minute across all pets. */
  get rate() {
    let r = 0;
    for (const p of this.pets) r += PET_INFO[p.kind].tiers[p.tier].rate;
    return r;
  }

  /**
   * @param dt seconds
   * @param ev { inMagic?: boolean } — CCF taxes the brave
   */
  update(dt, ev = {}) {
    this.acc += (this.rate * dt) / 60;
    if (this.acc >= 0.1) {
      this.rp += this.acc;
      this.acc = 0;
      this._dirty = true;
    }
    if (this._dirty) {
      this._saveT += dt;
      if (this._saveT >= 3) {
        this._saveT = 0;
        this.save();
      }
    }
    if (ev.inMagic) {
      this.magicT += dt;
      while (this.magicT >= 2) {
        this.magicT -= 2;
        if (this.rp >= 1) this.rp -= 1;
        this.save(); // 扣钱是大事，立刻落盘
        this.onTax?.();
      }
    } else {
      this.magicT = 0;
    }
  }

  roll(weights) {
    let x = Math.random();
    for (let i = 0; i < weights.length; i++) {
      x -= weights[i];
      if (x < 0) return i;
    }
    return weights.length - 1;
  }

  /** Seed blind box: returns { kind:'melon', tier } | null (2% dud). */
  buySeed() {
    if (this.rp < SEED_COST) return { ok: false, msg: `RP 不够啦，还差 ${Math.ceil(SEED_COST - this.rp)} RP` };
    this.rp -= SEED_COST;
    const t = this.roll(MELON_ODDS);
    this.save();
    if (t >= 4) return { ok: true, pet: null, msg: '种子坏了……（-10 RP）' };
    const pet = { kind: 'melon', tier: t };
    this.pets.push(pet);
    this.save();
    return { ok: true, pet, msg: `种出了 ${PET_INFO.melon.tiers[t].n}！已放进家里的生态管` };
  }

  addPet(kind, tier) {
    const pet = { kind, tier };
    this.pets.push(pet);
    this.save();
    return pet;
  }

  removePet(idx) {
    if (idx < 0 || idx >= this.pets.length) return null;
    return this.pets.splice(idx, 1)[0];
  }
}

export const systems = new Systems();
