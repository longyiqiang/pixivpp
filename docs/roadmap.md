# 路线图

目标：带增强搜索的 Pixiv 小说阅读器，桌面与 iOS / iPadOS 可用，结构上为插画浏览预留。当前行为见 [scope.md](scope.md)。

## 已定决策

### 增强搜索：查询时聚合，不建公共数据库

不抓取 Pixiv 建库再经 GitHub 分发：

- 利用规约第 14 条（禁止行為）禁止未经作者同意转载投稿作品，以及超出通常范围给服务器增加负担；同页的 pixiv 标志使用指南要求第三方应用不得用爬虫等程序收集作品。
- 统计每天变化，快照很快过时；作者删除或设为非公开的作品会残留；R-18 可见性、屏蔽用户和静音标签因账号而异，统一快照无法遵守。

采用：一次搜索拆成多路远端子查询 → Rust 限速获取 → ID 去重 → 本地筛选排序 → 本机缓存。请求只由用户操作触发，有间隔和页数预算，不做后台抓取；缓存不离开本机。

### 阅读器：Shadow DOM 取代 sandbox iframe

现状下调整排版会重建 `srcDoc`，iframe 重载并丢失滚动位置；`sandbox=""` 让外层无法控制滚动、翻页和点击。

改为在主文档内用 Shadow DOM 渲染，安全边界：

- 正文 HTML 仍只由 `novelMarkup` 从转义文本生成，不使用 Pixiv 原始 HTML。
- 自定义 CSS 只在 shadow root 内生效；宿主设 `contain: content`，fixed 定位也限制在阅读区内。
- 外部资源由应用 CSP 禁止。
- 排版项用 CSS 变量驱动，调整时不重新渲染。

实施时同步更新 CLAUDE.md 与 scope.md 中的 iframe 约束。

### iOS 登录

先实测现有登录窗口：Tauri 2.12 支持移动端多窗口，需在 `Info.ios.plist` 配置 scene。iPhone 上新窗口通常会替换当前界面，若体验不佳，改用 `ASWebAuthenticationSession`（Swift 插件，回调 scheme 为 `pixiv`；`callback_code` 已接受 `pixiv://account/login`）。Refresh Token 导入始终保留。

## 阶段

### 1. 整理（已完成）

删除：

- `NovelContent.paragraphs`（TS 与 Rust 两侧），只保留 `text`。
- `App.css` 中旧阅读器样式 `.reader-content`、`.reader-author`、`.reader-end` 与 `.theme-night .eyebrow`。
- 设置页“数据来源”与 `preferences.source`；演示数据只在非 Tauri 环境自动使用。

合并与拆分：

- 搜索页筛选栏与设置页“默认搜索条件”合并为 `FilterPanel`，搜索页提供“设为默认”；规则校验从 `createSearchPlan` 拆出 `validateRules`。
- 阅读设置集中到阅读器内面板，设置页只保留恢复默认。
- `App.tsx` 拆出 `useAccount`、`useSearchSession`，会话重置只保留一处。
- `pixiv/mod.rs` 拆为 `auth.rs`（登录、令牌、钥匙串）、`client.rs`（请求、错误映射、重试）、`novel.rs`（搜索、正文）。

其他：`.gitignore` 改为只忽略 `src-tauri/gen/schemas`，以便提交 `gen/apple`。

### 2. iOS / iPadOS 跑通

前置：安装完整 Xcode 并让 `xcode-select` 指向它；`rustup target add aarch64-apple-ios aarch64-apple-ios-sim`。

- `tauri ios init`，提交 `src-tauri/gen/apple`。
- 模拟器与真机验证登录、钥匙串、搜索和正文，确定登录方案。
- 同时支持 iPhone 与 iPad、全方向，`UIRequiresFullScreen = false`（分屏、台前调度）。
- 界面：`viewport-fit=cover` 与安全区、触控目标不小于 44pt、筛选栏改为抽屉、阅读时工具栏自动隐藏。

### 3. 阅读器

- Shadow DOM 渲染，CSS 变量驱动排版。
- 新增设置。均为新增字段，由 `parsePreferences` 补默认值，不升级 version：

| 类别     | 项目                                                                                   |
| -------- | -------------------------------------------------------------------------------------- |
| 排版方式 | 滚动 / 分页；横排 / 竖排（`writing-mode: vertical-rl`）                                |
| 字体     | 预设或已安装字体名、字号、字重；按平台补全字体栈（如 Hiragino Mincho ProN、Yu Mincho） |
| 段落     | 首行缩进、两端对齐、空行（保留 / 合并连续空行 / 移除并改用段距）、去除行首全角空格     |
| 间距     | 行距、段距、字间距、左右与上下页边距、版心宽度                                         |

- 按段落序号保存阅读位置，改字号后仍回到同一段。位置存入 Rust 侧 SQLite，此阶段引入，第 4 阶段的缓存复用。
- 分页支持点按区域、方向键和滑动，`[newpage]` 强制分页；补全 `[jump:n]` 等特殊标记。
- 系列目录与前后篇（`/v2/novel/series`）。
- 设置面板在手机上为底部面板，桌面为侧栏。

### 4. 增强搜索

| 层        | 内容                                                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 子查询    | 多个标签 / 同义词分别查询；按日期分片；匹配范围增加 `text`；`search_ai_type=0` 服务端过滤 AI 作品；推荐、关注、作者作品、系列、收藏作为附加来源 |
| Rust 执行 | 顺序请求与间隔、单次页数预算（超出由用户继续）、429/5xx 退避、401 刷新令牌后重试一次、真正取消；用 `tauri::ipc::Channel` 逐页推送               |
| 本地规则  | 包含 / 排除标签（AND/OR、部分匹配）、排除作者、R-18 / R-18G、AI、原创、收藏 / 浏览 / 字数上下限、收藏率、日期范围、系列 / 单篇、隐藏已读        |
| 缓存      | SQLite 保存作品元数据与分页结果，有有效期和容量上限，只存本机                                                                                   |

- 界面：日期范围、各项上限、获取进度与“继续获取”，以及自动补页。
- 模型：抽出 `WorkBase`（作者 `{id, name}`、R-18 级别、AI 类型、封面等），`NovelSummary` 扩展字数与系列；`filterAndSort` 对 `WorkBase` 通用，作品特有的数值字段通过字段表接入。

待实测：单个查询的翻页深度上限；会员账号的小说搜索是否支持 `popular_desc`；`text` 匹配范围的实际行为。

### 5. 图片与发布

- Rust 自定义协议代理 pximg：只允许 pximg 域名，带 `Referer: https://app-api.pixiv.net/`，磁盘缓存；CSP `img-src` 放行该协议。先用于封面、头像和正文插图，插画浏览复用。
- CI 在 macOS runner 运行 `tauri ios build --no-sign`，发布无签名 IPA，供 AltStore / SideStore 等自签安装。
- 编写自签说明，要点以编写时各工具文档为准：免费 Apple ID 签名 7 天过期、最多 3 个侧载应用；付费开发者账号 1 年；iOS 16 起需开启开发者模式；更换签名 Apple ID 后钥匙串中的登录信息不可读，需重新登录。
- 公开分发前评估应用名称：pixiv 标志使用指南要求第三方应用注明并非 pixiv 制作、分发，并避免易与其服务混淆的名称。

Android 登录与安全存储另行接入。

## 参考

[pixiv 利用規約与标志使用指南](https://policies.pixiv.net/) · [Tauri 移动端多窗口](https://v2.tauri.app/learn/mobile-multiwindow/) · [PixivPy](https://github.com/upbit/pixivpy)
