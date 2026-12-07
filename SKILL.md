---
name: install-weread-to-kindle
description: Install 微信读书 (WeRead) as a full-screen app on a jailbroken Kindle via a Mesquite WAF shell, an iframe wrapper and a scriptlet launcher. Use when the user asks to install 微信读书 / WeRead on a jailbroken Kindle, copy a custom Mesquite app over USB, register an app in appreg.db, build a scriptlet (.sh) with a custom cover icon, keep WeRead login across launches, hide the Kindle status bar while reading, or debug the WeRead ink wrapper (loadResource shim injection, shelfToolBar, cookieJar).
---

# Install WeRead to Kindle

Turn a jailbroken Kindle into a WeRead reader: a Mesquite (WAF) app that renders
`https://ink.weread.qq.com/` full-screen without browser chrome, launched from the
home screen like a normal book, with persistent login and an immersive reading view.

Tested on Kindle Paperwhite 5 (5.16.2.1.1) with Universal Hotfix (sh_integration).
Other 5.x Mesquite devices should behave the same; verify shared JS paths on device.

## Prerequisites (check before touching the Kindle)

- Jailbroken Kindle with a hotfix that runs `*.sh` scriptlets from `documents/`
  (appears on the home screen as a "book"; Universal Hotfix 2.5+ does this).
- USB access from the PC. On a Windows PC the Kindle shows up as a drive with
  `documents/` and `extensions/` folders at its root.
- WiFi on the Kindle only with OTA/auto-update blocked — installing WiFi apps
  must never let Amazon push an update that breaks the jailbreak.
- Never read, copy or print the device `cookieJar` (WeRead session credentials).
  Diagnostics may only `ls -l` it (size/mtime).

## What gets installed

| Path on Kindle | Content |
| --- | --- |
| `<kindle>/extensions/wereadapp/` | WAF shell app: `index.html`, `app.js`, `config.xml`, `settings.js`, `pillowHelper.js`, `js/wereadshim.js` |
| `<kindle>/documents/微信读书.sh` | Scriptlet launcher with the calligraphy cover embedded as `# Icon:` |
| `/var/local/mesquite/wereadink/` | Runtime copy the scriptlet creates on launch (cookieJar lives here and must survive re-installs) |

How it works: the scriptlet (root) copies the extension into `/var/local/mesquite/wereadink`,
registers `com.weread.ink` in `/var/local/appreg.db` and starts it; the shell page loads
WeRead in an `<iframe id="wereadFrame">` and injects `js/wereadshim.js` into the cross-origin
frame with `kindle.device.loadResource('wereadFrame', 'wereadshim')`. See
`references/architecture.md` for the full design.

## Install procedure

1. Find the Kindle mount point:
   - Windows: the drive letter whose root contains both `documents` and `extensions`
     (e.g. `D:` — do not assume; enumerate drives).
   - macOS: `/Volumes/Kindle`; Linux: `/media/$USER/Kindle` or similar.
2. Copy the shell app (create the folder if missing):
   ```sh
   cp -R assets/wereadapp/. <mount>/extensions/wereadapp/
   ```
   On Windows PowerShell use the bundled `scripts/deploy_windows.ps1 -KindleDrive D:`,
   which performs these copies and verifies the result.
3. Copy the scriptlet to the documents root (keep the Chinese file name):
   ```sh
   cp "assets/scriptlet/微信读书.sh" <mount>/documents/微信读书.sh
   ```
4. Verify both sides: file counts and `md5sum` of `中文读书.sh` and `js/wereadshim.js`
   must match the source copies.
5. Tell the user to eject safely, then tap the "微信读书" item on the Kindle home
   screen. The scriptlet reinstalls the app into `/var/local` and opens it.
6. First launch only: the login page appears; the user scans the QR code with the
   WeChat/WeRead app on their phone. Never ask for account credentials in chat.

## Verify on device

- The home-screen cover shows the vertical calligraphy 微信读书 wordmark.
- Shelf and reader keep WeRead's own web UI; the shelf bottom toolbar has a plain
  "退出" label on its left that returns to the Kindle home screen.
- Reader mode hides the native Kindle status bar; returning to the shelf restores it.
- Kill and reopen the app: no second QR login (persistent cookieJar).

## Changing the cover icon

Regenerate the embedded icon from any 3:4 PNG (default is the bundled
`assets/scriptlet/cover.png`):

```sh
python scripts/build_scriptlet.py --cover assets/scriptlet/cover.png \
    --output "assets/scriptlet/微信读书.sh"
```

The script only rewrites the `# Icon: data:image/png;base64,...` header line and
keeps the install logic intact. After copying a new scriptlet to the Kindle the
home screen may show the old cover until the indexer rescans (re-plug USB or
restart).

## Uninstall

1. Delete `<mount>/documents/微信读书.sh` and `<mount>/extensions/wereadapp/` over USB.
2. With any root shell/scriptlet on the device: `rm -rf /var/local/mesquite/wereadink`
   and remove the `com.weread.ink` rows from `/var/local/appreg.db`
   (`handlerIds`, `properties`).

## Safety rules

- Editing `微信读书.sh` must keep `#!/bin/sh` and the `# DontUseFBInk` marker line.
- Never `rm -rf` the runtime dir in an upgrade script: the Mesquite cookieJar lives
  inside `/var/local/mesquite/wereadink/` and deleting it forces a new QR login.
- The shim is intentionally minimal (exit label + shelf toolbar slab fix + status
  bar hiding). Do not restyle WeRead's own toolbars beyond what the user asked for;
  earlier attempts to replace the reader UI were rejected.

## Resources

- `assets/wereadapp/` — the WAF shell app to copy to `extensions/`.
- `assets/scriptlet/微信读书.sh` — ready-to-copy launcher with embedded cover.
- `assets/scriptlet/cover.png` — 600×800 calligraphy cover.
- `scripts/deploy_windows.ps1`, `scripts/deploy.sh` — PC-side copy helpers.
- `scripts/build_scriptlet.py` — rebuild the scriptlet icon from a PNG.
- `references/architecture.md` — WAF/appreg/loadResource/cookieJar/status-bar details.
- `references/troubleshooting.md` — log locations, symptom → cause table, debug capture.
