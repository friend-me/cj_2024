// 账号系统。
//  - 本地方式：手机号 / 邮箱（浏览器本地存档；接上后端后可迁移）
//  - OJ 方式：oi-coding / HexOJ —— 服务器（server/server.mjs）代为向 Hydro OJ 验证账密
//  - GitHub：需要服务器配置 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET
// 优先使用 oi-coding 注册：首次成功登录送 200 积分（RP）。

import { systems } from './systems.js';

const ACCOUNTS_KEY = 'cj2024.accounts';
const SESSION_KEY = 'cj2024.session';

const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const OJ_BONUS = 200; // oi-coding 注册奖励

export const METHODS = {
  phone: { label: '手机号', local: true, accountName: '手机号' },
  email: { label: '邮箱', local: true, accountName: '邮箱' },
  oic: { label: 'oi-coding', local: false, accountName: 'oi-coding 用户名', oj: 'oic', bonus: OJ_BONUS },
  hexoj: { label: 'HexOJ', local: false, accountName: 'HexOJ 用户名', oj: 'hexoj', bonus: 0 },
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
    if (method === 'phone' && !PHONE_RE.test(account)) return '手机号格式不对（需要 11 位大陆手机号）';
    if (method === 'email' && !EMAIL_RE.test(account)) return '邮箱格式不对';
    if (typeof password !== 'string' || password.length < 6) return '密码至少 6 位';
    if (nickname !== undefined && (nickname.trim().length < 1 || nickname.trim().length > 12)) return '昵称需要 1~12 个字';
    return null;
  }

  /** 通用注册：本地方式直接建号；OJ 方式先经服务器验证再建号。 */
  async register({ method, account, password, nickname }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info) return { ok: false, msg: '注册方式不对' };

    if (info.local) {
      const err = Auth.validateLocal({ method, account, password, nickname });
      if (err) return { ok: false, msg: err };
      if (this.data.accounts.some((a) => a.account === account)) return { ok: false, msg: '这个账号已经注册过了，直接登录吧' };
      const user = { uid: this.data.nextUid++, account, method, hash: await hash(password), nickname: (nickname || `玩家${Math.floor(Math.random() * 9000 + 1000)}`).trim(), created: Date.now() };
      this.data.accounts.push(user);
      this._save();
      this._loginAs(user);
      return { ok: true, profile: this.profile, msg: `注册成功！你的 UID 是 ${user.uid}` };
    }

    // OJ 方式：验证由服务器完成；昵称默认用 OJ 用户名
    const r = await this._ojLogin(method, account, password);
    if (!r.ok) return r;
    return this._registerOj(method, account, r.msg, nickname);
  }

  async login({ method, account, password }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info) return { ok: false, msg: '登录方式不对' };

    if (info.local) {
      if (!account) return { ok: false, msg: `请输入${info.accountName}` };
      const user = this.data.accounts.find((a) => a.account === account && a.method === method);
      // 对不存在/存在两种情况都做同等的哈希计算，避免时间差泄露账号是否存在
      const h = await hash(password);
      const ref = user ? user.hash : await hash('no-such-account');
      if (!user || h !== ref) return { ok: false, msg: '账号或密码不对' };
      this._loginAs(user);
      return { ok: true, profile: this.profile, msg: `欢迎回来，${user.nickname}（UID ${user.uid}）` };
    }

    const r = await this._ojLogin(method, account, password);
    if (!r.ok) return r;
    return this._registerOj(method, account, r.msg);
  }

  /** OJ 账密 → 服务器代理验证。 */
  async _ojLogin(method, uname, password) {
    const info = METHODS[method];
    if (!uname || !password) return { ok: false, msg: `请输入${info.accountName}和密码` };
    let res;
    try {
      res = await fetch(`${(window.GAME_CONFIG && window.GAME_CONFIG.serverUrl) || ''}/api/auth/${info.oj}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uname, password }),
      });
    } catch (e) {
      return { ok: false, msg: '游戏服务器没连上：请先启动 server/server.mjs（需要 Node.js）' };
    }
    if (!res.ok) return { ok: false, msg: `服务器异常（HTTP ${res.status}）` };
    const r = await res.json();
    if (!r.ok) {
      const msgs = {
        'no-user': `${info.label} 上没有这个账号哦`,
        'wrong-pass': '密码不对',
        network: `${info.label} 网站暂时连不上，稍后再试`,
        empty: '请输入账号和密码',
      };
      return { ok: false, msg: msgs[r.reason] || `验证失败（${r.reason || '未知原因'}）` };
    }
    return { ok: true, msg: `${info.label} 验证通过` };
  }

  /** 已通过 OJ 验证：本地建号（首见）或直接登录（回访）。 */
  _registerOj(method, uname, verifiedMsg, nickname) {
    const account = `${method}:${uname}`;
    let user = this.data.accounts.find((a) => a.account === account);
    if (!user) {
      user = { uid: this.data.nextUid++, account, method, hash: null, nickname: (nickname || uname).trim().slice(0, 12), created: Date.now() };
      this.data.accounts.push(user);
      this._save();
      this._loginAs(user);
      if (method === 'oic') {
        // 优先使用 oi-coding 注册：送 200 积分（一次性）
        systems.rp += METHODS.oic.bonus;
        systems.save();
        return { ok: true, profile: this.profile, msg: `oi-coding 账号绑定成功！UID ${user.uid}，注册奖励 +${METHODS.oic.bonus} 积分（RP）` };
      }
      return { ok: true, profile: this.profile, msg: `${METHODS[method].label} 账号绑定成功！你的 UID 是 ${user.uid}` };
    }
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
      return this._registerOj('github', t.login, 'GitHub 验证通过');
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

  setNickname(name) {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    const n = name.trim();
    if (n.length < 1 || n.length > 12) return { ok: false, msg: '昵称需要 1~12 个字' };
    p.nickname = n;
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
