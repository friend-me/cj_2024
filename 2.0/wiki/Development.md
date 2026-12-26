# 开发说明

## 技术栈

- 原生 ES Modules，无前端构建步骤。
- Three.js 以本地 vendor 文件提供，通过 import map 引入。
- 原生 DOM、CSS 和 Canvas 2D 实现界面与小游戏。
- Node.js 静态服务器，仅额外提供可选的 GitHub OAuth。
- 单机存档使用浏览器 `localStorage`。

## 目录结构

```text
2.0/
├── index.html              页面结构与 UI 容器
├── config.js               服务端地址配置
├── css/style.css           基础界面样式
├── css/redesign.css        界面重绘与响应式覆盖层
├── css/features.css        传送地图与收藏集界面样式
├── src/
│   ├── main.js             应用状态、流程切换、渲染管线与主循环
│   ├── input.js            键盘、鼠标拖动与触屏输入
│   ├── world.js            开放世界、区域、碰撞、交互、相机与昼夜
│   ├── time.js             24 小时世界时钟
│   ├── travel-data.js      传送点坐标、朝向与地图节点数据
│   ├── fasttravel.js       全图传送界面逻辑
│   ├── collection.js       收藏集占位界面逻辑
│   ├── shop.js             店内实体商品目录
│   ├── systems.js          RP、宠物、概率与存档
│   ├── auth.js             本地账号与 GitHub 会话
│   ├── authui.js           登录注册界面逻辑
│   ├── ui.js               HUD、弹窗与个人主页
│   ├── skinui.js           皮肤列表 DOM
│   ├── showcase.js         皮肤 3D 展示台
│   ├── oyster.js           抓生蚝小游戏
│   ├── characters/         角色骨架、布料、纸片与皮肤定义
│   └── ...
├── server/server.mjs       零依赖 HTTP 服务器
└── wiki/                   本 Wiki 的 Markdown 源文件
```

## 启动方式

```bash
cd 2.0
node server/server.mjs
```

默认监听 `127.0.0.1:3000`。可通过 `PORT` 和 `HOST` 修改：

```bash
PORT=8080 HOST=0.0.0.0 node server/server.mjs
```

`config.js` 中的 `serverUrl` 留空表示同源请求；前后端分离时需要填写服务器地址。

## 主要流程

1. `main.js` 创建渲染器、输入系统、世界、UI、皮肤展示台和登录界面。
2. 玩家登录后，世界按帧调用 `world.update(dt, input)`。
3. `input.js` 只收集状态，`world.js` 决定移动、碰撞、交互和相机。
4. `systems.js` 负责经济数值与存档节流。
5. 界面通过固定 DOM ID 更新，不依赖前端框架。
6. 皮肤界面和世界共用同一个 WebGL 渲染器，按 `app.screen` 切换渲染目标。

## 渲染管线

大厅与皮肤展示台各有一条后处理链，互不干扰：

- **大厅**：`EffectComposer` → `RenderPass` → `UnrealBloomPass`（克制的泛光）→ `OutputPass` → 自定义的 `AtmosphereShader`（轻微饱和、对比、暖调与暗角）。离屏目标使用 `HalfFloatType`，桌面端开启 4× MSAA 补回后处理丢失的抗锯齿，触屏端关闭以省显存。
- **皮肤展示台**：`EffectComposer` → `RenderPass` → `UnrealBloomPass` → `OutputPass`，由 `showcase.js` 管理。

`main.js` 创建大厅链路时整体包在 `try/catch` 里；若设备不支持相关扩展，会退回 `renderer.render(world.scene, world.camera)` 直出，不会白屏。`resize()` 同步更新两条 composer 的像素比与尺寸。

地面观感由 `world.js` 里的程序化纹理负责：`pavingTexture()` 生成带磨损、缝隙明暗和颗粒的铺装，`grassTexture()` 生成带色斑与短草笔触的草地；`buildGroundDetail()` 再补广场同心环、街道引导线、路缘和实例化远景林线。这些装饰都不注册碰撞体，也不参与昼夜材质插值，只随光照自然变化。

## 调试入口

只有当页面 hostname 是 `localhost`、`127.0.0.1` 或 `[::1]` 时，才会暴露：

| 入口 | 用法 |
| --- | --- |
| `window.__zPump(steps, dt)` | 手动推进帧，便于后台标签页自动化测试 |
| `window.__zShot()` | 导出当前 WebGL 画布为 JPEG data URL |
| `window.__zDebug` | 访问 `world`、`systems`、`ui`、`oyster`、`auth` |

早期模块错误会写入 `window.__errs`。

## 新增皮肤

皮肤定义在 `src/characters/skins.js`：

1. 在 `SKINS` 数组中新增条目，分配唯一 `id`、`code` 和颜色。
2. 编写 `build(st)` 创建模型，必要时提供 `update(st, dt)`。
3. 可选设置 `idlePose`、`walkPose`、`portrait`、`theme` 和 `stageLight`。`walkPose(p, context)` 在通用步行周期之后运行，可为持物手增加独立的肩肘约束。
4. 将 `TOTAL_SKINS` 增加到新的总数；未加入 `SKINS` 的槽位会自动显示为未解锁占位。
5. 使用 `#skin=<id>` 可直接调试新角色的展示台。

## 新增商品与调整时段

商品目录在 `src/shop.js`，以店铺名为键：

1. 在对应数组里加一条 `g(id, name, cost, effect, color, shape, desc)`。
2. `effect` 支持 `eat`（走 `ui.onEat`）、`seed`（盲盒）、`oyster`（抓蚝小游戏）、`info`（免费说明牌）。
3. `shape` 支持 `sphere`、`box`、`cone`、`cylinder`、`torus`、`octa`，决定货架上摆件的几何体。
4. 货架由 `world.js` 的 `makeShop()` 自动排布：沿 z 每排最多 3 个，超过则往后墙方向再加一排。

天色关键帧在 `world.js` 的 `TIME_KEYS`，按小时递增；每项包含天空顶色、地平线色、雾色、太阳色、直射光、环境光、夜晚系数与太阳光盘强度。时钟流速在 `src/time.js` 的 `minutesPerSecond`。

## 发布 Wiki

`wiki/` 目录中的文件采用 GitHub Wiki 兼容结构：

- `Home.md` 是首页。
- `_Sidebar.md` 是侧边导航。
- 文件名即 Wiki 页面名；中文显示名通过 GitHub Wiki 的双方括号链接语法设置。

可将这些文件复制或推送到仓库对应的 `.wiki.git` 中发布。

## 已知边界

- 没有联机同步与服务器权威状态。
- 第三方 OAuth 票据是一次性内存票据，正式部署应改用可验证、防重放的会话存储。
- 密码哈希使用固定前缀，只适用于本地娱乐项目。
- 文档按当前代码整理，数值调整时应同步更新对应 Wiki 页面。
