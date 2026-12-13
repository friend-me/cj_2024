// 冲奖王朝：2024 —— 游戏服务器（零依赖，Node.js >= 16 直接运行）
//
//   node server/server.mjs            （默认 http://localhost:3000）
//   PORT=8080 node server/server.mjs
//
// 职责：
//   1. 托管游戏静态文件（同源，客户端 config.js 的 serverUrl 留空即用）
//   2. OJ 登录代理：浏览器有跨域限制，由服务器代为向两家 Hydro OJ 验证账密
//        POST /api/auth/oic   { uname, password }  → www.oi-coding.cn（Hydro）
//        POST /api/auth/hexoj { uname, password }  → oj.hex-c.uk（Hydro）
//      验证成功 = 302 且 Location 回到 /discuss（oi-coding）或 Set-Cookie 带 sid（HexOJ）
//   3. GitHub OAuth 登录（可选）：设置环境变量 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET 后生效
//        GET /api/auth/github/start  → 跳转 GitHub 授权
//        GET /api/auth/github/callback?code=... → 换取用户信息后带回游戏

import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0';

const OJ = {
  oic: {
    label: 'oi-coding',
    base: 'https://www.oi-coding.cn',
    warmup: '/discuss', // 先访问拿会话
    success: (loc) => (loc || '').startsWith('/discuss'), // Hydro 登录成功 302 回讨论区
  },
  hexoj: {
    label: 'HexOJ',
    base: 'https://oj.hex-c.uk',
    warmup: '/login',
    success: () => true, // HexOJ 以 Set-Cookie sid 为准，见 verify()
  },
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
const json = (res, obj) => send(res, 200, JSON.stringify(obj));

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

/** 极简 HTTPS 请求：手动跟进首跳、合并 Cookie（无第三方依赖）。 */
function request(url, { method = 'GET', body = null, headers = {}, cookie = '' } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method,
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...headers,
        },
      },
      (res) => {
        const setCookies = [].concat(res.headers['set-cookie'] || []);
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          data += c;
          if (data.length > 5e6) res.destroy();
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, setCookies, body: data }));
      },
    );
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('timeout')));
    if (body) req.write(body);
    req.end();
  });
}

function cookieOf(setCookies, name) {
  for (const c of setCookies) {
    const m = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return null;
}
function mergeCookies(oldCookie, setCookies) {
  const jar = new Map();
  for (const pair of (oldCookie || '').split(';').filter(Boolean)) {
    const i = pair.indexOf('=');
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  for (const c of setCookies) {
    const head = c.split(';')[0];
    const i = head.indexOf('=');
    if (i > 0) jar.set(head.slice(0, i).trim(), head.slice(i + 1).trim());
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * 用一组账密走一次 Hydro OJ 的登录。
 * 返回 { ok, reason }。ok = 该 OJ 认这组账密。
 */
async function hydroLogin(kind, uname, password) {
  const cfg = OJ[kind];
  try {
    // 1. 拿会话 Cookie（Hydro 会在首页响应里发 sid）
    const warm = await request(cfg.base + cfg.warmup);
    let cookie = mergeCookies('', warm.setCookies);
    const sid = cookieOf(warm.setCookies, 'sid');
    if (!sid) {
      // 有的部署把 sid 放在 HTML 的隐藏域里，兜底抓一次
      const m = /name="sid"\s+value="([^"]+)"/.exec(warm.body);
      if (m) cookie = mergeCookies(cookie + (cookie ? '; ' : '') + `sid=${m[1]}`, []);
    }

    // 2. POST 登录表单（与站点前端表单字段一致，禁止自动跟随 302 以便判定）
    const form =
      kind === 'oic'
        ? `uname=${encodeURIComponent(uname)}&password=${encodeURIComponent(password)}&tfa=authnChallenge`
        : `uname=${encodeURIComponent(uname)}&password=${encodeURIComponent(password)}&rememberme=on&tfa=&authnChallenge=&login_submit=${encodeURIComponent('登录')}`;
    const post = await request(cfg.base + '/login', {
      method: 'POST',
      body: form,
      cookie,
      headers: { Referer: cfg.base + (kind === 'hexoj' ? '/login' : '/discuss'), Origin: cfg.base },
    });
    cookie = mergeCookies(cookie, post.setCookies);

    // 3. 判定：302 回讨论区 / 带 sid 会话 = 成功；Hydro 对不存在的账号返回 404 错误页
    if (post.status === 302 && cfg.success(post.headers.location) && (cookieOf(post.setCookies, 'sid') || cookieOf(post.setCookies, 'login-uid'))) {
      return { ok: true };
    }
    if (kind === 'hexoj' && post.status === 302 && /sid=/.test(post.setCookies.join(';')) && !/error|login/.test(post.headers.location || '')) {
      return { ok: true };
    }
    // 登录后真的拉一次需要登录的页面，确认会话有效（双保险）
    const check = await request(cfg.base + '/discuss', { cookie });
    const logged = /logout|logout"/i.test(check.body) && check.status === 200;
    if (logged) return { ok: true };
    const reason = post.status === 404 ? 'no-user' : post.status === 403 ? 'wrong-pass' : `status-${post.status}`;
    return { ok: false, reason };
  } catch (e) {
    return { ok: false, reason: 'network', detail: String(e && e.message || e) };
  }
}

/* ---------- GitHub OAuth（可选） ---------- */

function ghConfigured() {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

async function githubTicket(code) {
  const tokenRes = await request('https://github.com/login/oauth/access_token', {
    method: 'POST',
    body: `client_id=${encodeURIComponent(process.env.GITHUB_CLIENT_ID)}&client_secret=${encodeURIComponent(process.env.GITHUB_CLIENT_SECRET)}&code=${encodeURIComponent(code)}`,
    headers: { Accept: 'application/json' },
  });
  const tok = JSON.parse(tokenRes.body || '{}');
  if (!tok.access_token) return { error: 'github token exchange failed' };
  const userRes = await request('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': UA },
  });
  const user = JSON.parse(userRes.body || '{}');
  if (!user.login) return { error: 'github user fetch failed' };
  // 一次性票据（60 秒有效）：真实部署请换成 Redis/内存库并做防重放
  const ticket = { login: user.login, id: user.id, exp: Date.now() + 60000 };
  return { ticket: Buffer.from(JSON.stringify(ticket)).toString('base64url') };
}

/* ---------- 静态文件 ---------- */

async function serveStatic(res, path) {
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, decodeURIComponent(path)));
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    send(res, 404, '404 Not Found', 'text/plain; charset=utf-8');
  }
}

/* ---------- 路由 ---------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  try {
    if (p === '/api/auth/oic' || p === '/api/auth/hexo') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const uname = String(body.uname || '').trim();
      const password = String(body.password || '');
      if (!uname || !password) return json(res, { ok: false, reason: 'empty' });
      const kind = p.endsWith('/oic') ? 'oic' : 'hexoj';
      const r = await hydroLogin(kind === 'oic' ? 'oic' : 'hexoj', uname, password);
      return json(res, r);
    }

    if (p === '/api/auth/github/start') {
      if (!ghConfigured()) return json(res, { ok: false, reason: 'github-not-configured' });
      const redirect = `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(process.env.GITHUB_CLIENT_ID)}&redirect_uri=${encodeURIComponent(`http://${req.headers.host}/api/auth/github/callback`)}&scope=read:user&state=${Math.random().toString(36).slice(2)}`;
      res.writeHead(302, { Location: redirect });
      return res.end();
    }
    if (p === '/api/auth/github/callback') {
      const code = url.searchParams.get('code');
      if (!code || !ghConfigured()) return send(res, 400, 'github 未配置或缺少 code', 'text/plain; charset=utf-8');
      const t = await githubTicket(code);
      if (t.error) return send(res, 401, t.error, 'text/plain');
      res.writeHead(302, { Location: `/?githubTicket=${t.ticket}` });
      return res.end();
    }
    if (p === '/api/health') return json(res, { ok: true, oj: { oic: true, hexoj: true }, github: ghConfigured() });

    return await serveStatic(res, p);
  } catch (e) {
    return send(res, 500, JSON.stringify({ ok: false, reason: 'server-error', detail: String(e && e.message || e) }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[冲奖王朝：2024] 服务器已启动: http://localhost:${PORT}/  (静态 + OJ 登录代理${ghConfigured() ? ' + GitHub' : ''})`);
});
