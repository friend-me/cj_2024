// 账号系统。
//  - 本地方式：UID / 手机号 / 邮箱（浏览器本地存档；接上后端后可迁移）
//    · 注册只能用手机号或邮箱（注册后系统分配一个 UID）
//    · 登录可以用 UID、手机号或邮箱 + 密码
//  - GitHub：需要服务器配置 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET

import { systems } from './systems.js';
// 注：systems 仍用于 GitHub 首次登录的欢迎奖励（见 _registerGithub）。

const ACCOUNTS_KEY = 'cj2024.accounts';
const SESSION_KEY = 'cj2024.session';

const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UID_RE = /^\d+$/;

export const METHODS = {
  uid: { label: 'UID', local: true, accountName: 'UID（数字）' },
  phone: { label: '手机号', local: true, accountName: '手机号' },
  email: { label: '邮箱', local: true, accountName: '邮箱' },
};

export const GENDERS = {
  male: '男',
  female: '女',
  other: '其他',
  hidden: '不显示',
};

async function hash(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cj2024::' + text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function newSession(state) {
  state.session = { at: Date.now(), uid: state.profile.uid };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
  } catch (e) {
    /* session only */
  }
}

class Auth {
  constructor() {
    this.data = this._load();
    this.session = null;
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY));
      if (s && this.data.accounts.some((a) => a.uid === s.uid)) this.session = s;
    } catch (e) {
      /* no session */
    }
  }

  _load() {
    try {
      const d = JSON.parse(localStorage.getItem(ACCOUNTS_KEY));
      if (d && Array.isArray(d.accounts)) return d;
    } catch (e) {
      /* corrupted: start fresh */
    }
    // UID 0 是系统自带管理员，不开放注册
    return { nextUid: 1, accounts: [{ uid: 0, nickname: '系统管理员', method: 'system', admin: true }] };
  }

  _save() {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(this.data));
    } catch (e) {
      /* storage unavailable: session only */
    }
  }

  get profile() {
    if (!this.session) return null;
    return this.data.accounts.find((a) => a.uid === this.session.uid) || null;
  }

  static validateLocal({ method, account, password, nickname }) {
    if (method === 'uid') {
      if (!UID_RE.test(account)) return 'UID 只能是数字';
    } else if (method === 'phone') {
      if (!PHONE_RE.test(account)) return '手机号格式不对（需要 11 位大陆手机号）';
    } else if (method === 'email') {
      if (!EMAIL_RE.test(account)) return '邮箱格式不对';
    }
    if (typeof password !== 'string' || password.length < 6) return '密码至少 6 位';
    if (nickname !== undefined && (nickname.trim().length < 1 || nickname.trim().length > 12)) return '昵称需要 1~12 个字';
    return null;
  }

  /** 注册：只能用手机号或邮箱（注册后系统分配 UID）。UID 本身不能用来注册。 */
  async register({ method, account, password, nickname }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info || !info.local) return { ok: false, msg: '注册方式不对' };
    if (method === 'uid') return { ok: false, msg: 'UID 不能用来注册：请用手机号或邮箱注册，注册后会自动分配 UID' };
    const err = Auth.validateLocal({ method, account, password, nickname });
    if (err) return { ok: false, msg: err };
    if (this.data.accounts.some((a) => a.account === account)) return { ok: false, msg: '这个账号已经注册过了，直接登录吧' };
    const user = {
      uid: this.data.nextUid++,
      account,
      method,
      hash: await hash(password),
      nickname: (nickname || `玩家${Math.floor(Math.random() * 9000 + 1000)}`).trim(),
      gender: 'hidden',
      bio: '',
      bioType: 'text',
      created: Date.now(),
    };
    this.data.accounts.push(user);
    this._save();
    this._loginAs(user);
    return { ok: true, profile: this.profile, msg: `注册成功！你的 UID 是 ${user.uid}（以后可以用 UID 登录）` };
  }

  async login({ method, account, password }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info || !info.local) return { ok: false, msg: '登录方式不对' };
    if (!account) return { ok: false, msg: `请输入${info.accountName}` };

    let user;
    if (method === 'uid') {
      const uid = Number(account);
      user = this.data.accounts.find((a) => a.uid === uid);
    } else {
      user = this.data.accounts.find((a) => a.account === account && a.method === method);
    }
    // 对不存在/存在两种情况都做同等的哈希计算，避免时间差泄露账号是否存在
    const h = await hash(password);
    const ref = user ? user.hash : await hash('no-such-account');
    if (!user || h !== ref) return { ok: false, msg: '账号或密码不对' };
    this._loginAs(user);
    return { ok: true, profile: this.profile, msg: `欢迎回来，${user.nickname}（UID ${user.uid}）` };
  }

  _loginAs(user) {
    this.session = { uid: user.uid, at: Date.now() };
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(this.session));
    } catch (e) {
      /* session only */
    }
  }

  /** GitHub OAuth（需要服务器配置）：带票据回来后调这个完成登录。 */
  async loginWithGitHubTicket(ticketB64) {
    try {
      const t = JSON.parse(atob(ticketB64.replace(/-/g, '+').replace(/_/g, '/')));
      if (!t.login || t.exp < Date.now()) return { ok: false, msg: 'GitHub 登录票据无效或已过期' };
      return this._registerGithub(t.login);
    } catch (e) {
      return { ok: false, msg: 'GitHub 登录票据解析失败' };
    }
  }

  async loginWithGitHub() {
    const cfg = window.GAME_CONFIG || {};
    let base = cfg.serverUrl || '';
    if (!base) {
      // 同源探测：server.mjs 托管时 /api/health 可用
      try {
        const h = await fetch('/api/health');
        const j = await h.json();
        if (!j.github) return { ok: false, msg: 'GitHub 登录需要在服务器设置 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET 环境变量' };
      } catch (e) {
        return { ok: false, msg: 'GitHub 登录需要游戏服务器（server/server.mjs）支持' };
      }
    }
    location.href = `${base}/api/auth/github/start`;
    return { ok: true, pending: true };
  }

  /** GitHub 验证通过：本地建号（首见，送欢迎奖励）或直接登录（回访）。 */
  _registerGithub(login) {
    const account = `github:${login}`;
    let user = this.data.accounts.find((a) => a.account === account);
    if (!user) {
      user = {
        uid: this.data.nextUid++,
        account,
        method: 'github',
        hash: null,
        nickname: login.trim().slice(0, 12),
        gender: 'hidden',
        bio: '',
        bioType: 'text',
        created: Date.now(),
      };
      this.data.accounts.push(user);
      this._save();
      this._loginAs(user);
      systems.rp += 50;
      systems.save();
      return { ok: true, profile: this.profile, msg: `GitHub 账号绑定成功！UID ${user.uid}，欢迎奖励 +50 RP` };
    }
    this._loginAs(user);
    return { ok: true, profile: this.profile, msg: `欢迎回来，${user.nickname}（UID ${user.uid}）` };
  }

  setNickname(name) {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    const n = name.trim();
    if (n.length < 1 || n.length > 12) return { ok: false, msg: '昵称需要 1~12 个字' };
    p.nickname = n;
    this._save();
    return { ok: true, profile: p };
  }

  setGender(gender) {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    if (!GENDERS[gender]) return { ok: false, msg: '性别选项不对' };
    p.gender = gender;
    this._save();
    return { ok: true, profile: p };
  }

  setBio(bio, type = 'text') {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    p.bio = String(bio || '').slice(0, 500);
    p.bioType = type === 'md' ? 'md' : 'text';
    this._save();
    return { ok: true, profile: p };
  }

  logout() {
    this.session = null;
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* ignore */
    }
  }
}

export const auth = new Auth();
