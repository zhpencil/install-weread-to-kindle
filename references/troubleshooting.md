# 故障排查：WeRead on Kindle

## 日志与现场

| 位置 | 内容 |
| --- | --- |
| `/mnt/us/weread-install.log` | 安装全过程：复制、appreg 注册输出、启动 |
| `/mnt/us/mesquite-debug/` | 每次启动后 30 秒自动抓取的现场（PC 可见） |
| `mesquite-debug/cookiejar.txt` | 仅 `ls -l` 的大小/时间，永不复制内容 |
| `mesquite-debug/appreg.db` | 注册表副本，可 `sqlite3 appreg.db` 查 |
| `mesquite-debug/runtime/messages.txt` | 启动后 30 秒的 `/var/log/messages` |
| `mesquite-debug/runtime/weread-log.txt` | 其中 weread/wafjs/loadresource/mesquite 相关行 |
| `mesquite-debug/runtime/appdir.txt` | `/var/local/mesquite/wereadink` 全量 `ls -laR` |
| `mesquite-debug/runtime/storage.txt` | wereadink / localstorage 相关路径搜索结果 |

页面内日志在设备 messages 里搜 `WEREADINK`（外壳 `kindle.device.log` 输出的前缀）。

## 症状 → 处理

**1. 书架上找不到「微信读书」**
- 确认 hotfix 带 sh_integration（其它越狱脚本 .sh 能在书架显示即正常）。
- 文件名必须是 `微信读书.sh`，放在 `documents/` 根目录。
- 索引滞后：重新插拔 USB 或重启 Kindle。

**2. 封面还是旧图标**
- 脚本头部 `# Icon:` 行必须是单行完整 base64（png）。
- Kindle 索引缓存：重新插拔或重启后刷新。
- 用 `scripts/build_scriptlet.py` 重新生成可避免手改坏这一行。

**3. 启动后白屏 / 打不开**
- `weread-install.log` 里 `source missing, abort` → `extensions/wereadapp` 没复制全。
- 看 `runtime/weread-log.txt` 是否有 `loadResource … failed` 或 `API missing`。
- 网络问题：`initialDNS=false` 时仍依赖系统 DNS；检查 Kindle 联网状态。
- 改过 `settings.js` 的 URL 拼错也会白屏。

**4. 出现原生地址栏/搜索栏**
- 预期内：app.js 对非 decanter 白名单应用走 legacy searchBar 配置，只保留一个
  menu 按钮；`configureSearchBar=none` 已在 config.xml 里关闭搜索。
- 若要更干净，可直接在 Kindle 系统菜单里关闭该应用的原生 chrome（会同时失去
  返回箭头，退出依赖 shim 的「退出」）。

**5. 阅读页原生状态栏没有隐藏**
- 搜 messages 中 `WEREADINK`：应能看到 `loadResource load#…`；没有 → shim 未注入。
- shim 注入成功但状态栏没动 → pillowHelper 消息被拒；查看
  `com.lab126.pillow` 相关报错；此时功能安全降级（状态栏保持可见）。
- 回到书架/登录页应自动恢复状态栏（`showMe`）。

**6. 书架底部又出现大块白色区域**
- 这是 `#shelfToolBar.shelfToolBar_Expand` 的巨大 `padding-bottom`。
- shim 的修正只在注入成功后生效：确认 weread-log.txt 里有 loadResource 记录；
  没有注入 → 白块回归。

**7. 工具栏左侧没有「退出」**
- shim 每 800ms tick，书架重渲染后会把按钮插回去；若始终没有，同上查注入。
- 点击无反应：确认消息桥日志（`exit to home`）与 `kindle.appmgr.start` 是否报错。

**8. 触控完全无响应 / 只有滚动**
- config.xml 必须有 `<kindle:gestures>` 块和 `feature[gestures]=yes`，缺一不可。

**9. 每次启动都要重新扫码登录**
- 根因：`/var/local/mesquite/wereadink/cookieJar` 被删。检查安装脚本是否用了
  `rm -rf` 目标目录；必须改为 `cp -rf source/. target/`。
- `usePrivateCookies=true` 也会导致不持久，应保持 `false`。

**10. 应用卡死/需要强制结束**
- 在设备任意 root shell/scriptlet 里：
  `lipc-set-prop com.lab126.appmgrd stop com.weread.ink`
- 重新点书架图标即可再来一次。

**11. 改了文件但设备没变化**
- USB 写缓存：必须安全弹出后 Kindle 才能看到新文件。
- 运行的是 `/var/local` 的副本：每次点 scriptlet 都会从 `/mnt/us/extensions` 重新
  覆盖安装，所以改完 `extensions` 后要点一次书架图标。

## 手动检查片段（可放进临时 scriptlet，输出到 /mnt/us/check.log）

```sh
exec >/mnt/us/check.log 2>&1
ls -la /var/local/mesquite/wereadink
sqlite3 /var/local/appreg.db "select name,value from properties where handlerId='com.weread.ink';"
sqlite3 /var/local/appreg.db "select * from handlerIds where handlerId='com.weread.ink';"
grep -i 'weread\|mesquite' /var/log/messages | tail -n 200
```

## 安全提醒

- 开 WiFi 前确认 OTA 自动更新已封锁，否则固件升级会破坏越狱与 hotfix。
- 安装/升级脚本以 root 运行，改任何 `rm`/`cp` 逻辑前先在 PC 上 `sh -n` 检查，
  并优先用本仓库的脚本模板。
- 不要在任何位置记录/复制 `cookieJar`、登录二维码内容或账号信息。

## 卸载

1. USB：删除 `<Kindle>/documents/微信读书.sh` 和 `<Kindle>/extensions/wereadapp/`。
2. 设备（root shell/scriptlet）：
   ```sh
   rm -rf /var/local/mesquite/wereadink
   sqlite3 /var/local/appreg.db "delete from properties where handlerId='com.weread.ink';
                                 delete from handlerIds where handlerId='com.weread.ink';"
   ```
3. 重启 Kindle 使书架刷新。
