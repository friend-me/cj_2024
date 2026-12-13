// 线上功能配置。
//  serverUrl：游戏服务器的地址（server/server.mjs）。
//    · 留空 = 同源（用 node server/server.mjs 启动游戏时自动生效，推荐）
//    · 前后端分离部署时填服务器地址，例如 "https://api.example.com"
//  GitHub OAuth 登录由服务器环境变量控制（GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET），
//  其中 redirect_uri 填 <serverUrl>/api/auth/github/callback
window.GAME_CONFIG = {
  serverUrl: '',
};
