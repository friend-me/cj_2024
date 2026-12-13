// 冲奖王朝：2024 —— 游戏服务器（零依赖，Node.js >= 16 直接运行）
//
//   node server/server.mjs            （默认 http://localhost:3000）
//   PORT=8080 node server/server.mjs
//
// 职责：
//   1. 托管游戏静态文件（同源，客户端 config.js 的 serverUrl 留空即用）
//   2. GitHub OAuth 登录（可选）：设置环境变量 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET 后生效
//        GET /api/auth/github/start  → 跳转 GitHub 授权
//        GET /api/auth/github/callback?code=... → 换取用户信息后带回游戏
//   3. 健康检查：GET /api/health

import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0';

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

/** 极简 HTTPS 请求（无第三方依赖）。 */
function request(url, { method = 'GET', body = null, headers = {} } = {}) {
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
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          data += c;
          if (data.length > 5e6) res.destroy();
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      },
    );
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('timeout')));
    if (body) req.write(body);
    req.end();
  });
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
    if (p === '/api/health') return json(res, { ok: true, github: ghConfigured() });

    return await serveStatic(res, p);
  } catch (e) {
    return send(res, 500, JSON.stringify({ ok: false, reason: 'server-error', detail: String(e && e.message || e) }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[冲奖王朝：2024] 服务器已启动: http://localhost:${PORT}/  (静态托管${ghConfigured() ? ' + GitHub 登录' : ''})`);
});
