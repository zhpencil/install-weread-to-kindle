# 架构说明：WeRead on Kindle

本文记录「微信读书」Kindle 版（`com.weread.ink`）各层的设计、关键决策与踩过的坑。
设备实测环境：Kindle Paperwhite 5，固件 5.16.2.1.1，Universal Hotfix（sh_integration）。

## 1. 为什么走 Mesquite（WAF）应用

- Kindle 没有对第三方开放的 webview API，内置浏览器又带地址栏/工具栏，无法做到沉浸。
- Mesquite（WAF）是亚马逊自带的 WebApp 框架，商店、帮助、浏览器都是它做的应用。
- 越狱设备可以通过 scriptlet（`documents/` 下的 `.sh`，以 root 运行）把自己的
  WebApp 注册进 `appreg.db`，然后像普通书一样从书架启动、全屏运行任意网页。

## 2. 启动链路

```
用户点书架上的「微信读书.sh」
  → sh_integration（hotfix）以 root 运行脚本
  → cp -rf /mnt/us/extensions/wereadapp/. /var/local/mesquite/wereadink/
  → 写 /var/local/appreg.db（注册 com.weread.ink）
  → lipc-set-prop com.lab126.appmgrd start app://com.weread.ink
  → /usr/bin/mesquite -l com.weread.ink -c file:///var/local/mesquite/wereadink/
```

`appreg.db` 注册 SQL（脚本内原样）：

```sql
INSERT OR IGNORE INTO interfaces(interface) VALUES('application');
INSERT OR IGNORE INTO handlerIds(handlerId) VALUES('com.weread.ink');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('com.weread.ink','lipcId','com.weread.ink');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('com.weread.ink','command','/usr/bin/mesquite -l com.weread.ink -c file:///var/local/mesquite/wereadink/');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('com.weread.ink','supportedOrientation','U');
INSERT OR REPLACE INTO properties(handlerId,name,value) VALUES('com.weread.ink','unloadPolicy','unloadOnPause');
```

脚本诊断输出：

- 安装日志：`/mnt/us/weread-install.log`（全部 stdout/stderr 重定向到这里）。
- 运行时抓包：启动后 30 秒自动落盘到 `/mnt/us/mesquite-debug/`：
  `runtime/messages.txt`、`runtime/weread-log.txt`（grep weread/wafjs/loadresource/
  mesquite）、`runtime/appdir.txt`、`runtime/storage.txt`、`appreg.db` 副本。
  `cookiejar.txt` 只记录 `ls -l`（大小/时间），绝不复制 cookie 内容。

## 3. 外壳应用（index.html + app.js）

`index.html` 加载固件共享库（路径固定）：

```
/var/local/mesquite/shared/javascripts/Kindle.js, logging.js, eventing.js,
object.js, storage.js, applicationManager.js, enums.js, device.js
```

外加本地 `pillowHelper.js`（状态栏/系统事件库）、`settings.js`（可改的站点
URL，默认 `https://ink.weread.qq.com/`）、`app.js`（壳逻辑）。

`app.js` 用 `Kindle.use` 拿到 bundle，监听 `applicationManager` 的
`go / pause / unload` 事件：

- `go`：创建 `<iframe id="wereadFrame">`（fixed 定位、100%×100%、白底）并加载站点。
- `pause / unload`：恢复原生状态栏、停掉注入定时器。

为什么必须是 iframe：WAF 页面直接 `location.href` 跳外部站点会被 XSS/来源检查拦截；
而商店应用本身就是 `<iframe id="storeFrame">` 装外部站点（无域名白名单限制），
是官方认可的形态。

## 4. Shim 注入（跨域 iframe 内执行本地 JS）

- `config.xml` 声明资源：`<kindle:asset key="wereadshim" value="js/wereadshim.js" />`
- 注入 API 按固件代数不同，app.js 依次探测：
  1. `kindle.device.loadResource(frameId, resourceId)`
  2. `kindle.userAgent.loadFrameResource(frameId, resourceId)`
  3. `kindle.dev.loadResource(frameId, resourceId)`

固件 `userAgent.js` 对 `loadFrameResource` 的注释明确写着「Loads a local javascript
file into any frame … used to override the xss security」，即官方允许的跨域注入通道。

时序处理：

- iframe 每次整页导航都是新 document，`onload` 后重新注入。
- `armInjection`: 每次导航后 12 次 × 700ms 反复注入，直到 shim 报活
  （后期可优化为收到 postMessage 即停止）。
- shim 用 `window.__WRK_SHIM__` 防重复执行。

## 5. postMessage 桥

shim 在 iframe 内，通过 `window.parent.postMessage(JSON.stringify(msg), '*')`
与外壳通信；外壳用 `e.source === frame.contentWindow` 校验来源。

| 消息 | 含义 | 外壳动作 |
| --- | --- | --- |
| `{wrk:'1', mode:'reader'}` | 进入阅读页 | `pillowHelper` 隐藏原生状态栏 |
| `{wrk:'1', mode:'shelf'}` / `'login'` | 书架/登录页 | 恢复原生状态栏 |
| `{wrk:'1', exit:'home'}` | 用户点「退出」 | `kindle.appmgr.start('com.lab126.booklet.home')` |

## 6. 沉浸状态栏（pillow）

- `pillowHelper.Run('default_status_bar', appName, "nativeBridge.hideMe(); return 'hidden';")`
  隐藏底部原生状态栏；`showMe()` 恢复。失败时安全降级为状态栏可见。
- 固件 `pillow.js` 的 decanter chrome 白名单只有 `com.lab126.browser / helpapp /
  store`，本应用不在名单内，`configureChrome` 会走 legacy 的 searchBar 分支；
  app.js 两个分支都实现了，并在 systemMenu 里放了一个兜底「退出微信读书」入口。
- 日志：`kindle.device.log('Kindle', 'WEREADINK …', 'info')`（5.16 没有
  `kindle.dev.logEvent`，早期用它导致日志全丢）。

## 7. Cookie 持久化（登录保持）

`config.xml` 的关键配置：

```xml
<kindle:cookiejar>
    <kindle:asset key="persistent" value="true" />
    <kindle:asset key="usePrivateCookies" value="false" />
    <kindle:asset key="useDeviceCookies" value="true" />
    <kindle:asset key="useAccessToken" value="true" />
</kindle:cookiejar>
```

Mesquite 把 cookie jar 存在**应用目录内部**：`/var/local/mesquite/wereadink/cookieJar`。

因此升级脚本必须是「覆盖复制」：

```sh
mkdir -p "$TARGET_DIR"
cp -rf "$SOURCE_DIR"/. "$TARGET_DIR"/
```

绝不能 `rm -rf "$TARGET_DIR"` 后再复制——那会把 `cookieJar` 一起删掉，每次启动都要
重新扫码登录。这是本项目修过的一个根因。

## 8. shim 行为（刻意最小化）

`js/wereadshim.js` 只做三件事：

1. **书架底部工具栏**：微信读书的 `#shelfToolBar` 会因为 `shelfToolBar_Expand` 类
   获得巨大的 `padding-bottom`（整块白色区域）。shim 只把该 padding 清零，工具栏
   的尺寸、字号、排版全部保持微信读书原生样式。
2. **「退出」入口**：在工具栏最左侧插入 `<span id="wrk-exit" class="toolBar_item">
   <div class="toolBar_txt">退出</div></span>`，复用微信自己的 class 获得同款字体；
   `float:left` 靠左；点击 `stopPropagation` 后发 `{exit:'home'}`。每 800ms tick
   一次，书架重渲染后自动重新插入。
3. **阅读模式上报**：检测到 `#readerPage` 即 `post({mode:'reader'})`，由外壳隐藏
   原生状态栏。

历史教训（不要重复）：完整的「Kindle 风格」重做（自定义顶部菜单、隐藏/重排阅读
工具栏、翻页动画、滑动翻页、首行缩进）实现问题多且观感差，已全部撤回；用户要求
保留微信读书网页版原生 UI，只保留 退出 + 工具栏修正 + 登录保持 + 沉浸状态栏。

## 9. config.xml 关键项速查

| 配置 | 值 | 作用 |
| --- | --- | --- |
| `kindle:network/initialDNS` | `false` | 不用初始 DNS，交给网络栈 |
| `kindle:network/enableCaching` | `false` | 禁用传输缓存，WeRead 自己管缓存 |
| `kindle:network/maxConnections` | `6` | 并发连接数 |
| `kindle:cookiejar` | 见上 | 持久登录 |
| `kindle:gestures` | tap `fire_on_tap:1 max_updown_delta:0` + swipe | 否则 WAF 页面收不到触控事件 |
| `feature[gestures]` | `yes` | 同上，必须开启 |
| `kindle:chrome/configureSearchBar` | `none` | 不显示搜索栏 |
| `kindle:resources/ApplicationCachePath` | `/var/local/mesquite/wereadink/resource/appcache` | WAF 应用缓存目录（必须可写） |
| `kindle:resources/wereadshim` | `js/wereadshim.js` | 注入资源声明 |
| `kindle:settings/saveContext` | `no` | 不保存上下文快照 |
| `kindle:settings/disable-wua-features` | `yes` | 关掉 WUA 统计 |

## 10. Scriptlet 头部格式

```sh
#!/bin/sh
# Name: 微信读书
# Author: Qoder
# Icon: data:image/png;base64,iVBORw0...
# DontUseFBInk
```

- `# Name:` 显示名；`# Icon:` 是书架封面（base64 PNG，一整行，本项目用 600×800
  竖排书法字标封面）；`# DontUseFBInk` 让 hotfix 不用 FBInk 显示执行状态。
- 封面更换后，书架缩略图可能因索引缓存不刷新：重新插拔 USB 或重启 Kindle。

## 11. 兼容性备注

- 5.16.2.1.1 (PW5) 实测通过；其他 Mesquite 5.x 机型理论上通用，但
  `shared/javascripts/` 路径与 `loadResource` API 名称需按固件确认。
- 共享 JS 里 `kindle.device.log` 可用；`kindle.dev.logEvent` 在 5.16 不存在。
- ES5 语法：Kindle WebKit 老版本，shim 与外壳代码避免 ES6。
