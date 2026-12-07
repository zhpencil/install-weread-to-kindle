# install-weread-to-kindle

给越狱 Kindle 安装「微信读书」：从书架像打开一本书一样启动，全屏无地址栏，
阅读页沉浸（隐藏原生状态栏），登录一次长期有效。

实测机型：Kindle Paperwhite 5 · 固件 5.16.2.1.1 · Universal Hotfix（sh_integration）。

同时它也是一个 **Agent Skill**：仓库根目录的 `SKILL.md` 让 AI 助手
（Qoder / Claude Code / Codex 等支持 `SKILL.md` 的工具）按标准流程完成安装、
修复封面、排查故障与卸载。

---

## 效果

- 书架多出一本「微信读书」，封面为竖排书法字标
- 点击后直接进入微信读书网页版（ink.weread.qq.com），无浏览器地址栏
- 书架底部工具栏保留微信原生样式，左侧多一个「退出」，点击回 Kindle 主页
- 进入阅读页自动隐藏 Kindle 原生状态栏，回书架自动恢复
- 扫码登录一次，之后（cookieJar 持久化）不再重复登录

## 前置条件

- 已越狱的 Kindle，且 hotfix 支持 scriptlet（`documents/` 下的 `.sh` 会出现在
  书架并可以 root 权限运行；Universal Hotfix 2.5+ 自带该能力）
- 一根 USB 数据线、一台电脑（Windows / macOS / Linux）
- **开 WiFi 前务必确认 OTA 自动更新已封锁**，否则固件升级会破坏越狱

本仓库从「已经越狱并能运行 scriptlet」开始，不包含越狱与 hotfix 本身的安装步骤；
不同机型/固件的越狱方式差异很大，请以 MobileRead 对应机型帖为准。

## 安装（三选一）

不管用哪种方式，完整流程都是：

1. USB 连接 Kindle，确认它的根目录同时有 `documents/` 与 `extensions/`；
2. 运行下面的部署脚本（或手动复制两个路径）；
3. 安全弹出、拔线；
4. 在 Kindle 书架点击「微信读书」；
5. 首次启动用手机扫码登录，之后直接进入书架。

### 1. Windows（推荐）

```powershell
powershell -ExecutionPolicy Bypass -File scripts\deploy_windows.ps1
```

脚本会自动寻找同时包含 `documents\` 与 `extensions\` 的盘符，复制文件并做
MD5 校验；找不到时可显式指定：`-KindleDrive D:`。

### 2. macOS / Linux

```sh
./scripts/deploy.sh            # 自动探测 /Volumes/Kindle 等挂载点
./scripts/deploy.sh /mnt/us   # 或手动传挂载点
```

### 3. 手动复制

1. 把 `assets/wereadapp/` 整个目录复制到 Kindle 的 `extensions/wereadapp/`
2. 把 `assets/scriptlet/微信读书.sh` 复制到 `documents/`

完成后**安全弹出** Kindle，在书架点击「微信读书」，按提示用手机微信/微信读书
扫码登录一次即可。

## 更换封面

封面就是 scriptlet 文件头部的 `# Icon:`（base64 PNG）。准备一张 3:4 的 PNG
（如 600×800），然后：

```sh
python scripts/build_scriptlet.py --cover 你的封面.png
```

脚本只会替换 `# Icon:` 这一行，安装逻辑保持不变。重新复制到 Kindle 后，
若书架仍显示旧图，重新插拔 USB 或重启即可刷新索引。

## 目录结构

```
install-weread-to-kindle/
├── SKILL.md                     # Qoder Skill 入口：安装/验证/卸载流程
├── README.md                    # 本文件
├── assets/
│   ├── wereadapp/               # 复制到 extensions/wereadapp 的 WAF 外壳应用
│   │   ├── index.html           # 加载固件共享库 + 本地脚本
│   │   ├── app.js               # 外壳逻辑：iframe、注入、消息桥、状态栏
│   │   ├── config.xml           # WAF 应用清单（网络/手势/cookie/资源声明）
│   │   ├── pillowHelper.js      # 原生状态栏/系统事件帮助库
│   │   ├── settings.js          # 站点 URL（默认 ink.weread.qq.com）
│   │   └── js/wereadshim.js     # 注入微信读书页面的最小化 shim
│   └── scriptlet/
│       ├── 微信读书.sh           # 书架启动器（root 安装 + 注册 + 启动）
│       └── cover.png            # 600×800 书法字标封面
├── scripts/
│   ├── deploy_windows.ps1       # Windows 一键部署
│   ├── deploy.sh                # macOS/Linux 一键部署
│   └── build_scriptlet.py       # 从 PNG 重建 scriptlet 的 Icon 头
└── references/
    ├── architecture.md          # 架构与实现细节（深度）
    └── troubleshooting.md       # 症状 → 原因 → 处理
```

## 技术原理

### 整体架构

```
┌─ Kindle（Linux）───────────────────────────────────────────┐
│  appmgrd ──启动── /usr/bin/mesquite -l com.weread.ink      │
│                          │                                 │
│  ┌─ /var/local/mesquite/wereadink/（WAF 应用目录）───────┐  │
│  │  index.html + app.js          （外壳页，同源）        │  │
│  │    └─ <iframe id="wereadFrame">                      │  │
│  │         └─ https://ink.weread.qq.com/ （跨域站点）   │  │
│  │              ↑ 被注入 js/wereadshim.js                │  │
│  │                (kindle.device.loadResource)            │  │
│  └───────────────────────────────────────────────────────┘  │
│  pillowHelper ⇄ com.lab126.pillow（原生状态栏 hideMe/showMe）│
└─────────────────────────────────────────────────────────────┘
```

### 1. 为什么用 Mesquite（WAF）应用

Kindle 没有对第三方开放 webview API；内置浏览器又带地址栏等系统 UI。Mesquite
（WAF）是亚马逊自带的 WebApp 框架（商店、帮助、浏览器都是它）。越狱设备用
scriptlet 以 root 把自定义 WebApp 写进系统注册表 `appreg.db`，就能像普通书一样
从书架启动，全屏运行任意网页。

### 2. scriptlet 启动链路

书架上的「微信读书.sh」由 hotfix 的 sh_integration 以 root 执行：

```
执行 微信读书.sh
  → cp -rf /mnt/us/extensions/wereadapp/. /var/local/mesquite/wereadink/
  → 向 /var/local/appreg.db 写入 com.weread.ink
      lipcId / command / supportedOrientation=U / unloadPolicy=unloadOnPause
  → lipc-set-prop com.lab126.appmgrd start app://com.weread.ink
  → mesquite 以 file:///var/local/mesquite/wereadink/ 打开外壳页
```

注意升级是**覆盖复制**而不是删除重建：Mesquite 的 cookieJar 就存在
`/var/local/mesquite/wereadink/cookieJar`，`rm -rf` 会导致每次启动都要重新扫码。

### 3. 外壳页与 iframe

`index.html` 加载固件共享库（`/var/local/mesquite/shared/javascripts/` 下的
Kindle.js、applicationManager.js、device.js 等）以及本地 `app.js`。`app.js`
在收到应用 `go` 事件后创建全屏 `<iframe id="wereadFrame">` 并加载微信读书 ink 站。

之所以不直接跳转、而用 iframe：WAF 页面直接导航到外部域会被来源/XSS 检查拦截；
而系统商店应用本身就是用 `<iframe id="storeFrame">` 装外部站点的，这是官方形态。

### 4. 跨域注入：loadResource

外壳需要往跨域的微信读书页面里注入一段本地 JS（shim）。固件提供了
`kindle.device.loadResource(frameId, resourceId)`——`userAgent.js` 的注释写明它
「Loads a local javascript file into any frame … used to override the xss
security」。资源须在 `config.xml` 里声明：

```xml
<kindle:asset key="wereadshim" value="js/wereadshim.js" />
```

iframe 每次整页导航都是新 document，`app.js` 会在 `onload` 后用 12 次 × 700ms
的窗口反复尝试注入，shim 内部用 `window.__WRK_SHIM__` 防重复执行，注入成功后
再通过消息桥通知外壳。

### 5. postMessage 消息桥

shim 在 iframe 内用 `window.parent.postMessage(JSON.stringify(msg), '*')` 与外壳
通信；外壳校验 `e.source === frame.contentWindow` 后才处理：

| 消息 | 动作 |
| --- | --- |
| `{wrk:'1', mode:'reader'}` | 阅读页：`pillowHelper` 隐藏原生状态栏 |
| `{wrk:'1', mode:'shelf' / 'login'}` | 书架/登录页：恢复原生状态栏 |
| `{wrk:'1', exit:'home'}` | `kindle.appmgr.start('com.lab126.booklet.home')` 回主页 |

### 6. 沉浸状态栏

原生状态栏由 `com.lab126.pillow` 管理。`pillowHelper.Run('default_status_bar',
appId, "nativeBridge.hideMe(); …")` 可以让它隐藏、`showMe()` 让它恢复；任何一步
失败都安全降级为「状态栏可见」，不会把用户困在应用里。

### 7. 登录持久化

`config.xml` 中 cookiejar 配置为 `persistent=true / usePrivateCookies=false /
useDeviceCookies=true`，Mesquite 把微信读书的登录 cookie 持久化在应用目录内的
`cookieJar` 文件里。安装脚本只做覆盖复制，因此升级应用不会丢登录。

### 8. shim 做什么（刻意最小化）

微信读书自身的 UI 保持原样，shim 只做三件事：

1. 去掉 `#shelfToolBar.shelfToolBar_Expand` 加在书架底栏上的巨大 `padding-bottom`
   （即底部一大块白色空白），尺寸/字号/排版全部沿用微信原生；
2. 在书架底栏最左侧插入「退出」（复用微信自己的 `toolBar_item` / `toolBar_txt`
   class，字体颜色天然一致），点击回 Kindle 主页；
3. 检测到阅读页（`#readerPage`）就上报 `mode:reader`，让外壳隐藏状态栏。

完整实现细节见 [`references/architecture.md`](references/architecture.md)，
症状排查见 [`references/troubleshooting.md`](references/troubleshooting.md)。

## 卸载

1. USB 删除 `documents/微信读书.sh` 与 `extensions/wereadapp/`
2. （可选，root shell）删除 `/var/local/mesquite/wereadink` 并清理
   `appreg.db` 中 `com.weread.ink` 的记录，详见 troubleshooting 文档

## 致谢

- [KUAL](https://wiki.mobileread.com/wiki/KUAL) 与 MobileRead Kindle Developer's
  Corner：Mesquite / booklets / `appreg.db` / LIPC 的知识几乎都来自这个社区。
- Universal Hotfix 的 `sh_integration`：让 `documents/*.sh` 能以 root 运行，
  是整条安装链路的前提。
- [WebLaunch](https://github.com/ngreatorex/WebLaunch)：全屏 Mesquite WebApp
  的早期实践，`pillowHelper.js` 与外壳思路受其启发。
- [KindleForge](https://github.com/KindleTweaks/KindleForge)：证明了在 2026 年的
  固件上「脚本部署 + `appreg.db` 注册 + LIPC 拉起 WebApp」依然可行。

## 安全与声明

- 安装脚本以 root 运行，修改任何脚本前请先自行审查；本仓库脚本只做复制、
  `appreg.db` 注册与启动，不读取账号信息。
- 诊断只记录 `cookieJar` 的大小/时间，**永不复制其内容**；请勿在任何地方
  分享你的 `cookieJar`。
- 「微信读书」及书法字标是腾讯公司的商标/作品，本仓库仅用于个人设备上的
  学习与自用场景。
- 越狱设备开 WiFi 前请确保 OTA 更新已封锁。

## 许可

本仓库中作者编写的脚本与外壳代码可自由用于个人学习与自用；`pillowHelper.js`
等来自 Kindle 社区/固件示例的辅助文件，版权归其原作者，使用前请自行确认适用条款。
