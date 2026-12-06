# OpenCode Claude Style

把 [Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style) 的
**Claude Code Desktop 配色**移植到 **OpenCode V2** 的终端主题包。

OpenCode 的主题是 JSON 资源（不是代码插件），由 TUI 从
`~/.config/opencode/themes/` 加载，因此本包提供：配色种子 → 完整 V2 令牌的生成脚本、
六套主题文件，以及安装/切换脚本。

## 配色

从 dsh-claude-style 的 `docs/STYLE.md` 令牌表逐项转录，再展开成 OpenCode 的
`hue` 阶梯（100–900）与 `text` / `background` / `syntax` / `markdown` / `diff` 令牌：

| 主题文件名 | 强调色 | 亮色画布 | 暗色画布 |
| --- | --- | --- | --- |
| `claude-style` | `#d97757` | `#ffffff` | `#191919` |
| `deepseek-style` | `#4d6bfe` | `#fbfcff` | `#13161d` |
| `parchment` | `#b5673a` | `#f7f1e3` | `#1d1a16` |
| `forest` | `#3f8f6f` | `#f7fbf7` | `#151a17` |
| `dusk` | `#8a6ae6` | `#faf8ff` | `#18161f` |
| `rose` | `#d4577c` | `#fdf1f2` | `#1d1618` |

每个主题都包含 `light` 与 `dark` 两种模式，可跟随终端外观自动切换。

## 安装

```sh
node install.mjs                          # 安装全部主题并选用 claude-style（跟随系统）
node install.mjs --theme forest --mode dark
node install.mjs --no-select              # 只安装文件，不改动配置
```

脚本做三件事：

1. 把 TUI 主题复制到 `~/.config/opencode/themes/`；
2. 在 `~/.config/opencode/cli.json` 写入 `theme: { name, mode }`，供终端 TUI 使用；
3. 把 `desktop-plugin/` 注册到 `~/.config/opencode/opencode.json` 的 `plugins`，供桌面 UI 使用。

### 终端 TUI

按 `Ctrl+P` → **Open settings** → **Theme** 选择，主题名即 JSON 文件名（不含扩展名）。

### OpenCode Desktop 图形界面

桌面 UI 不读 `cli.json`，主题在 **Settings → Appearance → Theme** 里选。
`desktop-plugin` 会向主题列表注册这六套主题（ID 带 `claude-style-desktop:` 前缀）。
首次添加插件后需重启一次桌面应用（或重新加载窗口），之后配置改动自动生效。

插件同时通过 GUI 的 `Style` 接口注入一份界面皮肤（`src/style.css`），只在选中本插件的
主题时生效（`html[data-claude-style]`）。桌面主题还用 `v2Overrides` 钉死关键 v2 令牌，
不再依赖宿主生成器的近似色：

- **画布**：暖米色 `#faf9f5`（Claude 纸面），聊天/卡片保持纯白
- **正文**：衬线字体（Anthropic Serif / Noto Serif CJK / Palatino 回退），14.5px / 1.78
- **强调色**：陶土色 `#d97757` 系列（文本侧取更深的 `#b66449` 保证对比度）
- **链接**：蓝色 `#2a6fdb`，与 DSH 的 Claude 档一致
- **行内代码**：暖红 chip；代码块为暖色纸面 + 细边
- **空会话**：衬线 `OpenCode` 字标 + 暖色径向光晕
- **输入框**：16px 大圆角、暖色描边、聚焦陶土色光环、圆形强调色发送按钮
- **消息**：用户气泡暖色 tint 大圆角；标题、Markdown 标题、正文统一衬线
- **引用块**：渲染成暖黄色提示卡（绿/黄自定义 callout 是 DSH 内容层的扩展，Markdown 里以引用块近似）
- **对话框 / 命令面板**：16px 圆角、背景模糊遮罩、暖色细边与柔和投影
- **菜单 / 下拉框**：12px 圆角、选中项强调色 tint、键帽重新设计
- **桌面原生侧栏**：暖色底、10px 圆角行、强调色选中条与悬停；会话按项目分组（文件夹组头 + 缩进行）并在行尾显示相对时间
- **设置页**：暖色侧栏、药丸状导航项、分组卡片与边框层级
- **代码块 / 表格 / 滚动条 / 选区**：统一 Claude 风格的圆角与暖色处理

### Claude Style 设置页

插件在 **Settings** 里新增一个 **Claude Style** 页面，按原插件的结构分成五个 Tab：

| Tab | 内容 |
| --- | --- |
| 通用 | 品牌（Claude / DeepSeek）、浅色/深色/系统、用户名、首页标题、页面缩放、界面字号、自定义强调色 |
| 外观 | 字体（Claude 衬线 / 系统无衬线 / 跟随宿主）、品牌标志、首页版面（关闭 / 对话 / 编程）、水波纹背景、背景不透明度、吉祥物（像素 / SVG / Emoji）与出现位置、六套配色卡 |
| 主窗口 | 对话宽度（100% / 75% / 50%）、消息操作行、过程行（卡片 / 时间线）、指标胶囊开关 |
| 侧栏 | 宽松 / 紧凑、按项目分组、会话相对时间、显示项目名、选中强调条 |
| 动效 | 随系统 / 减弱 / 总是、新文字淡入、消息气泡动画、进行中指示（呼吸 / 转圈 / 扫光） |

### 侧栏项目分组

桌面版左侧的会话列表默认按项目聚拢：每个项目前插入一行文件夹组头，会话行缩进显示在组内。
分组依据是宿主 `server.data.session.list()` 的 `projectID` 与 `project.list()` 的项目根目录，
组头名称优先用项目自定义名，否则取目录名。组和会话都按最后一次真实对话时间倒序排列（最近在前）；
宿主自身的标签顺序是旧→新，不直接沿用。

实现不移动宿主节点（避免破坏拖拽排序）：给每行的外层 flex 子项设置 `order`，再插入同样带
`order` 的组头，`MutationObserver` 在会话增删时重算。组头可点击（或聚焦后按 Enter/空格）折叠/展开，
折叠状态按项目保存在 `localStorage`，刷新后保留。可在
**Settings → Claude Style → 侧栏 → 按项目分组** 关闭。

会话行右侧还会显示相对时间（刚刚 / N分钟前 / N小时前 / N天前 / M月D日），鼠标悬停可看完整时间，每分钟自动刷新。
时间取最后一次真实对话：`max(busy, idle, created)`——运行中取当前轮次开始时间，已结束取上一轮结束时间；
不使用 `session.time.updated`，因为宿主会在「仅打开/改名/归档」等非对话操作时推进它（点开旧会话不会变成「刚刚」）。
可在 **Settings → Claude Style → 侧栏 → 会话相对时间** 关闭。

### 指标胶囊

composer 右上角（输入框卡片上方）显示一个 `tok/s · TTFT` 胶囊，鼠标悬停展开明细卡。
会话生成中胶囊进入工作态（旋转圆环 +「生成中…」，tokens 开始产出后实时刷新速度）：

- **当前轮次**：第几轮、总步数、累计耗时
- **生成速度**：流式 tok/s、端到端 tok/s
- **响应耗时**：TTFT、流式耗时、总计
- **本轮净增**：输出 token 数、缓存命中率
- **输出比例**：思考链 / 正文+工具 的比例条
- **会话总计**：提问轮数 / 工具调用次数
- **上下文**：已用 / 上限、百分比、全轮次平均缓存率

数据来自 OpenCode 的 assistant 消息（`time.firstToken/streamed/completed`、
`tokens.input/output/reasoning/cache`）以及模型上下文上限；每 2 秒刷新一次，
只在选中本插件主题时显示。可在 **Settings → Claude Style → 主窗口 → 指标胶囊** 关闭。

> 注：渲染进程里宿主提供的 `client.session.context()` / `client.model.list()`
> 直接返回**数组**（与 CLI 走 `/api/...` 看到的 `{data: [...]}` 信封不同），
> 代码对两种形状都做了兼容。胶囊 DOM 注入 `[data-slot="composer-morph"]`
> （不能挂在 `[data-component="composer"]` 内——它有 overflow-clip），明细卡挂
> `document.body`（祖先有 `zoom` 会让 `position: fixed` 失效）。

所有设置写入插件自己的持久化 Store（`plugin.claude-style-desktop.prefs`），
通过 `data-claude-*` 属性与 CSS 变量即时生效；配色卡直接切换桌面主题。

生成主题与构建 GUI bundle：

```sh
node build-desktop.mjs
node build-mascots.mjs   # 把像素 / SVG 吉祥物嵌入 CSS
cd desktop-plugin
npm install              # 首次
npm run build
```

产物是 `desktop-plugin/dist/gui-experimental.cjs`，由 Vite + Solid 打包；
`@opencode/plugin/gui`、`solid-js`、`effect` 由桌面应用在运行时提供。
插件还会在命令面板注册 **Claude Style: open settings**，直接打开设置页。

界面预览（`docs/screenshots/`）：

| 桌面窗口（Claude Style / 亮色） | 亮色空会话 |
| --- | --- |
| ![桌面窗口](docs/screenshots/app-light.jpeg) | ![亮色空会话](docs/screenshots/new-session-light.jpeg) |

| 设置 · 通用 | 设置 · 外观 | 设置 · 动效 |
| --- | --- | --- |
| ![设置 · 通用](docs/screenshots/settings-claude-general.jpeg) | ![设置 · 外观](docs/screenshots/settings-claude-appearance.jpeg) | ![设置 · 动效](docs/screenshots/settings-claude-motion.jpeg) |

| 暗色空会话 | 命令面板 | 吉祥物对比 |
| --- | --- | --- |
| ![暗色空会话](docs/screenshots/new-session-dark.jpeg) | ![命令面板](docs/screenshots/command-palette-dark.jpeg) | ![吉祥物对比](docs/screenshots/mascot-compare.jpeg) |

## 重新生成

修改 `src/palettes.mjs` 里的配色种子后运行：

```sh
node build.mjs
node install.mjs
```

## 映射说明

- `hue.neutral`：由 ink / ink-2 / ink-3 / ink-4 / 三级边框 / 表面 / 画布构成。
- `hue.accent`：品牌强调色；`hue.interactive`：Claude 的选择蓝与链接色。
- `syntax` / `markdown`：以 ink、强调色、链接色、数据色（绿/紫/橙/红）上色。
- `diff`：使用对应预设的绿/红种子，背景取各自亮度的淡化/深化版本。
- `@dialog`：面板与对话框跟随 `raised` 表面层级。

## 许可与致谢

本包代码以 MIT 授权。配色数据转录自
[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)（MIT）的
`docs/STYLE.md`；Claude / Anthropic / DeepSeek 品牌色归各自所有者所有，本项目为非官方作品。
