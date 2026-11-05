# pixivpp

以小说为主的 Pixiv 阅读器（Tauri 2 / Rust / React 19 / TypeScript / Vite）。在线获取候选作品，本地筛选排序，按需读取正文。当前行为见 [docs/scope.md](docs/scope.md)，阶段计划与已定决策见 [docs/roadmap.md](docs/roadmap.md)，接口与登录见 [docs/pixiv-api.md](docs/pixiv-api.md)。

## 命令

```sh
npm ci
npm run tauri dev   # 桌面应用（登录、在线接口只在这里可用）
npm run dev         # 仅浏览器预览界面，没有数据，只显示需要登录
npm run check       # tsc 类型检查 + vitest + vite 构建
cargo test --locked --manifest-path src-tauri/Cargo.toml --lib
npm run format      # prettier；Rust 用 cargo fmt
```

改完前端跑 `npm run check`，改完 Rust 跑 cargo test。CI（`.github/workflows/ci.yml`）跑同样两组。

## 结构

- `src/App.tsx`：页面栈（`views`：阅读页、作者页叠在首页列表之上）、搜索表单、首页列表标签（推荐 / 关注新作 / 新作）与结果列表；账号和搜索会话状态在下面的 hook 中。
- `src/features/author/AuthorPage.tsx`：作者主页，含资料和全部作品；作品按滚动自动翻页。打开小说时保持挂载，返回后不重新获取。作品类型由 `WorkKind` 区分，目前只有小说，接入漫画的步骤见 `src/domain/novel.ts` 中的注释。
- `src/features/account/useAccount.ts`：账号状态与事件监听；账号变化前回调重置搜索和阅读会话。
- `src/features/search`：`plan.ts` 校验输入（`validateRules`）并生成 `RemoteQuery`；`filter.ts` 负责去重、本地过滤和稳定排序，纯函数，测试在 `search.test.ts`。`useSearchSession.ts` 管理分页请求与中止，`FilterPanel.tsx` 导出筛选字段与排序控件，供搜索页“高级筛选”面板（含“设为默认”）和设置页共用；`NovelCard.tsx` 是列表卡片，首页和作者页共用。
- `src/features/reader`：`document.ts` 把 Pixiv 标记转为转义后的 HTML 文档；`Reader.tsx` 用 `sandbox=""` 的 iframe 显示；`ReadingPanel.tsx` 是排版面板，修改即时保存。
- `src/features/settings`：`Settings.tsx` 包含账号、默认筛选（即时保存并同步到搜索页）和恢复默认阅读样式；`preferences.ts` 是 localStorage 中的 v1 偏好（`pixivpp.preferences.v1`），读取时逐字段校验并回落默认值。
- `src/platform/pixiv.ts`：`invoke` 桥接，实现 `NovelProvider`（接口定义在 `src/providers/novel-provider.ts`）；用 `convertFileSrc` 把 Rust 给的图片路径转为 `pximg` 地址。
- `src-tauri/src/lib.rs`：Tauri 命令（`pixiv_account/login/import_token/logout/search/feed/read/author/author_works`）与 `pximg` 协议注册。
- `src-tauri/src/pixiv/`：`mod.rs` 定义 `PixivService`；`auth.rs` 登录窗口、令牌刷新、钥匙串；`client.rs` 带鉴权请求与错误映射；`novel.rs` 搜索、首页列表、作者、正文与分页白名单；`model.rs` 响应映射与正文 JSON 提取；`image.rs` 是 `pximg` 协议：图片代理、路径白名单、并发限制与磁盘缓存。

前后端类型手动对齐：`src/domain/novel.ts`、`src/features/search/types.ts` ↔ `model.rs`（serde `camelCase`）。改一边要同步另一边。

## 必须保持的约束

- **凭据只在 Rust**：只有 refresh token 写入系统安全存储，access token 只在内存。前端只拿到账号 ID、名称和错误信息；不要把令牌或原始响应传给前端、写入日志或 localStorage。
- **每个命令先调用 `main_window()`**，远端登录窗口不得调用应用命令。新增命令照此处理，并加入 `generate_handler!`。
- **URL 白名单**：分页只接受 `validate_cursor` 通过的地址，OAuth 回调只认 `callback_code`，图片只代理 `image.rs` 中 `upstream` 接受的 `i.pximg.net` 路径；HTTP 客户端不跟随重定向。放宽前先补测试。
- **图片代理不带令牌**：`pximg` 协议只服务 `main` 窗口，不能复用带 Bearer 的 `get`；响应类型由文件头判定，只放行 JPEG、PNG、GIF、WebP。退出登录时清空图片缓存。
- **正文与用户 CSS 不可信**：标题、简介、正文一律转义（`escapeHtml`）；自定义 CSS 中的 `<` 会被转义；iframe 保持 `sandbox=""`，文档内 CSP 为 `default-src 'none'`，`img-src` 只放行 `pximg`（`tauri.conf.json` 的应用 CSP 也要同步，`srcdoc` 会继承它）。插图地址只从 Rust 校验过的映射中查找，标记文本只作为键，不能变成地址。不要给阅读 iframe 加脚本或同源权限。路线图计划改为 Shadow DOM，届时按 roadmap 中的安全边界实施并更新本条。
- **统计缺失保留 `null`**，不能补 0；数字筛选时视为不满足，排序时排在最后。
- **不内置演示数据**：未登录时首页只提示需要登录；单元测试的构造数据保持虚构，不使用真实 Pixiv 内容或 ID。
- 排序只覆盖已获取的作品，界面文案不要暗示这是全站排名。
- 请求取消目前只在前端丢弃过期响应（AbortSignal），Rust 请求会继续到返回或 30 秒超时。

## 约定

- 面向用户的文本、错误信息、文档使用简体中文。Rust 错误为 `Result<_, String>`，直接给出可展示的中文说明。
- 注释少而说明“为什么”；与现有代码风格保持一致（紧凑写法，不加多余抽象）。
- 偏好结构变化时同步更新 `parsePreferences` 的校验和 `preferences.test.ts`；不兼容的变更要升级 `version`。
- 新增 Pixiv 接口参考 PixivPy 的路径与参数，用 Rust 实现，并在 `docs/pixiv-api.md` 登记。
- 没有可用测试账号时，不要把真实账号流程写成“已验证”。
