// WeRead Ink shim - deliberately light touch.
//
// WeRead keeps its own web UI on both the shelf and the reader.  This shim
// only:
//   1. adds a plain "退出" item on the left side of the shelf's bottom
//      toolbar (WeRead's native toolbar metrics are left untouched; the only
//      CSS fix is neutralising the shelfToolBar_Expand white slab),
//   2. tells the WAF shell when the reader is active so the native status
//      bar can hide for immersive reading.
//
// Injected through kindle.device.loadResource('wereadFrame', 'wereadshim').

(function () {
    'use strict';

    if (window.__WRK_SHIM__) {
        return;
    }
    window.__WRK_SHIM__ = true;

    var MODE = '';

    function byId(id) {
        return document.getElementById(id);
    }

    function detectMode() {
        if (byId('readerPage')) {
            return 'reader';
        }
        if (byId('shelfPage')) {
            return 'shelf';
        }
        var href = '';
        try {
            href = String(location.href);
        } catch (e) {}
        if (href.indexOf('login') !== -1) {
            return 'login';
        }
        return '';
    }

    function post(msg) {
        try {
            msg.wrk = '1';
            window.parent.postMessage(JSON.stringify(msg), '*');
        } catch (e) {}
    }

    // ------------------------------------------------------------------
    // Style: keep WeRead's native toolbar, only kill the expanded padding
    // that turns it into a big white slab.
    // ------------------------------------------------------------------

    function buildCss() {
        return [
            '#shelfToolBar.shelfToolBar_Expand{height:auto !important;',
            'min-height:0 !important;padding-bottom:0 !important;}',
            '#wrk-exit{float:left !important;display:block !important;}'
        ].join('');
    }

    var styleNode = null;

    function applyStyle() {
        if (!styleNode) {
            styleNode = document.createElement('style');
            styleNode.id = 'wrk-style';
            (document.head || document.documentElement).appendChild(styleNode);
        }
        var css = buildCss();
        if (styleNode.textContent !== css) {
            styleNode.textContent = css;
        }
    }

    // ------------------------------------------------------------------
    // Shelf side: "退出" item on the left of the native toolbar
    // ------------------------------------------------------------------

    function exitHandler(e) {
        if (e.preventDefault) {
            e.preventDefault();
        }
        if (e.stopPropagation) {
            e.stopPropagation();
        }
        post({ exit: 'home' });
    }

    function ensureExit() {
        var bar = byId('shelfToolBar');
        if (!bar) {
            return;
        }
        var exit = byId('wrk-exit');
        if (!exit) {
            // Mirror WeRead's own toolbar item markup so the label picks up
            // the exact native font, colour and padding.
            exit = document.createElement('span');
            exit.id = 'wrk-exit';
            exit.className = 'toolBar_item';
            var label = document.createElement('div');
            label.className = 'toolBar_txt';
            label.appendChild(document.createTextNode('退出'));
            exit.appendChild(label);
            if (exit.addEventListener) {
                exit.addEventListener('click', exitHandler, true);
            }
        }
        if (bar.firstChild !== exit) {
            bar.insertBefore(exit, bar.firstChild);
        }
    }

    // ------------------------------------------------------------------
    // Maintenance tick
    // ------------------------------------------------------------------

    function tick() {
        var mode = detectMode();
        if (mode === 'shelf' || mode === 'reader') {
            applyStyle();
        }
        if (mode === 'shelf') {
            ensureExit();
        }
        if (mode && mode !== MODE) {
            MODE = mode;
            post({ mode: mode });
        }
    }

    setInterval(tick, 800);

    if (document.body) {
        tick();
    } else {
        document.addEventListener('DOMContentLoaded', tick, false);
    }
})();
