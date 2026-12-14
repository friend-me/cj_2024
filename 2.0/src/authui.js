// 登录 / 注册页面（叠在 3D 画面上）。

import { auth, METHODS } from './auth.js';

const $ = (id) => document.getElementById(id);

export class AuthUI {
  constructor({ onSuccess, onLogout }) {
    this.root = $('authScreen');
    this.onSuccess = onSuccess;
    this.onLogout = onLogout;
    this.mode = 'login';
    this.method = 'uid'; // 默认 UID 登录

    for (const id of ['authTabLogin', 'authTabRegister']) {
      $(id).addEventListener('click', () => {
        this.mode = id === 'authTabLogin' ? 'login' : 'register';
        // 注册不能用 UID（UID 是注册后分配的），切到注册时自动换成手机号
        if (this.mode === 'register' && this.method === 'uid') this.method = 'phone';
        this.sync();
      });
    }
    for (const el of document.querySelectorAll('#authMethods .auth-method')) {
      el.addEventListener('click', () => {
        const m = el.dataset.method;
        // 注册模式下 UID 不可选
        if (this.mode === 'register' && m === 'uid') return;
        this.method = m;
        this.sync();
      });
    }
    $('authSubmit').addEventListener('click', () => this.submit());
    $('authTogglePwd').addEventListener('click', () => {
      const input = $('authPassword');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      $('authTogglePwd').classList.toggle('on', show);
      $('authTogglePwd').setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
      $('authTogglePwd').title = show ? '隐藏密码' : '显示密码';
    });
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
    $('authPassword').type = 'password';
    $('authTogglePwd').classList.remove('on');
    $('authTogglePwd').setAttribute('aria-label', '显示密码');
    $('authTogglePwd').title = '显示密码';
  }

  error(msg) {
    const el = $('authError');
    el.textContent = msg || '';
    el.classList.toggle('show', !!msg);
  }

  sync() {
    $('authTabLogin').classList.toggle('on', this.mode === 'login');
    $('authTabRegister').classList.toggle('on', this.mode === 'register');
    $('authTabLogin').setAttribute('aria-selected', String(this.mode === 'login'));
    $('authTabRegister').setAttribute('aria-selected', String(this.mode === 'register'));
    for (const el of document.querySelectorAll('#authMethods .auth-method')) {
      const m = el.dataset.method;
      // 注册模式下 UID 不可选：灰掉并禁止点击外观
      const disabled = this.mode === 'register' && m === 'uid';
      el.classList.toggle('disabled', disabled);
      el.classList.toggle('on', !disabled && m === this.method);
      el.setAttribute('aria-pressed', String(!disabled && m === this.method));
      el.setAttribute('aria-disabled', String(disabled));
    }
    const info = METHODS[this.method];
    const account = $('authAccount');
    account.placeholder = info.accountName;
    account.type = this.method === 'email' ? 'email' : this.method === 'phone' ? 'tel' : 'text';
    account.inputMode = this.method === 'uid' ? 'numeric' : this.method === 'phone' ? 'tel' : this.method === 'email' ? 'email' : 'text';
    $('authAccountLabel').textContent = `${info.label}账号`;
    $('authPassword').placeholder = '至少 6 位密码';
    $('authNicknameWrap').classList.toggle('hidden', this.mode !== 'register');
    $('authSubmit').textContent = this.mode === 'login' ? '登录并进入世界' : '注册并进入世界';
    $('authHint').textContent = this.mode === 'login' ? '还没有账号？' : '已经有账号了？';
    $('authSwitch').textContent = this.mode === 'login' ? '去注册' : '去登录';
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
    busy.classList.add('busy');
    busy.setAttribute('aria-busy', 'true');
    let r;
    try {
      r = this.mode === 'login' ? await auth.login(payload) : await auth.register({ ...payload, nickname: $('authNickname').value });
    } catch (e) {
      r = { ok: false, msg: '出了点小问题：' + (e && e.message || e) };
    }
    busy.disabled = false;
    busy.classList.remove('busy');
    busy.removeAttribute('aria-busy');
    if (!r.ok) {
      this.error(r.msg);
      return;
    }
    this.hide();
    $('authPassword').value = '';
    this.onSuccess(r.profile, r.msg);
  }
}
