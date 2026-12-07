// WeRead Ink - a chromeless Mesquite shell around the official WeRead e-ink site.
// WeRead runs in a plain embedded frame; the Kindle-style interaction layer
// (js/wereadshim.js) is injected into that frame by kindle.device.loadResource.
// The frame talks back over postMessage for status bar and exit handling.

Kindle.use(function (b) {
    var appName = 'com.weread.ink';
    var startUrl = (settings && settings.url) || 'https://ink.weread.qq.com/';
    var appTitle = (settings && settings.title) || '微信读书';

    var barHidden = false;
    var readerMode = false;
    var started = false;
    var frame = null;
    var resourceLoader = null;
    var probeTimer = null;
    var probeLeft = 0;

    function logDiag(msg) {
        try {
            if (kindle.device && typeof kindle.device.log === 'function') {
                kindle.device.log('Kindle', 'WEREADINK ' + msg, 'info');
            }
        } catch (e) {}
    }

    // Run a snippet inside the default status bar pillow.
    function pillowRun(code) {
        try {
            pillowHelper.Run('default_status_bar', appName, code);
        } catch (e) {
            // The status bar is a nicety; never break the app over it.
        }
    }

    // The shelf and login pages keep the native bar (back arrow -> library).
    // The reader page gets the whole screen.
    function setBarHidden(hidden) {
        if (hidden === barHidden) {
            return;
        }
        barHidden = hidden;
        if (hidden) {
            pillowRun("nativeBridge.hideMe(); return 'hidden';");
        } else {
            pillowRun("nativeBridge.showMe(); return 'shown';");
        }
    }

    // ------------------------------------------------------------------
    // Frame + shim injection
    // ------------------------------------------------------------------

    // The native API differs between firmware generations.  The 5.x module
    // wraps kindle.device.loadResource as userAgent.loadFrameResource.
    function findResourceLoader() {
        try {
            if (kindle.device && typeof kindle.device.loadResource === 'function') {
                return function (frameId, resourceId) {
                    kindle.device.loadResource(frameId, resourceId);
                };
            }
        } catch (e) {}
        try {
            if (kindle.userAgent && typeof kindle.userAgent.loadFrameResource === 'function') {
                return function (frameId, resourceId) {
                    kindle.userAgent.loadFrameResource(frameId, resourceId);
                };
            }
        } catch (e) {}
        try {
            if (kindle.dev && typeof kindle.dev.loadResource === 'function') {
                return function (frameId, resourceId) {
                    kindle.dev.loadResource(frameId, resourceId);
                };
            }
        } catch (e) {}
        return null;
    }

    function injectShim(tag) {
        if (!resourceLoader) {
            resourceLoader = findResourceLoader();
        }
        if (!resourceLoader) {
            logDiag('loadResource API missing');
            return;
        }
        try {
            resourceLoader('wereadFrame', 'wereadshim');
            logDiag('loadResource ' + tag);
        } catch (e) {
            logDiag('loadResource ' + tag + ' failed: ' + e);
        }
    }

    // Every full page load in the frame is a fresh document, so probe for a
    // while after each navigation until the shim reports back over postMessage.
    function armInjection(tag) {
        if (probeTimer) {
            clearInterval(probeTimer);
            probeTimer = null;
        }
        probeLeft = 12;
        probeTimer = setInterval(function () {
            if (probeLeft <= 0) {
                clearInterval(probeTimer);
                probeTimer = null;
                logDiag('probe window closed');
                return;
            }
            probeLeft--;
            injectShim(tag + '#' + probeLeft);
        }, 700);
    }

    function createFrame() {
        frame = document.createElement('iframe');
        frame.id = 'wereadFrame';
        frame.setAttribute('frameborder', '0');
        frame.setAttribute('scrolling', 'no');
        frame.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;' +
            'border:0;margin:0;padding:0;background:#fff;';
        frame.onload = function () {
            // Setting src right after appendChild may fire one load for the
            // initial about:blank; only real navigations need injection.
            try {
                if (frame.contentWindow.location.href === 'about:blank') {
                    return;
                }
            } catch (e) {
                // Cross-origin location -> this is the real WeRead document.
            }
            logDiag('frame load');
            armInjection('load');
        };
        document.body.appendChild(frame);
        frame.src = startUrl;
        logDiag('frame created');
    }

    // ------------------------------------------------------------------
    // Frame -> shell bridge
    // ------------------------------------------------------------------

    function handleFrameMessage(e) {
        if (!frame || e.source !== frame.contentWindow) {
            return;
        }
        var data = e.data;
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (er) { return; }
        }
        if (!data || data.wrk !== '1') {
            return;
        }
        if (data.mode === 'reader') {
            readerMode = true;
            setBarHidden(true);
        } else if (data.mode === 'shelf' || data.mode === 'login') {
            readerMode = false;
            setBarHidden(false);
        }
        if (data.exit === 'home') {
            logDiag('exit to home');
            readerMode = false;
            setBarHidden(false);
            try {
                kindle.appmgr.start('com.lab126.booklet.home');
            } catch (e2) {
                logDiag('exit failed: ' + e2);
            }
        }
    }

    // ------------------------------------------------------------------
    // Native chrome menu (extra exit entry next to the Kindle bar)
    // ------------------------------------------------------------------

    function exitMenu() {
        return {
            clientParams: {
                profile: {
                    name: 'default',
                    items: [
                        {
                            id: 'WEREAD_EXIT',
                            state: 'enabled',
                            handling: 'notifyApp',
                            label: '退出微信读书',
                            position: 0
                        }
                    ],
                    selectionMode: 'none',
                    closeOnUse: true
                }
            }
        };
    }

    function configureChrome() {
        try {
            if (kindle.chrome && kindle.chrome.isDecanterChromeEnabled) {
                kindle.messaging.sendMessage('com.lab126.chromebar', 'configureChrome', {
                    appId: appName,
                    topNavBar: {
                        template: 'title',
                        title: appTitle,
                        buttons: [
                            { id: 'KPP_MORE', state: 'enabled', handling: 'system' },
                            { id: 'KPP_CLOSE', state: 'enabled', handling: 'system' }
                        ]
                    },
                    systemMenu: exitMenu()
                });
            } else {
                kindle.messaging.sendMessage('com.lab126.pillow', 'configureChrome', {
                    appId: appName,
                    searchBar: {
                        clientParams: {
                            profile: {
                                name: 'default',
                                buttons: [
                                    { id: 'menu', state: 'enabled', handling: 'system' }
                                ]
                            }
                        }
                    },
                    systemMenu: exitMenu()
                });
            }

            kindle.messaging.receiveMessage('systemMenuItemSelected', function (type, id) {
                if (id === 'WEREAD_EXIT') {
                    kindle.appmgr.start('com.lab126.booklet.home');
                }
            });
        } catch (e) {
            // The default Kindle bar (with its back arrow) is still usable.
        }
    }

    // ------------------------------------------------------------------
    // App lifecycle
    // ------------------------------------------------------------------

    function openApp() {
        if (started) {
            if (readerMode) {
                setBarHidden(true);
            }
            return;
        }
        started = true;

        window.addEventListener('message', handleFrameMessage, false);
        configureChrome();
        createFrame();
        try {
            kindle.chrome.setTitleBar('', appTitle);
        } catch (e) {}
    }

    function closeApp() {
        // If the app is paused/unloaded while reading, give the native bar
        // back so the user is never stranded without a back arrow.
        setBarHidden(false);
        if (probeTimer) {
            clearInterval(probeTimer);
            probeTimer = null;
        }
    }

    b.applicationManager.addEventListener('go', openApp);
    b.applicationManager.addEventListener('unload', closeApp);
    b.applicationManager.addEventListener('pause', closeApp);
});
