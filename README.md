# dsh-chat-perf-css

DSH 长会话渲染减负插件。**它只做一件事：往页面里注入一条 CSS。**

> **装它**
>
> 在 DSH 的「添加插件」里直接粘贴仓库地址：
>
> ```
> https://github.com/Light-EI/dsh-chat-perf-css
> ```
>
> 安装器会把它记成 `github:Light-EI/dsh-chat-perf-css`，也就是 `main` 的最新代码。**本仓库只在发版时
> 改动插件代码**（平时在 `dev` 上开发，发版时合并进 `main` 并打 tag），所以这条路装到的插件行为与最新
> 正式版一致；`main` 上可能夹着还没发版的文档改动。需要锁定某个版本，见[安装](#安装)里的两种写法。

## 定位（先读这段）

| 项 | 说明 |
|---|---|
| ✅ 它做 | **滚动 / 重绘减负** —— 让视口外的消息子树跳过 style / layout / paint |
| ❌ 它不做 | **不解决流式生成时公式反复重算**（那是渲染逻辑本身的事）；也**不给「同一条超长消息内部」的滚动减负** —— 一条消息就是一个整体，要么整条渲染，要么整条跳过 |
| ⚠️ 何时该卸载 | DSH 官方一旦加入**虚拟滚动**（只把视口附近的消息节点挂进 DOM），本插件的收益基本归零，届时**请卸载它** |

一句话：它治的是「消息越堆越多、滚动变卡」，不是「生成时公式抖动」。

## 它解决什么

DSH 打开会话时只取**尾页**（最近至少 2 个 turn / 50 条消息，上限 500 条），往上翻或跳转时
再逐页把更早的历史**前插**进窗口——已加载的页不会卸载（0.2.3 起离开会话时会收回到一页，但当前会话里翻过的历史仍会一直留在 DOM 里）；而窗口内的
渲染仍是 `entries.map` 全量挂载，既没有虚拟滚动，也没有 `content-visibility`。

所以「刚打开」不至于一上来挂几千条，但只要往下翻、或者把会话开着聊到很长，DOM 还是会一路涨上去；
消息体越重（公式、代码、工具输出多），滚动和重绘就越卡。

本插件不去改渲染逻辑（那是上游的事），只是让**视口外**的消息正文跳过
style / layout / paint，由浏览器自己决定什么时候真正渲染。

## 注入的规则

```css
[data-chat-flow] :is([class^="_markdown_"], [class*=" _markdown_"], [class$="_markdown"], [class*="_markdown "]):not([class*="_icon"]):not(svg){content-visibility:auto;contain-intrinsic-size:auto 320px}
```

- 只作用在**聊天列**（`[data-chat-flow]`）里。v1.0.11 及更早是全局匹配，连右侧文档预览、
  工具详情、对话框和轨迹表都会中招——那些是内滚区域，320px 占位会让滚动条把自己的长度算成估算值。
  聊天列是唯一会无限变长的界面，所以只留它。
  （`data-chat-flow` 在 DOM 里其实有**两处**：聊天列本身，以及它内部 step-process 的内容容器。
  后者嵌在前者里，正文仍通过外层锚点命中，所以一条规则覆盖两处，作用域不变。）

- 命中消息正文容器。前端 CSS-module 的类名有两种形态，插件两种都认：
  - `_<local>_<hash>_<line>`，例如 `_markdown_13jw0_5`（**0.2.2 及更早**，由 Vite 生成哈希）；
  - `<hash>_<local>`，例如 `G5Nw3G_markdown`（**0.2.3 起**，`ui-primitives` 的样式改由 module 元数据
    在挂载时安装，哈希改由 lightningcss 的 `[hash]_[local]` 生成，本地名 `markdown` 从前面挪到了后面）。
    哈希由 **module 的文件路径** 决定，不是由 CSS 内容决定（同一个文件里所有类名共用一个哈希前缀）。
    所以改样式不会改类名，只有把文件挪位置/改名才会变：alpha.2 时这个文件在
    `ui-primitives/src/markdown/`，是 `vD2sAq_markdown`；alpha.3 起搬到 `ui-primitives/src/client/markdown/`，
    变成 `G5Nw3G_markdown`。反证：0.3.0-alpha.1 把 `MarkdownText.module.css` 里的表格滚动规则整体改写成
    `:where()` 包裹，内容变了、路径没变，类名仍是 `G5Nw3G_markdown`；`ChatView.module.css` 连续三个版本
    都在改，`column` 类名始终是 `EvIC1a_column`。
    规则只认 `markdown` 这个本地名，不认哈希。

  所以选择器里是 `:is([class^="_markdown_"], [class*=" _markdown_"], [class$="_markdown"], [class*="_markdown "])`
  四段：前两段认旧形态（它是唯一类名 / 它前面还有别的类名），后两段认新形态（单个类名结束 / 后面还跟着别的类名）。
  旧形态的两段都锚在**类名边界**上（属性开头或一个空格），而不是像 v1.0.16 及更早那样写成
  `[class*="_markdown_"]` —— 后者会命中任何中间恰好含 `_markdown_` 的无关类名（`foo_markdown_bar`），
  给不相干元素塞一个 320px 占位框。DSH 各代拼接类名用的都是单个空格（`clsx` 的 `n += ' ' + …`、
  `ChatGroupSeat` 的 `join(' ')`），所以锚定边界不损失任何真实命中。

  0.2.3-alpha.3 / alpha.4 / 0.3.0-alpha.1 的官方插件产物里实测：`ui-primitives` 的 `lib/client.js` 里
  只有两个 `*_markdown` 类名 —— `G5Nw3G_markdown`（`MarkdownText` 的 `.markdown`，与 `imageButton`/
  `linkIcon`/`tableScroll` 同一个类表）与 `yX2x5q_markdown`（`FileTypeIcon` 的 `.markdown`，与
  `yX2x5q_icon` 同一个类表），正好是这条规则要命中的那一个、和要排除的那一个；旧形态一处都没有。
  三个版本的哈希完全相同（`G5Nw3G_` / `yX2x5q_`），正是因为这两个文件一直没挪过位置。
- `:not([class*="_icon"]):not(svg)` 两个排除项：文件类型图标组件也带 `markdown` 类
  （`.md` 图标在 0.2.2 里是 `_markdown_1wejo_28` + `_icon_1wejo_1`，在 0.2.3 里是
  `G5Nw3G_markdown` 那一对之外的 `yX2x5q_markdown` + `yX2x5q_icon`，都挂在 `<svg>` 上），
  不排除的话屏外附件图标会占一个 320px 的坑。
- `contain-intrinsic-size: auto <size>` 给屏外子树一个占位高度；一旦某子树被渲染过，
  浏览器会记住它的真实高度。
- **就这一条。** v1.0.4 及更早还额外给每个块级公式（`.katex-display`，占位 90px）单独开了一层：
  公式的真实高度远大于占位，滚动时每次露出都会改动文档总高度，滚动锚定再把这些改动串成连锁反应，
  结果一拖动就卡死几十秒。v1.0.5 删掉了它。

## 安装

DSH 的「添加插件」接受三种输入：包名、GitHub 仓库地址、本地目录。粘贴仓库地址即可：

```
https://github.com/Light-EI/dsh-chat-perf-css
```

安装器把它识别成 **git 依赖**（不是压缩包），装的是 `main` 分支的最新提交，并记成
`github:Light-EI/dsh-chat-perf-css`。本仓库的规矩是：**插件代码只在发版时改动**——平时在 `dev` 上
开发，发版时把 `dev` 合并进 `main` 并打 tag。所以这条路装到的插件行为与最新正式版一致；`main` 上可能
夹着还没发版的文档改动（README、CI 之类），不影响插件行为。

要锁定版本时（排查问题、或在脚本里固定），在同一个地址后面加 `#` 片段即可：

| 写法 | 装到 |
|---|---|
| `https://github.com/Light-EI/dsh-chat-perf-css#semver:^1` | 所有 1.x tag 里最新的那个（现在解析到 `v1.0.12`），每次安装/升级重新选 |
| `https://github.com/Light-EI/dsh-chat-perf-css#v1.0.12` | 那个确切版本，不随发版移动 |

**不想装 `git`？** 用 Release 附带的预构建包，同样是"填进去就能装"，但走的是 HTTPS 下载而不是 git：

```
https://github.com/Light-EI/dsh-chat-perf-css/releases/latest/download/dsh-chat-perf-css.tgz
```

这个地址永远指向最新正式版（资产名固定，不随版本号变），也可以离线下载后用
`dsh plugin --profile <profile> add <本地路径>/dsh-chat-perf-css.tgz` 安装。

`github:Light-EI/dsh-chat-perf-css#…` 是等价的短写，命令行里两种都可以（`<profile>` 一般是 `desktop` 或 `web`）：

```
dsh plugin --profile <profile> add https://github.com/Light-EI/dsh-chat-perf-css
```

**装完即生效**，不需要再改任何配置 —— 安装器的动作单位是 bundle，会把 `dependencies` 与
`dsh.profile.bundles` 一起写好。

- 这种装法要求本机有 **`git`**（pnpm 靠它把 tag / commit 解析出来）。没有 git、或网络拉不动 git 时，
  用上面的预构建 `.tgz`，或 [Release](https://github.com/Light-EI/dsh-chat-perf-css/releases) 里的 zip
  走手动安装。
- DSH **0.2.1-rc.2 起各版本实测或核对通过**（最新为 0.4.1-alpha.2），见[兼容性](#兼容性)。插件只注入 CSS、不调用插件 API，版本差异通常只影响
  「命中的类名还在不在」。

### 装完怎么确认

在 DSH 窗口的开发者工具里执行（用的是插件那条完整选择器，不要只看第一个匹配元素）：

```js
const els = document.querySelectorAll('[data-chat-flow] :is([class^="_markdown_"], [class*=" _markdown_"], [class$="_markdown"], [class*="_markdown "]):not([class*="_icon"]):not(svg)');
`匹配 ${els.length} 个，生效 ${[...els].filter(e => getComputedStyle(e).contentVisibility === 'auto').length} 个`
```

- 「生效」数大于 0 即正常；
- 「匹配」是 0，说明前端类名又变了、规则没命中，页面只是没优化 —— 见 [兼容性](#兼容性)；
- 不要只看第一个匹配元素：第一个可能恰好是被规则排除的附件图标（`<svg>` 那个 `.md` 图标也带 `markdown` 类），会返回 `"visible"` 让你误以为没生效。

<details>
<summary>手动安装（离线、没有仓库权限，或不走插件管理器时用）</summary>

1. 解压 Release 里的 `dsh-chat-perf-css-v<版本>.zip`（例如 `…-v1.0.12.zip`），把 `dsh-chat-perf-css` 目录放进
   `<profile>\plugins\dsh-chat-perf-css\`。
2. 在该 profile 的 `package.json` 里：
   - `dependencies` 增加 `"dsh-chat-perf-css": "link:./plugins/dsh-chat-perf-css"`
   - `dsh.profile.bundles` 数组增加 `"dsh-chat-perf-css"`
3. 在 profile 目录跑一次 `pnpm install`（建立 `node_modules` 链接并更新 lockfile）。
4. 重开 DSH 窗口。

桌面端与浏览器端是同一个窗口生效，不需要第二种界面。

> 绕开安装器时这两步**必须都做**：只写 `dependencies` 会把包装上但不会被加载，页面没有任何变化。

</details>

## 升级

用仓库地址（不带 `#`）或 `#semver:^1` 装的：在插件管理器里对它执行一次更新就行（命令行等价：
`dsh plugin --profile <profile> update dsh-chat-perf-css`）——前者拿到 `main` 最新提交（插件代码与最新
正式版一致），后者重新解析当时最新的 1.x tag。

用 `#v1.0.12` 这类锁定写法装的，不会自己动 —— 要把安装地址里的 tag 换成新的再装一次。

手动安装的，重新解压覆盖 `plugins\dsh-chat-perf-css\` 目录即可。任何方式升级后重开窗口生效。
升级只替换插件文件，`dsh.profile.bundles` 里的登记不变。

## 卸载

在插件管理器里卸载即可。手动装的按反方向来：从 `dsh.profile.bundles` 去掉这项、从 `dependencies`
去掉这条，跑 `pnpm install`，再删掉 `plugins\dsh-chat-perf-css\` 目录。页面样式即时消失。

> 如果 DSH 官方已经提供虚拟滚动，本插件就该退场：在已经虚拟滚动的列表上再叠一层
> `contain-intrinsic-size` 占位，只会让滚动条长度更不准。

## 它不会做什么

- 宿主半边是空的：`export function apply() {}`，不注册服务、不注入依赖、不改配置。
- 不碰 KaTeX 输出：不改 `output` 选项，不动 MathML，也不给公式加任何 CSS 规则。
- 不碰模型 / 工具 / 凭据 / 系统提示词 / 会话日志 / 压缩逻辑。
- 无网络请求、无 localStorage、无事件监听、无 MutationObserver。唯一运行期动作是一次**有界自检**：挂载后最多查 8 次、间隔 1.5 秒，一旦命中就停；命中不了又确实渲染了助手内容时 `console.warn` 一次（见[兼容性](#兼容性)）。
- 零依赖：`dependencies` / `peerDependencies` 都不声明；CSS 在运行时由插件自己拼出来，Cordis 由 DSH 自身提供。

## 已知副作用（纯外观，滚动即自愈）

| 现象 | 说明 |
|---|---|
| 滚动条长度是估算值 | 屏外部分用固定占位高度估计（消息体 320px），渲染过之后会记住真实高度。短消息会偏长、长代码块会偏短，滚过一遍即收敛 |
| 滚到未渲染区可能轻微跳动 | 该区域首次进入视口才真正渲染 |
| 会话内搜索跳转先落到估算位置 | 「跳到某条消息」依赖 `scrollIntoView`，命中占位高度，渲染后位置会被校正 |
| 把整页渲染成图或 PDF 的工具可能漏掉屏外内容 | 打印 / 长截图 / 导出类工具沿用视口判断。CSSWG 2024-06 已裁定「打印时按可见处理」，但各引擎跟进时间不一 |
| toast 位置可能轻微偏移 | toast 用锚元素 `getBoundingClientRect()` 定位，锚点在屏外时取到占位矩形 |
| 浏览器 Ctrl+F 能搜到，但首次搜索可能卡一下 | 命中后会被强制渲染，定位可能需要再滚动校正一次。DSH 桌面版没有页内查找，不受影响 |

浮层不会被裁剪：消息正文容器没有 `position:absolute/fixed/sticky`，菜单、tooltip、
图片查看器都 portal 到 `document.body`。

## 兼容性

| 维度 | 说明 |
|---|---|
| DSH 版本 | **0.2.1-rc.2 / rc.3 / rc.5** 实测通过（2026-10-22 / 10-24 / 11-01）；**0.2.2-rc.1、rc.2、rc.3、rc.4、rc.5 已适配**（2026-11-05 / 11-11 / 11-13 / 11-17 / 11-18，接口核对）；**0.2.3-alpha.1 已适配**（2026-11-22，源码级核对；v1.0.11 的适配判断有误，v1.0.12 修正）；**0.2.3-alpha.2 已适配**（2026-11-23，产物级核对，只改了 Node 版本要求）；**0.2.3-alpha.3 已适配**（2026-11-28，产物级核对，插件代码无需改动）；**0.2.3-alpha.4 已适配**（2026-12-05，产物级核对，插件代码无需改动）；**0.3.0-alpha.1 已适配**（2026-12-12，产物级核对，插件代码无需改动）；**0.3.0-rc.1 已适配**（2026-12-12，产物级核对，插件代码无需改动）；**0.3.0-rc.2 已适配**（2026-12-14，产物级核对，插件代码无需改动）；**0.3.0-rc.3 已适配**（2026-12-16，产物级核对，插件代码无需改动）；**0.3.0-rc.4 已适配**（2026-12-18，产物级核对，插件代码无需改动）；**0.3.0-rc.5 已适配**（2026-12-23，产物级核对，插件代码无需改动）。**0.4.0-alpha.1 已适配**（2026-12-24，产物级核对，插件代码无需改动）。**0.4.0-alpha.2 已适配**（2026-12-26，产物级核对，插件代码无需改动）。**0.4.0-rc.1 已适配**（2026-12-27，产物级核对，插件代码无需改动）。**0.4.0-rc.2 已适配**（2026-12-29，产物级核对，插件代码无需改动）。**0.4.1-alpha.1 已适配**（2026-12-29，产物级核对，插件代码无需改动）。**0.4.1-alpha.2 已适配**（2027-01-01，产物级核对，插件代码无需改动）。rc.1 的 Go 高亮卡死修复与「折叠后只保留最后一条回答」开关、rc.2 的 markdown fence 包裹层与「向上加载更早消息」、rc.3 新增的「DeepSeek 会话导入」实验插件，都不与本插件冲突。rc.4 是纯修复版：源码只动了 `experimental/liveshare` 的桌面端分享、`llm` 与 `llm-deepseek` 的异常响应处理三个文件。rc.5 只动搜索链路：8 个源码文件全在 `web`、`web-search-deepseek`、`tool-web` 与「网络搜索」设置卡里，作用是让 DeepSeek 模型改用服务端搜索（不按次计费）。**0.2.3-alpha.1 是跨小版本升级**：Cordis 同步到 4.0.0-rc.12、会话状态迁到新包、大量插件 API 有迁移要求。对本插件有两处真实影响：① **CSS-module 类名换了形态**——`ui-primitives` 的样式从 Web 外壳的 CSS 文件搬到 module 元数据、改由 renderer 在挂载时安装，哈希也从 Vite 换成了 lightningcss 的 `[hash]_[local]`，类名由 `_<local>_<hash>` 变成 `<hash>_<local>`（官方升级指南 `client-module-metadata` 明确写了这件事，并建议插件不要匹配生成类名）；v1.0.12 起两种形态都匹配。② **模块系统不再清扫 `style[data-plugin]` 标签**（`removeOwnedStyles` 已移除，框架只安装模块自带元数据声明的样式、且从不扫描 DOM），所以插件自己管好标签：带自己的身份标记、`apply` 时先清旧副本。其余照旧：`MarkdownText` 的 `clsx(css.markdown, …)`、`ChatFlow` 的 `entries.map`、`window.__ModuleLoader__.load({id, factory})`、`ctx.effect` 都在；`content-visibility`/`contain-intrinsic` 全仓仍为 0 处、`useVirtualizer` 位置不变、消息列表仍无虚拟化。**0.2.3-alpha.2 只改了 Node 版本下限**（`engines.node` 变为 `^24.22.3 \|\| >=26.13.1`，内置 undici 的安全修复版本）：与 alpha.1 相比，10 个契约文件逐字节相同，全仓代码文件只有 11 个变化，落在 `packages/` 里的 3 个还都是注释——没有客户端 DOM/CSS 契约变化，插件不需要改；这条要求只影响用源码或 npm 跑 Host 的人，插件的 Host 半边是空函数、不碰 Node API。**0.2.3-alpha.3 是大版本**（React 19、工具注册表重构、`ui-primitives`/`ui-slots`/`ui-dockkit` 改成动态插件包），但对本插件零影响：`data-chat-flow` 仍挂在聊天列上、`MarkdownText` 仍 `clsx(css.markdown, …)`、`FileTypeIcon` 仍 `clsx(css.icon, css[type])`、`ChatFlow` 仍 `entries.map`；新出现的**包样式隔离**是每个包自己 opt-in 的 `@scope`（`document-styles.ts` 只作用于模块 `meta` 声明的样式表），插件手写的那条全局样式不受影响；`DshClientModuleManifest` 仍只要求 `id` + `factory`。**0.3.0-alpha.1 是 0.2.3 之后的第一个 minor**（导入 DeepSeek 会话、会话面板重做、启动与流式提速、多列表格改为正文内换行+表内横向滚动），对本插件仍然零影响：`MarkdownText.tsx`、`ChatFlow.tsx`、`FileTypeIcon.tsx` 与模块系统四个文件（`manifest`/`system`/`entry-lifecycle`/`index`）全部逐字节未变，`ChatView` 只是给滚动容器加了 `tabIndex={-1}` 与「转轮导航隐藏时把焦点交给正文」，`data-chat-flow` 与 `renderSlot('conversation.chat.flow')` 位置不变。唯一动到我们选择器的是 `MarkdownText.module.css`（表格滚动规则改写成 `:where()` 包裹），但类名哈希由文件路径决定、不由内容决定，所以仍是 `G5Nw3G_markdown`。**0.2.3-alpha.4 是加载与交互优化的版本**（会话多/重试记录多/历史图片多时启动与会话加载更快、切换侧栏标签与开合会话面板更跟手、`@property` 让行距变化只重排该行、用 `container-type: inline-size` 取代 JS 测宽表宽度），对本插件同样零影响：`MarkdownText` 与两个 CSS 模块逐字节未变（所以类名哈希与 alpha.3 完全相同）、`ChatView` 只是把 `hasMore` 收窄到「未被折叠的会话」、`document-styles.ts` 与加载器 `entry-lifecycle.ts` 一字未动。`package.json` 里 `engines.dsh` 声明为 `>=0.2.1-rc.2`：DSH 用 `semver.satisfies(…, { includePrerelease: true })` 校验，所以预发布版（含 `0.2.3-alpha.3`）都满足；用默认 semver 语义的第三方工具会认为不满足，这是 DSH 自己的放宽规则。`immediately: true` 让这个包在启动第一批发包里预取——它只有几 KB，但换来样式在首屏渲染前就位，避免长会话先按原高度排版再回流。**0.3.0-rc.1 是本系列首个候选版**：16 个契约文件与 alpha.1 逐字节相同（`ChatView`、`ChatFlow`、`ChatGroupSeat`、`MarkdownText`、`FileTypeIcon`、模块系统四个文件、`document-styles`、`types.ts` 全未变），客户端非版本号改动只有 `ui-primitives` 的 `HoverCard.tsx` 与会话面板 / 子智能体页；`ui-chat` 产物里 `data-chat-flow` 51 处、`content-visibility` 0 处、类名仍是 `G5Nw3G_markdown` / `yX2x5q_markdown`。发布说明里的「长会话滚动提速」是 0.3.0 线更早提交的成果（alpha.1→rc.1 之间 `ui-chat/src` 零改动），**仍不含虚拟滚动、也没有 `content-visibility`**。**0.3.0-rc.2 是候选版补丁**：16 个契约文件仍与 rc.1 逐字节相同，客户端 15 处非版本号改动全在轨迹表、插件管理页、交付清单、会话面板、工具节点与模块注册表，其中两处只是把注释里的内部笔记路径改成了 `docs/`；`ui-chat` 产物 `data-chat-flow` 仍 51 处、`content-visibility` 仍 0 处，类名不变。**0.3.0-rc.3 同样是候选版补丁**：16 个契约文件仍逐字节相同；客户端 8 处非版本号改动全在 `ui-approval` 与 `ui-user-questions`（审批卡片、提问输入框），不含聊天渲染；产物 `data-chat-flow`×51、`content-visibility`×0、类名不变。它本身是把 CUA 插件默认开启、给投屏预览加虚拟指针，以及聊天模式启用插件时多带工具、Windows 上 CUA 释放按键等修复。**0.3.0-rc.4 只改了一件事**：Bash 工具执行时可以不写 `description`。全仓非 `package.json` 的源码改动只有 3 个文件（`packages/shell/tool-bash/src/index.ts`、`packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts`、一个会话快照），16 个契约文件仍逐字节相同，产物 `data-chat-flow`×51、`content-visibility`×0，类名不变。**0.3.0-rc.5 只改了 pwsh 工具**：执行时可省略 `description`，并改进前台命令超时转后台时的状态显示。非 `package.json` 的源码变化 5 个文件（`tool-pwsh/src/index.ts`、`ui-tool` 的 `terminal-card-model.ts` 与 `bash-sample.tsx`、两个 pwsh 快照），16 个契约文件仍逐字节相同，产物 `data-chat-flow`×51、`content-visibility`×0，类名不变。**0.4.0-alpha.1 是 0.4 线首个版本**（辅助模型配置、多目录工作区、CUA 改进、插件管理双栏、侧栏文档/文件预览改 CodeMirror，发布说明 30 余条），对本插件仍然零影响：`data-chat-flow` 仍挂在 `ChatView` 的 `div.column` 上（`ChatView.tsx:259`），`renderSlot('conversation.chat.flow')` 仍在它内部（`:296`）；`ChatFlow`、`MarkdownText.module.css`、`FileTypeIcon` 及其 CSS、`ChatView.module.css`、`ChatGroupSeat`、`document-styles.ts`、`entry-lifecycle.ts`、`plugin-compatibility.ts`、`types.ts` 全部逐字节未变；`MarkdownText.tsx` 只改了文件头注释；类名仍是 `G5Nw3G_markdown`/`G5Nw3G_compact`、`yX2x5q_icon`/`yX2x5q_markdown`，`ui-chat` 产物 `data-chat-flow` 仍 51 处、`content-visibility` 仍 0 处，聊天列仍无虚拟化。客户端模块系统的 `manifest.ts`/`system.ts`/`index.ts` 改动并把协议拆到新的 `protocol.ts`，但对外契约没变：`window.__ModuleLoader__.load({ id, factory })` 仍是注册入口，`DshClientModuleManifest` 仍只要求 `id` + `factory`，`dsh.client` 仍认 `platform` 与 `immediately`，`ctx.effect` 仍在。`tsdown.client.ts` 只有 `INLINE_SAFE` 名单调整（`dsh-plugin-manager/catalog` 进、`session-controller/client/directories` 出）与 import 改指 `protocol.ts`，`cssModules: { pattern: '[hash]_[local]' }` 一字未改。**0.4.0-alpha.2 是 0.4 线第二个 alpha**（alpha.1→它 228 个提交；新增会话全文搜索、聊天引用保留 Markdown 结构、上下文压缩改到更晚且保留工具结果等）。它确实带了「长会话界面流畅度」优化，但走的是 **CSS 选择器失效范围**这条线，不是跳过屏外渲染：`8e436bb` 让 `ChatNodeSeat` 把行的事实写成属性（`data-chat-empty` / `data-chat-flow-key` 等），去掉 `ChatView.module.css` 里依赖 `:has()`、`:nth-last-child(of)` 的规则（Chromium 会把全页 `:has()` 能影响的元素并成一张失效表，开一下菜单或设置就会重算整段已加载对话的样式）；`8b5582a` 让 `ui-conversation` 不再用 `:has()` 去转录里找当前 View；`22f5e5b` 让会话面板自己打标记；`2ee66f7` 去掉设置页那条 `:has()`；`ce7ae58` 把 CodeMirror 语言包改成动态导入。核对结果：`content-visibility`/`contain-intrinsic` 全仓仍 **0 处**，`useVirtualizer` 仍只在这三处（`TurnNavigator`、`TrajectoryTable`、`InspectorTable`），`ChatFlow.tsx` 与 `ChatGroupSeat.tsx` 逐字节未变，聊天列仍全量挂载。`ChatView.tsx` 的锚点从 L259 移到 **L265**（仍是 `div.column[data-chat-flow]`）、`renderSlot('conversation.chat.flow')` 在 **L303**；两个滚动标记 `data-conversation-overscroll` / `data-conversation-scroll-anchor` 被挪到真正的滚动容器上（`use-chat-scroll.ts` 设上去），`data-chat-flow` 本身没动。`MarkdownText.tsx` 只是把新 prop `textInteractionSource` 透传进渲染器并加进 `memo` 依赖，根节点仍 `clsx(css.markdown, variant === 'compact' && css.compact)`；`MarkdownText.module.css` 内容变了（`user-select`、focus 下划线），类名仍 `G5Nw3G_markdown` / `G5Nw3G_compact`（哈希跟路径走）。`ui-chat` 产物里 `data-chat-flow` 精确锚点仍是 **2 处**（列 + 嵌套步骤容器），`data-chat-flow-key` 11 处、`data-chat-flow-kind` 45 处、`data-chat-empty` 8 处、`content-visibility` 0 处；选择器 13/13。`tsdown.client.ts` 只在 `INLINE_SAFE` 名单里加了 `util-text-secrets` 前缀；`FileTypeIcon`（含 CSS）、`modules` 四个文件、`document-styles.ts`、`plugin-compatibility.ts`、`types.ts` 仍逐字节相同。 **0.4.0-rc.1 是 0.4.0 首个候选版**（汇总 0.3.0-rc.5 以来全部变更；alpha.2→它的树差 40 新增 / 4 删除 / 787 改动，含各包版本号）。发布说明的「长会话界面在加载、滚动、输入、输出、切换时的流畅度」相对 alpha.2 又多了同类 **CSS 变量 / 失效范围封顶**，仍不是跳过屏外渲染：`d9bbc53` 在消息列把 `--dsh-chat-content-width` / `--dsh-composer-card-max-width` 重置为 `initial`（窗口、侧栏、调宽把手变化不再重算整份已加载对话的继承样式）；`722071a` 宽度与 compact 状态只到用它的控件；`392d584` 窗口宽度不进入 dock 内容与 turn 标记；`6df1237` 焦点环只更新当前聚焦控件；`67a7e6c` 侧栏滚动条淡出只动画列表自身；`e769784` 把 `> * + *` 这类无类名间距规则改成带属性的选择器；`de28f19` 把输入框高度变化挡在转录之外；`6deba11`/`6ccffe8`/`9686152` 修滚动锚定/overscroll 标记设到真正滚动容器上的时机。**没有虚拟化也没有 `content-visibility`**：全仓 `content-visibility`/`contain-intrinsic` 仍 0 处，`useVirtualizer` 仍只在 `TurnNavigator`、`TrajectoryTable`、`InspectorTable`，`ChatFlow.tsx` 与 `ChatView.tsx` 逐字节未变（锚点仍 **L265 / L303**）。契约 16 个文件只有 **2 个 DIFF**、均无害：`ChatView.module.css` 加 `.column > *` 两条变量复位（+8 行）；`modules/src/client/index.ts` 只把 `@deepseek-ai/dsh-client-config/types` 类型导入改成 `/client`。其余 14 个（`tsdown.client.ts`、`MarkdownText.tsx` / `.module.css`、`FileTypeIcon.tsx` / `.module.css`、`ChatGroupSeat.tsx`、`modules` 的 `entry-lifecycle`/`manifest`/`system`、`document-styles.ts`、`plugin-compatibility.ts`、`types.ts` 等）逐字节相同。产物：`ui-chat@0.4.0-rc.1` 的 `data-chat-flow` 精确锚点 2 处、`data-chat-flow-key` 11、`data-chat-flow-kind` 45、`data-chat-empty` 8、`content-visibility` 0；类名仍 `G5Nw3G_markdown` / `G5Nw3G_compact` / `yX2x5q_icon` / `yX2x5q_markdown`；选择器 13/13。 **0.4.0-rc.2 是 0.4.0 第二个候选版**（rc.1→它 27 个提交，树差新增 27 / 改动 560，其中 456 个是各包 `package.json` 版本号）。发布说明只列两条修复：`write`/`apply_patch` 等新建文件从 0600 改 0644（受 host umask 约束）；已结束 / 手动停止且带尾随工作的轮次重新显示分叉按钮。**16 个契约文件全部逐字节相同**——`tsdown.client.ts`、`MarkdownText.tsx` / `.module.css`、`FileTypeIcon.tsx` / `.module.css`、`ChatFlow.tsx`、`ChatView.tsx`、`ChatView.module.css`、`ChatGroupSeat.tsx`、`modules` 的 `index`/`entry-lifecycle`/`manifest`/`system`、`plugin-compatibility.ts`、`document-styles.ts`、`types.ts`；锚点仍 **L265 / L303**。仍无虚拟化 / `content-visibility`：全仓 `content-visibility`/`contain-intrinsic` 0 处，`useVirtualizer` 仍只在 `TurnNavigator`、`TrajectoryTable`、`InspectorTable`。rc.2 另有几条同类的 CSS 失效范围收尾（`3df96e0` macOS 窗口留白止于转录前；`37692d7` Windows 标题栏菜单 / 全屏偏移就地化；`40a2fc4` 右侧单栏隐藏时 resize 不重放滑入；`a6d7cfe` 侧栏 Windows 标题栏控件样式范围）；`ui-chat` 内部 6 个文件的分叉按钮修复（`conversation-nodes/turn-tail.ts` 等）不碰契约。产物：类名不变（`G5Nw3G_markdown` / `G5Nw3G_compact` / `yX2x5q_icon` / `yX2x5q_markdown`）；`ui-chat@0.4.0-rc.2` 的 `data-chat-flow` 精确锚点 2 处、`data-chat-flow-key` 11、`data-chat-flow-kind` 45、`data-chat-empty` 8、`content-visibility` 0；选择器 13/13。**0.4.1-alpha.1 是 0.4.1 线首个 alpha**（0.4.0-rc.2→它 **329 个提交**，树差 +662 / -23 / 3319，含各包版本号与新实验包）。**仍无虚拟化、无 `content-visibility`**：全仓 `content-visibility`/`contain-intrinsic` 0 处，`useVirtualizer` 仍只在 `TurnNavigator`、`TrajectoryTable`、`InspectorTable`，`ChatFlow.tsx` 仍 `entries.map`（L83）。契约 16 个文件 **6 DIFF / 10 SAME**，6 个逐个看过均不需改插件代码：`tsdown.client.ts`（`provides` 的 realpath / 重复归属诊断调整，`cssModules.pattern: '[hash]_[local]'` 与 `immediately` 未动）；`util/package-manifest/src/types.ts`（只改 `listedByDefault` 注释）；`MarkdownText.module.css`（排版调整：段距 16→12、标题与粗体 500、链接改继承色+下划线、嵌套列表 / 引用 / 行内代码样式；类名仍 `G5Nw3G_markdown` / `G5Nw3G_compact`）；`ChatFlow.tsx`（新增 `admittingInputs` 分组，`entries.map` 仍在）；`ChatView.tsx`（收件箱状态改读 `useSession(s => s.inbox)`，锚点从 **L265 / L303 移到 L225 / L263**，仍是 `div.column[data-chat-flow]` + `renderSlot('conversation.chat.flow')`）；`ChatView.module.css`（新增 `[data-inbox-admitting]` 间隔选择器与 `:not([data-chat-steering-batch])`，锚点未动）。其余 10 个逐字节相同：`MarkdownText.tsx`、`FileTypeIcon.tsx`/`.module.css`、`ChatGroupSeat.tsx`、`modules` 的 `index`/`entry-lifecycle`/`manifest`/`system`、`plugin-compatibility.ts`、`document-styles.ts`。Cordis 侧本版有 `ctx.use()` 取代 `ctx.plugin()`、生命周期改 `id`/`isLive`/`isReady`/`isDisposed` 等上游同步，但客户端模块系统四文件与 `plugin-compatibility.ts` 未变，客户端自身仍用 `ctx.effect`（`modules/src/client/entries.ts:122/128`、`config-sync.ts:60`），本插件只用 `ctx.effect` 清样式标签，不受影响。产物：`ui-chat@0.4.1-alpha.1` 的 `data-chat-flow` 精确锚点 2 处、`data-chat-flow-key` 11、`data-chat-flow-kind` 47、`data-chat-empty` 10、`data-inbox-admitting` 4、`content-visibility` 0；类名不变；选择器 13/13。**0.4.1-alpha.2 是 0.4.1 第二个 alpha**（alpha.1→它 **380 个提交**、非 merge 254，树差 **+95 / -6 / 1936**，含各包版本号、Cordis 同步与 Lexical 0.54 升级）。**仍无虚拟化、无 `content-visibility`**：全仓 `content-visibility`/`contain-intrinsic` 0 处，`useVirtualizer` 仍只在 `TurnNavigator`、`TrajectoryTable`、`InspectorTable`，`ChatFlow.tsx` 仍 `entries.map`（L83）。契约 16 文件 **4 DIFF / 12 SAME**：`MarkdownText.module.css`（只动图片排版：新增 `.imageLine` / `.contentAbove` / `.contentBelow`，`.imageButton` 规则重组；根类仍 `G5Nw3G_markdown` / `G5Nw3G_compact`）；`ChatView.tsx`（`renderSlot('conversation.chat.flow')` 外包一层 `<UserMessageBubble.Group>` 上下文，`fileImages` 增加 host 未就绪时隐藏图片的守卫；**锚点从 L225 / L263 移到 L233 / L272**，仍是 `div.column[data-chat-flow]` + renderSlot）；`modules/src/client/index.ts`（`ctx.reflect.provide(...)` 改 `ctx[Symbol.for('cordis.services')].provide(...)`，2 行）；`modules/src/client/entry-lifecycle.ts`（`entry.ctx.registry.delete(...)` 改 `ctx[Symbol.for('cordis.components')].delete(...)`，并补类型导入）。12 个逐字节相同：`tsdown.client.ts`、`MarkdownText.tsx`、`FileTypeIcon.tsx`/`.module.css`、`ChatFlow.tsx`、`ChatView.module.css`、`ChatGroupSeat.tsx`、modules 的 `manifest` / `system`、`plugin-compatibility.ts`、`document-styles.ts`、`util/package-manifest/src/types.ts`。Cordis 本版同步 `fiber.setInject()`、`fiber.settle()` / `snapshot` / `Fiber.then`、`Fiber.await()` 按原始抛出值拒绝、`ctx.get()` 去 `strict` 等；客户端模块系统仍保留 `window.__ModuleLoader__.load`，客户端自身仍用 `ctx.effect`（`modules/src/client/entries.ts:122/128`、`config-sync.ts:60`），本插件只用 `ctx.effect` 清样式标签，不受影响。本版另有聊天侧性能提交（`perf(ui-primitives): measure long message text in one range`、`perf(ui-primitives): fit user bubbles in the resize frame with paint-only clipping`、`perf(ui-chat): stop starting row transitions that the fold batch cancels`），作用在用户气泡测量/裁剪与行过渡，不替代助手正文的屏外跳过。产物：`ui-chat@0.4.1-alpha.2`（client.js 567,743 字符）`data-chat-flow` 精确锚点 2 处、`data-chat-flow-key` 11、`data-chat-flow-kind` 47、`data-chat-empty` 10、`data-inbox-admitting` 4、`content-visibility` 0；类名不变；选择器 13/13。 |
| 会静默失效的地方 | 命中依赖前端 CSS-module 类名（消息正文容器的本地名 `markdown`）。DSH 前端一旦改名、改结构、或再换一次构建管线，规则就会**静默失效**：页面一切正常，只是没有优化。0.2.3 就换过一次形态，v1.0.11 因此完全没命中。前端的根节点上没有可长期依赖的稳定属性（`data-markdown-variant` 只在紧凑变体上出现），所以只能匹配类名。用上面「装完怎么确认」那条命令可以分清是「没生效」还是「没效果」。v1.0.17 起还加了一次**有界自检**：挂载后最多查 8 次（约 12 秒）、命中即停，若聊天列里已经渲染出助手内容却一个都没匹配上，就在控制台 `console.warn` 一次并提示去看「装完怎么确认」——只告警一次、每页一次，不会持续轮询 |
| 浏览器 | 需要 Chromium 85+（`content-visibility`）。Electron 与新版 Chrome/Edge 均满足 |
| Firefox / Safari | Firefox 125+、Safari 18+ 起支持（Safari 17.6 及更早不支持）。老版本浏览器会忽略这条规则 —— 退化为「没有优化」，不会出错 |
| `engines.dsh` 与 prerelease | 本包声明 `engines.dsh: ">=0.2.1-rc.2"`。按**严格** semver，`0.3.0-alpha.1` 这类 prerelease **不满足**它（prerelease 只被同一 `major.minor.patch` 的 comparator 接纳）；DSH 放行是因为它用 `semver.satisfies(..., { includePrerelease: true })`（`packages/boot/app-boot/src/plugin-compatibility.ts`）。第三方工具若按默认参数判兼容，会把本插件误判成「不支持 0.3.0」 |
| bundle entry id 前缀 | 本插件插入的 bundle entry id 是 `dsh-chat-perf-css`，不带 `包名:` 前缀。DSH 建包指引里建议带前缀（`creation-recommendations` 的文案，0.2.2 起就有），但**没有任何代码校验**，官方自己的 bundle 也不遵守。不改 id 的原因是 profile 的 `cordis.patch.yml` 覆盖层按 **entry id** 键控——改名会让用户写过/禁用过的该条目变成孤儿配置 |

## 反馈

用着不对、或者某处没生效，直接开 [Issue](https://github.com/Light-EI/dsh-chat-perf-css/issues) 就行。报「没生效」时请一并给出：DSH 版本，以及「装完怎么确认」那条命令的输出（匹配数 / 生效数）。

## 许可

MIT，见 [LICENSE](LICENSE)。
