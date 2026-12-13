// 登录 / 注册页面（叠在 3D 画面上）。

import { auth, METHODS } from './auth.js';

const $ = (id) => document.getElementById(id);

export class AuthUI {
  constructor({ onSuccess, onLogout }) {
    this.root = $('authScreen');
    this.onSuccess = onSuccess;
    this.onLogout = onLogout;
    this.mode = 'login';
    this.method = 'oic'; // 默认推荐 oi-coding（注册有奖励）

    for (const id of ['authTabLogin', 'authTabRegister']) {
      $(id).addEventListener('click', () => {
        this.mode = id === 'authTabLogin' ? 'login' : 'register';
        this.sync();
      });
    }
    for (const el of document.querySelectorAll('#authMethods .auth-method')) {
      el.addEventListener('click', () => {
        this.method = el.dataset.method;
        this.sync();
      });
    }
    $('authSubmit').addEventListener('click', () => this.submit());
    for (const id of ['authAccount', 'authPassword', 'authNickname']) {
      $(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.submit();
      });
    }
    $('authGithub').addEventListener('click', async () => {
      const r = await auth.loginWithGitHub();
      if (!r.ok) this.error(r.msg);
    });
    $('authSwitch').addEventListener('click', () => {
      this.mode = this.mode === 'login' ? 'register' : 'login';
      this.sync();
    });
  }

  get visible() {
    return !this.root.classList.contains('hidden');
  }

  show(mode = 'login') {
    this.mode = mode;
    this.root.classList.remove('hidden');
    this.sync();
    setTimeout(() => $('authAccount').focus(), 50);
  }

  hide() {
    this.root.classList.add('hidden');
  }

  error(msg) {
    const el = $('authError');
    el.textContent = msg || '';
    el.classList.toggle('show', !!msg);
  }

  sync() {
    $('authTabLogin').classList.toggle('on', this.mode === 'login');
    $('authTabRegister').classList.toggle('on', this.mode === 'register');
    for (const el of document.querySelectorAll('#authMethods .auth-method')) {
      el.classList.toggle('on', el.dataset.method === this.method);
    }
    const info = METHODS[this.method];
    $('authAccount').placeholder = info.accountName;
    const isOj = !info.local;
    $('authPassword').placeholder = isOj ? `${info.label} 的密码` : '密码（至少 6 位）';
    $('authNicknameWrap').classList.toggle('hidden', this.mode !== 'register' && isOj);
    $('authSubmit').textContent = isOj ? `${info.label} 验证并进入` : this.mode === 'login' ? '登 录' : '注册并进入';
    $('authHint').textContent = this.mode === 'login' ? '还没有账号？' : '已经有账号了？';
    $('authSwitch').textContent = this.mode === 'login' ? '去注册' : '去登录';
    $('authPriority').classList.toggle('hidden', this.method !== 'oic');
    $('authPriority').textContent = `⭐ 推荐：优先使用 oi-coding 注册，可送 ${METHODS.oic.bonus} 积分`;
    this.error('');
  }

  async submit() {
    this.error('');
    const payload = {
      method: this.method,
      account: $('authAccount').value,
      password: $('authPassword').value,
    };
    const busy = $('authSubmit');
    busy.disabled = true;
    busy.style.opacity = '0.6';
    let r;
    try {
      r = this.mode === 'login' ? await auth.login(payload) : await auth.register({ ...payload, nickname: $('authNickname').value });
    } catch (e) {
      r = { ok: false, msg: '出了点小问题：' + (e && e.message || e) };
    }
    busy.disabled = false;
    busy.style.opacity = '';
    if (!r.ok) {
      this.error(r.msg);
      return;
    }
    this.hide();
    $('authPassword').value = '';
    this.onSuccess(r.profile, r.msg);
  }
}
