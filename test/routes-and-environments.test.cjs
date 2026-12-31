// The URL each method fires, and how it settles, per OS, browser and version, against the
// built UMD inside a vm with mocked globals. Run: npm test (build first).
const fs = require('fs');
const v8 = require('v8');
const vm = require('vm');

const IOS = (version, rest) => 'Mozilla/5.0 (iPhone; CPU iPhone OS ' + version.replace(/\./g, '_') + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' + rest;
const CHROME = (version) => 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + version + '.0.0.0 Mobile Safari/537.36';
const MACOS = (version) => 'Mozilla/5.0 (Macintosh; Intel Mac OS X ' + version.replace(/\./g, '_') + ') AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Safari/605.1.15';
const WINDOWS = (version) => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + version + '.0.0.0 Safari/537.36 Edg/' + version + '.0.0.0';

const UA = {
    android: CHROME(128),
    androidWebview: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36',
    ios: IOS('17.5', 'Version/17.5 Mobile/15E148 Safari/604.1'),
    line: IOS('17.5', 'Mobile/15E148 Safari Line/14.8.0'),
    threads: IOS('17.5', 'Mobile/15E148 Barcelona 340.0.0.32.109'),
    ipadWebview: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
};

const BUNDLE = fs.readFileSync(process.argv[2] || 'dist/launch-kit.umd.js', 'utf8');

// Text widths as measured on 2026-12-29 and 2026-12-30, per weight, font and first character. What is not there is as wide as in the fallback.
const MACOS_DRAWS = (khmer, kefa, tamil, euphemia, kokonor, symbols, anusvara) => ({
    '"Khmer Sangam MN" 17be': khmer, 'Kefa 1200': kefa, '"Tamil Sangam MN" 11005': tamil, '"Euphemia UCAS" 15e8': euphemia, 'Kokonor f8d': kokonor, '"Apple Symbols" 10400': symbols, '"Tamil Sangam MN" b82': anusvara,
});
const SITKA_81 = {'"Sitka Text" 6d': 1119.18, '600 "Sitka Text" 6d': 1162.7, '700 "Sitka Text" 6d': 1162.7};
const SITKA_10 = {...SITKA_81, '"Segoe UI Historic" 6d': 1046.3};
const SITKA_11 = {'"Sitka Text" 6d': 1119.2, '600 "Sitka Text" 6d': 1145.51, '700 "Sitka Text" 6d': 1162.76, '"Segoe UI Historic" 6d': 1046.3};
const SEGOE_VARIABLE = {'"Segoe UI Variable Text" 6d': 1033.8};
const DRAWS = {
    'macOS 10.15': MACOS_DRAWS(64.86, 49.99, 42.7, 59.17, 54, 40.99, 40.47), 'macOS 11': MACOS_DRAWS(64.86, 49.99, 42.7, 59.17, 54, 40.99, 45.14), 'macOS 12': MACOS_DRAWS(64.86, 49.99, 42.7, 59.17, 0, 44.79, 45.14),
    'macOS 13': MACOS_DRAWS(64.86, 49.99, 42.7, 59.17, 34.31, 44.79, 45.14), 'macOS 15, Firefox': MACOS_DRAWS(64.85, 50, 46.23, 57.73, 34.32, 44.78, 45.15), 'macOS 26': MACOS_DRAWS(64.86, 45.14, 46.23, 57.73, 34.31, 44.79, 45.14),
    'macOS, fonts hidden': {}, 'Windows without Sitka': {},
    'Windows 8.1': SITKA_81, 'Windows 10': SITKA_10, 'Windows 11': {...SITKA_11, ...SEGOE_VARIABLE}, 'Windows 11, private': SITKA_11, 'Windows 11, Firefox 61': {...SITKA_10, ...SEGOE_VARIABLE},
};

// Timers run ten times as fast. Every navigation, frame source and clicked link is recorded in `fired`; `inputs` holds the file inputs made.
// An iframe with `srcdoc` loads at once, unless `options.asking`: Safari on macOS holds it while it asks whether to open an app. `options.trustedTypes` refuses `srcdoc`.
// `options.copies` is what the copy command says: `true` while a gesture of the user is handled, `false` without one, `'unknown'` where the browser does not know the command. Left out, the document has no commands.
// `options.noPicker` blocks the picker. Firefox tells the document so with `options.tellsBlocked` before the click returns, to 24 always after it.
// From 67 an app link in a frame shows an error page where a picker would open too: without a gesture once in 10 s, always with `options.popups`, a site that may open pop-ups. To 84 a gesture holds it back too.
// With `options.linked` the page has used that up itself, with `options.sandboxed` the page can never look into a frame: both times the frames tell nothing. `takeOut()` is a page that replaces its body.
// `options.showsPicker` gives the inputs `showPicker()`.
// `options.draws` names the system in `DRAWS` whose fonts a canvas measures with; 'the same' gives every text one width, 'throws' refuses every font, 'none' has a canvas without a context. Left out, there is no canvas.
// `options.weakInputs` lets the file inputs be collected as garbage unless the kit holds them.
// `options.copiesAround` is what it says in the page around the frame of `options.frame`, else the same.
// `options.frame` runs the kit in a frame of the same origin: `emit()` is then heard by the page around it, `emitInner()` by the window of the frame, `emitWithin()` by its document.
function load(ua, options = {}) {
    const fired = [];
    const blanks = [];
    const canvases = [];
    const links = [];
    const inputs = [];
    const removed = [];
    const probes = [];
    const listeners = {};
    const attributes = {};
    const store = {};
    const captured = [];
    const inner = {};
    const within = {};
    // `window.event` came with Firefox 66.
    const tellsEvent = !/Firefox\/(?:\d|[1-5]\d|6[0-5])\./.test(ua);
    // Whether the user's gesture has opened a picker: with `options.onePicker` it opens no other.
    let spent = false;
    const firefox = Number((/Firefox\/(\d+)/.exec(ua) || [])[1] || 0);
    let linked = -1e9;
    let out = false;
    const on = (type, fn, capture) => { (listeners[type] = listeners[type] || []).push(fn); if (capture === true || (capture && capture.capture)) captured.push(fn); };
    const off = (type, fn) => { listeners[type] = (listeners[type] || []).filter((one) => one !== fn); };

    // A click made by a script. `window.event` tells it while it is handled.
    function scriptClick(target) {
        const event = {type: 'click', target, isTrusted: false, defaultPrevented: false, preventDefault() { event.defaultPrevented = true; }};
        const before = ctx.event;
        if (tellsEvent) ctx.event = event;
        (listeners.click || []).slice().forEach((fn) => fn(event));
        ctx.event = before;
        return event;
    }

    function createElement(tag) {
        if (tag === 'iframe' && options.trustedTypes) return Object.defineProperty({tag, tagName: 'IFRAME', nodeType: 1, style: {}, setAttribute() {}}, 'srcdoc', {set() { throw new TypeError('This document requires TrustedHTML'); }});
        if (tag === 'iframe' && typeof options.copies !== 'undefined') {
            // A blank frame: no caret and no listener of the page, the same gesture.
            const heard = [];
            const frame = {tag, tagName: 'IFRAME', nodeType: 1, style: {}, blank: true, contentDocument: options.sandboxed ? null : {}, setAttribute() {}};
            let source = '';
            Object.defineProperty(frame, 'src', {get: () => source, set(value) {
                source = value;
                links.push(value);
                if (firefox < 67 || options.linked || !options.popups && (firefox < 85 && !options.noPicker || now - linked < 10000)) return;
                if (!options.popups) linked = now;
                setTimeout(() => { frame.contentDocument = null; }, 3);
            }});
            // The frame of a sandboxed page has an origin of its own.
            if (options.sandboxed) frame.contentWindow = {get document() { throw new Error('SecurityError'); }};
            else frame.contentWindow = options.frameless ? null : {
                addEventListener: (type, fn) => { heard.push(fn); }, removeEventListener: (type, fn) => { heard.splice(heard.indexOf(fn), 1); },
                document: {queryCommandSupported: () => options.copies !== 'unknown', queryCommandEnabled: () => { if (options.copies === true) heard.slice().forEach((fn) => fn({type: 'beforecopy', preventDefault() {}, stopImmediatePropagation() {}})); return false; }},
            };
            return frame;
        }
        if (tag === 'canvas') canvases.push(tag);
        if (tag === 'canvas' && options.draws === 'none') return {getContext() {}};
        if (tag === 'canvas' && options.draws === 'throws') return {getContext: () => ({set font(value) { throw new Error('NS_ERROR_FAILURE'); }, measureText: () => ({width: 50})})};
        if (tag === 'canvas' && options.draws) return {getContext: () => ({font: '', measureText(text) {
            if (options.draws === 'the same') return {width: 50};
            const [, weight, first] = /^(\d00 )?\d+px ("[^"]+"|\w+)/.exec(this.font);
            return {width: DRAWS[options.draws][(weight || '') + first + ' ' + text.codePointAt(0).toString(16)] || 879.69};
        }})};
        const element = {tag, tagName: tag.toUpperCase(), nodeType: 1, style: {}, value: '', files: null, setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, select() {}, appendChild() {}};
        const press = () => {
            if (tag === 'a') {
                // The kit's link sits in the body: its click goes up to the document, where the page may listen, or cancel it.
                const at = fired.push(element.href) - 1;
                if (scriptClick(element).defaultPrevented) fired.splice(at, 1);
            }
            if (tag === 'input' && typeof element.onclick === 'function') element.onclick();
            if (tag === 'input') {
                element.open = options.noPicker !== true && !(options.onePicker && spent);
                spent = true;
                setTimeout(() => { spent = false; }, 0);
                // Firefox to 65 tells the document of a picker that it blocks.
                if (firefox > 0 && firefox < 25 && options.noPicker) setTimeout(() => (listeners.DOMPopupBlocked || []).slice().forEach((fn) => fn({type: 'DOMPopupBlocked', target: document, isTrusted: true, popupWindowURI: null})), 1);
                if (options.tellsBlocked) (listeners.DOMPopupBlocked || []).concat(within.DOMPopupBlocked || []).slice().forEach((fn) => fn({type: 'DOMPopupBlocked', target: document, isTrusted: true}));
            }
        };
        element.click = press;
        element.dispatchEvent = press;
        if (tag === 'input') {
            // As in Firefox 91-116, where only listeners hear the event: `oncancel` is never called here.
            const heard = {};
            element.oncancel = null;
            element.addEventListener = (type, fn) => { (heard[type] = heard[type] || []).push(fn); };
            element.removeEventListener = (type, fn) => { heard[type] = (heard[type] || []).filter((one) => one !== fn); };
            element.emit = (type) => (heard[type] || []).slice().forEach((fn) => fn({type, target: element}));
            element.open = false;
            if (options.showsPicker) element.showPicker = () => { element.shown = true; };
            element.matches = (selector) => { if (selector !== ':open' || options.noOpen) throw new Error('SyntaxError'); return element.open; };
            inputs.push(options.weakInputs ? new WeakRef(element) : element);
        }
        return element;
    }

    const commands = (says, heard) => typeof says() === 'undefined' ? {} : {
        queryCommandSupported: () => says() !== 'unknown',
        // The browser asks the page with `beforecopy` only where the command is allowed; in a password field it is allowed nowhere.
        queryCommandEnabled: () => {
            if (says() !== true || document.activeElement.type === 'password') return false;
            let kept = false;
            let stopped = false;
            const event = {type: 'beforecopy', isTrusted: true, preventDefault() { kept = true; }, stopImmediatePropagation() { stopped = true; }};
            (heard.beforecopy || []).slice().forEach((fn) => { if (!stopped) fn(event); });
            return kept;
        },
    };

    const document = {
        ...commands(() => 'copiesAround' in options ? options.copiesAround : options.copies, listeners), title: 't', hidden: false, visibilityState: 'visible', referrer: '',
        addEventListener: on, removeEventListener: off, createElement,
        createEvent: () => ({initMouseEvent() {}, initEvent() {}}), querySelector: (selector) => options.manifest && /manifest/.test(selector) ? {} : null, hasFocus: () => options.focused !== false,
        documentElement: {addEventListener: on, removeEventListener: off, contains: (node) => node.parentNode === document.body && !out},
        body: {
            appendChild(node) {
                if (node.tag !== 'iframe') return;
                node.parentNode = document.body;
                if (node.blank) { blanks.push('in'); return; }
                if (typeof node.srcdoc === 'undefined' && !/^data:/.test(node.src)) { fired.push('iframe ' + node.src); return; }
                fired.push('probe');
                probes.push(node);
                if (!options.asking) setTimeout(() => { if (typeof node.onload === 'function') node.onload(); }, 1);
            },
            removeChild(node) { if (node.blank) blanks.push('out'); else if (node.tag === 'iframe') removed.push(typeof node.srcdoc === 'undefined' ? node.src : 'probe'); }, focus() {},
            hasAttribute: (name) => name in attributes, setAttribute(name, value) { attributes[name] = value; }, removeAttribute(name) { delete attributes[name]; },
        },
    };
    if (options.hasNoFocus) delete document.hasFocus;
    const body = document.body;
    document.activeElement = {tagName: 'BODY'};
    let now = 1000000;
    class Clock extends Date { constructor(...args) { if (args.length) super(...args); else super(now); } static now() { return now; } }
    const page = {href: options.href || 'https://example.com/page'};
    const ctx = {
        console, setTimeout: (fn, ms) => setTimeout(fn, ms / 10), clearTimeout, setInterval: (fn, ms) => setInterval(fn, ms / 10).unref(), clearInterval, Promise, Date: Clock, Math, JSON, Error, TypeError, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, decodeURIComponent, DOMException,
        navigator: Object.assign({userAgent: ua, platform: '', maxTouchPoints: 0}, options.navigator),
        document, addEventListener: on, removeEventListener: off, focus() {}, innerWidth: 1000, innerHeight: 800,
        location: {get href() { return page.href; }, set href(value) { fired.push(String(value)); }},
        sessionStorage: {getItem: (key) => key in store ? store[key] : null, setItem(key, value) { store[key] = String(value); }, removeItem(key) { delete store[key]; }},
    };
    ctx.window = ctx; ctx.top = ctx; ctx.self = ctx; ctx.globalThis = ctx;
    const top = options.frame ? {document, location: ctx.location, addEventListener: on, removeEventListener: off, focus() {}, innerWidth: 1000, innerHeight: 800} : ctx;
    if (options.frame) {
        ctx.top = top;
        ctx.document = {
            ...document, ...commands(() => options.copies, inner), activeElement: {tagName: 'BODY'},
            addEventListener: (type, fn) => { (within[type] = within[type] || []).push(fn); }, removeEventListener: (type, fn) => { within[type] = (within[type] || []).filter((one) => one !== fn); },
        };
        ctx.addEventListener = (type, fn) => { (inner[type] = inner[type] || []).push(fn); };
        ctx.removeEventListener = (type, fn) => { inner[type] = (inner[type] || []).filter((one) => one !== fn); };
        document.activeElement = {tagName: 'IFRAME'};
    }
    Object.assign(ctx, options.globals);
    vm.createContext(ctx);
    vm.runInContext(BUNDLE, ctx);
    // Inside the context `window` is this object, not `ctx`.
    const own = vm.runInContext('this', ctx);
    let stamp = 100;

    return {
        kit: ctx.LaunchKit.default, fired, document, inputs, blanks, links, removed, attributes, page,
        emit: (type, detail) => {
            const event = {type, target: top, isTrusted: true, timeStamp: ++stamp, ...detail};
            if (tellsEvent) ctx.event = event;
            (listeners[type] || []).slice().forEach((fn) => fn(event));
            ctx.event = undefined;
        },
        // An event of the user inside the frame. The page's own `handler` runs after the listeners that the kit has on the document in the capture phase.
        emitWithin: (type, handler) => {
            const event = {type, target: own, isTrusted: true, timeStamp: ++stamp};
            if (tellsEvent) ctx.event = event;
            (within[type] || []).slice().forEach((fn) => fn(event));
            if (handler) handler();
            ctx.event = undefined;
        },
        emitInner: (type) => (inner[type] || []).slice().forEach((fn) => fn({type, target: own})),
        // The page keeps the event to itself: only listeners of the capture phase hear it.
        emitStopped: (type) => (listeners[type] || []).slice().forEach((fn) => { if (captured.indexOf(fn) >= 0) fn({type, target: top}); }),
        // The question is answered: what waited for it loads.
        load: () => probes.forEach((probe) => { if (typeof probe.onload === 'function') probe.onload(); }),
        focusOn(element) { document.activeElement = element; },
        // Whether the script runs in <head>, before there is a body.
        head(early) { document.body = early ? null : body; },
        activate(tagName) { document.activeElement = {tagName}; },
        // How often a canvas was made, which is only done to measure fonts.
        canvases,
        hide(hidden) { document.hidden = hidden; document.visibilityState = hidden ? 'hidden' : 'visible'; (listeners.visibilitychange || []).slice().forEach((fn) => fn({type: 'visibilitychange'})); },
        wait: (ms) => { now += ms; },
        takeOut() { out = true; },
        // A click that a script of the page makes.
        click: () => { scriptClick(null); },
        // A listener of the page itself.
        listen: on,
        // What listens on the page, by type.
        heardWithin: () => Object.keys(within).filter((type) => within[type].length > 0).map((type) => type + ' ' + within[type].length).sort(),
        heard: () => Object.keys(listeners).filter((type) => listeners[type].length > 0).map((type) => type + ' ' + listeners[type].length).sort(),
    };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// `{by, code, attempts}` of an app() or map() call.
async function run(call) {
    const attempts = [];
    const result = {attempts};
    try { result.by = await call((attempt) => attempts.push(attempt)); } catch (error) { result.code = error.code || String(error); }
    result.route = attempts.map((attempt) => attempt.by).join('>');
    return result;
}

async function settle(promise, ms) {
    return Promise.race([promise.then((value) => 'resolved ' + JSON.stringify(value), (error) => 'rejected ' + (error && (typeof error.code === 'string' ? error.code : error.name))), sleep(ms).then(() => 'pending')]);
}

// Until the last line has run: a promise that never settles would end the process early, with nothing told.
process.exitCode = 1;

// A call that a test leaves behind may be refused later: a picker that never opened is only told by the time.
process.on('unhandledRejection', (error) => { if (!error || error.name !== 'SecurityError') throw error; });

let checks = 0;
let failures = 0;

function report(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    checks++;
    console.log(ok ? 'PASS' : 'FAIL', name);
    if (!ok) { console.log('  actual  ', JSON.stringify(actual), '\n  expected', JSON.stringify(expected)); failures++; }
}

const INACTIVE = {userActivation: {isActive: false, hasBeenActive: false}};
const ACTIVE = {userActivation: {isActive: true, hasBeenActive: true}};

(async () => {
    // An address that would run script in the page is never opened; the next candidate runs.
    for (const url of ['javascript:alert(1)', ' \u0001JaVa\tScr\nipt:alert(1)', 'vbscript:x', 'data:text/html,x']) {
        const {kit, fired} = load(UA.windows);
        const {by, route} = await run((onAttempt) => kit.app({windows: {scheme: url, fallback: 'https://example.com/get', timeout: 20}, onAttempt}));
        report('script address refused: ' + JSON.stringify(url), [by, route, fired], ['fallback', 'scheme>fallback', ['https://example.com/get']]);
    }
    {
        const {kit, fired} = load(UA.ios);
        const {code} = await run((onAttempt) => kit.app({ios: {universal: 'javascript:1', scheme: 'data:,1', fallback: 'javascript:2', timeout: 20}, onAttempt}));
        report('script address refused on every route', [code, fired], ['all-failed', []]);
    }
    for (const android of [{scheme: 'javascript:alert(1)'}, {intent: 'intent:alert(1)#Intent;scheme=javascript;end'}, {intent: 'intent:alert(1)#Intent;scheme=java%73cript;end'}, {intent: 'intent:javascript:alert(1)#Intent;end'}, {intent: 'intent:,x#Intent;scheme=data;end'}]) {
        const {kit, fired} = load(UA.android);
        const {code} = await run((onAttempt) => kit.app({android: {...android, timeout: 20}, onAttempt}));
        report('script address refused in an intent: ' + JSON.stringify(android), [code, fired], ['all-failed', []]);
    }
    {
        const {kit, fired} = load(UA.android);
        const own = 'intent:data:1#Intent;scheme=myapp;end';
        await run((onAttempt) => kit.app({android: {intent: own, timeout: 20}, onAttempt}));
        report('an app path that looks like one is opened', fired[0], own);
    }

    // The built intent names the package only where Google Play, or a fallback URL, is the wish.
    {
        const app = {scheme: 'myapp://open', packageName: 'com.example.app', timeout: 20};
        const PLAY = 'https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.example.app';
        const head = 'intent://open#Intent;scheme=myapp;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;';
        const cases = [
            ['no store, no fallback', {}, 'end'],
            ['native store', {allowAppStore: true}, 'package=com.example.app;S.browser_fallback_url=' + PLAY + ';end'],
            ['store page, storeParams', {allowWebStore: true, storeParams: {referrer: 'a=b'}}, 'package=com.example.app;S.browser_fallback_url=' + PLAY + '%26referrer%3Da%253Db;end'],
            ['fallback URL', {fallback: 'https://example.com/?a=1&b=2'}, 'package=com.example.app;S.browser_fallback_url=https%3A%2F%2Fexample.com%2F%3Fa%3D1%26b%3D2;end'],
            ['fallback URL and store', {fallback: 'https://example.com/', allowAppStore: true}, 'package=com.example.app;S.browser_fallback_url=https%3A%2F%2Fexample.com%2F;end'],
            ['function fallback and store', {fallback() {}, allowAppStore: true}, 'end'],
            ['fallback to another app', {fallback: 'otherapp://open'}, 'end'],
            ['relative fallback', {fallback: '/get'}, 'end'],
        ];
        for (const [name, extra, tail] of cases) {
            const {kit} = load(UA.android);
            const {attempts} = await run((onAttempt) => kit.app({android: {...app, ...extra}, onAttempt}));
            report('intent, ' + name, attempts[0].url, head + tail);
        }
        const {kit} = load(UA.android);
        const own = 'intent://x#Intent;scheme=myapp;package=com.example.app;end';
        const {attempts} = await run((onAttempt) => kit.app({android: {intent: own, timeout: 20}, onAttempt}));
        report('a given intent is left alone', attempts[0].url, own);
    }

    // Firefox for Android opens the fallback of an intent although the app is installed (79+), and its question leaves the page running:
    // so no web fallback inside the intent, and after an intent neither its own scheme nor, up to 110 where the package is named without a fallback, `market://`.
    {
        const PLAY = 'https://play.google.com/store/apps/details?id=com.example.app';
        const PLAY_KEY = 'S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.example.app';
        const WEB = 'https://example.com/get';
        const WEB_KEY = 'S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fget;';
        const intent = (tail) => 'intent://open#Intent;scheme=myapp;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;' + tail + 'end';
        const NAMED = intent('package=com.example.app;');
        const BARE = intent('');
        const SCHEME = 'myapp://open';
        const MARKET = 'market://details?id=com.example.app';
        const app = {scheme: SCHEME, packageName: 'com.example.app'};
        const stores = {allowAppStore: true, allowWebStore: true};
        const given = (tail) => 'intent://open#Intent;scheme=myapp;' + tail + 'end';
        const NO_DATA = 'intent:#Intent;action=com.example.OPEN;end';
        const HTTPS = 'intent://example.com/w#Intent;scheme=https;package=com.example.app;' + WEB_KEY + 'end';
        const BROKEN = given('package=com.example.app;S.browser_fallback_url=https%3A%2F%2Fexample.com%2F%B0%A1;');
        const calls = {
            web: {...app, fallback: WEB},
            'web and stores': {...app, ...stores, fallback: WEB},
            stores: {...app, ...stores},
            'Play app': {...app, allowAppStore: true},
            'stores, storeParams': {...app, ...stores, storeParams: {referrer: 'a'}},
            none: app,
            'function': {...app, fallback() {}},
            'scheme without //': {scheme: 'myapp:'},
            'https scheme, web': {scheme: 'https://example.com/w', packageName: 'com.example.app', fallback: WEB},
            'own, web': {intent: given('package=com.example.app;S.a=1;' + WEB_KEY)},
            'own, Play page': {intent: given('package=com.example.app;' + PLAY_KEY + ';')},
            'own, stores': {intent: given('S.a=1;'), packageName: 'com.example.app', ...stores},
            'own with package, stores': {intent: given('package=com.example.app;'), ...stores},
            'own, another scheme': {intent: given(''), scheme: 'older://open'},
            'own, another action': {intent: given('action=com.example.OPEN;')},
            'own without data': {intent: NO_DATA, scheme: SCHEME},
            'own without data, with a package': {intent: 'intent:#Intent;action=com.example.OPEN;package=com.example.app;end'},
            'own, data without //': {intent: 'intent:profile/42#Intent;package=com.example.app;end'},
            'own, upper-case scheme': {intent: 'intent://open#Intent;scheme=MyApp;end'},
            'own, a type': {intent: given('type=text/plain;')},
            'own, Play page with a referrer': {intent: given('package=com.example.app;' + PLAY_KEY + '%26referrer%3Da;')},
            'own, a fallback beside it': {intent: given('package=com.example.app;' + WEB_KEY), fallback: 'https://example.com/other'},
            'own, web, a semicolon at the end': {intent: given(WEB_KEY) + ';'},
            'own, https': {intent: HTTPS},
            'own, https, beside an app scheme': {intent: HTTPS, scheme: SCHEME},
            'own, fallback not in UTF-8': {intent: BROKEN},
            'own, a package in the path': {intent: 'intent://open;package=a#Intent;scheme=myapp;end', packageName: 'com.example.app', allowAppStore: true},
            'own, an extra Android may refuse': {intent: given('i.n=abc;')},
            'own without data, with another fallback': {intent: 'intent:#Intent;action=com.example.OPEN;S.browser_fallback_url=other%3A%2F%2Fopen;end', scheme: SCHEME},
            'upper-case scheme, web': {...app, scheme: 'MyApp://open', fallback: WEB},
            'stores, empty storeParams': {...app, ...stores, storeParams: {}},
            'https scheme, storeParams': {scheme: 'https://example.com/w', packageName: 'com.example.app', allowAppStore: true, storeParams: {referrer: 'a'}},
            'no intent': {...app, ...stores, allowIntent: false},
        };
        const W = 'https://example.com/w';
        const EUC_KR = 'https://example.com/%B0%A1';
        const DATA = {path: 'myapp://open;package=a', extra: given('i.n=abc;')};
        const W_INTENT = 'intent://example.com/w#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.example.app;';
        const scheme = {
            web: [SCHEME, WEB], 'web and stores': [SCHEME, WEB], stores: [SCHEME, MARKET, PLAY], 'Play app': [SCHEME, MARKET], 'stores, storeParams': [SCHEME, MARKET + '&referrer=a', PLAY + '&referrer=a'],
            none: [SCHEME], 'function': [SCHEME], 'scheme without //': ['myapp:'], 'https scheme, web': ['https://example.com/w', WEB], 'own, web': [SCHEME, WEB], 'own, Play page': [SCHEME, PLAY],
            'own, stores': [SCHEME, MARKET, PLAY], 'own with package, stores': [SCHEME, MARKET, PLAY], 'own, another scheme': ['older://open'], 'own, another action': [SCHEME], 'own without data': [SCHEME],
            'own without data, with a package': [], 'own, data without //': [], 'own, upper-case scheme': ['MyApp://open'], 'own, a type': [SCHEME],
            'own, Play page with a referrer': [SCHEME, PLAY + '&referrer=a'], 'own, a fallback beside it': [SCHEME, 'https://example.com/other'],
            'stores, empty storeParams': [SCHEME, MARKET, PLAY], 'https scheme, storeParams': [W, MARKET + '&referrer=a'],
            'own, https': ['https://example.com/w', WEB], 'own, web, a semicolon at the end': [SCHEME, WEB], 'own, https, beside an app scheme': [SCHEME, WEB], 'own, fallback not in UTF-8': [SCHEME, EUC_KR],
            'own, a package in the path': [DATA.path, MARKET], 'own, an extra Android may refuse': [SCHEME], 'own without data, with another fallback': [SCHEME], 'upper-case scheme, web': ['MyApp://open', WEB],
            'no intent': [SCHEME, MARKET, PLAY],
        };
        const fenix = {
            ...scheme, stores: [NAMED, PLAY], 'Play app': [NAMED], 'stores, storeParams': [BARE, MARKET + '&referrer=a', PLAY + '&referrer=a'], none: [BARE], 'function': [BARE],
            'scheme without //': ['intent:#Intent;scheme=myapp;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end'],
            'https scheme, web': ['intent://example.com/w#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.example.app;' + WEB_KEY + 'end', 'https://example.com/w', WEB],
            'own, web': [given('S.a=1;'), WEB], 'own, Play page': [given('package=com.example.app;'), PLAY],
            'own, stores': [given('S.a=1;'), MARKET, PLAY], 'own with package, stores': [given('package=com.example.app;'), PLAY], 'own, another scheme': [given(''), 'older://open'],
            'own, another action': [given('action=com.example.OPEN;'), SCHEME], 'own, https': [HTTPS, 'https://example.com/w', WEB], 'own, web, a semicolon at the end': [given('') + ';', WEB], 'own, https, beside an app scheme': [SCHEME, WEB], 'own, fallback not in UTF-8': [given(''), EUC_KR],
            'own, a package in the path': [calls['own, a package in the path'].intent, MARKET], 'own, an extra Android may refuse': [DATA.extra, SCHEME], 'own without data, with another fallback': [calls['own without data, with another fallback'].intent, SCHEME],
            'upper-case scheme, web': [BARE.replace('myapp', 'MyApp'), 'MyApp://open', WEB],
            'own without data': [NO_DATA, SCHEME], 'own without data, with a package': [calls['own without data, with a package'].intent], 'own, data without //': [calls['own, data without //'].intent],
            'own, upper-case scheme': [calls['own, upper-case scheme'].intent, 'MyApp://open'], 'own, a type': [calls['own, a type'].intent, SCHEME],
            'own, Play page with a referrer': [given(''), PLAY + '&referrer=a'], 'own, a fallback beside it': [given(''), 'https://example.com/other'],
            'stores, empty storeParams': [NAMED, PLAY], 'https scheme, storeParams': [W_INTENT + 'end', W],
        };
        // From 111 a `market://` fired while Firefox asks is dropped, so it is always there.
        const asks = {
            ...fenix, stores: [NAMED, MARKET, PLAY], 'Play app': [NAMED, MARKET], 'own with package, stores': [given('package=com.example.app;'), MARKET, PLAY], 'stores, empty storeParams': [NAMED, MARKET, PLAY],
            'https scheme, storeParams': [W_INTENT + 'end', W, MARKET + '&referrer=a'],
        };
        const PLAY_PARAMS = 'package=com.example.app;' + PLAY_KEY + '%26referrer%3Da;';
        const fennec = {
            ...fenix, web: [intent('package=com.example.app;' + WEB_KEY), WEB], 'web and stores': [intent('package=com.example.app;' + WEB_KEY), WEB],
            'stores, storeParams': [intent(PLAY_PARAMS), MARKET + '&referrer=a', PLAY + '&referrer=a'], 'https scheme, storeParams': [W_INTENT + PLAY_PARAMS.replace('package=com.example.app;', '') + 'end', W, MARKET + '&referrer=a'],
        };
        for (const name of ['own, web', 'own, Play page', 'own, Play page with a referrer', 'own, a fallback beside it', 'own, fallback not in UTF-8', 'own, web, a semicolon at the end']) fennec[name] = [calls[name].intent, fenix[name][1]];
        // 59-68 show an error page for the second address, so an intent with another address than the scheme is left out.
        const mid = {...fennec};
        for (const name of ['own, another scheme', 'own, another action', 'own without data', 'own, upper-case scheme', 'own, a type', 'own, https, beside an app scheme', 'own, an extra Android may refuse', 'own without data, with another fallback', 'upper-case scheme, web']) mid[name] = scheme[name];
        const crash = {
            ...fennec, 'own without data': [SCHEME], 'own without data, with another fallback': [SCHEME], 'own, https, beside an app scheme': [HTTPS, SCHEME, WEB],
            'upper-case scheme, web': [intent('package=com.example.app;' + WEB_KEY).replace('myapp', 'MyApp'), 'MyApp://open', WEB],
        };
        const OLDEST = intent('package=com.example.app;' + PLAY_KEY + ';');
        const oldest = {...crash, stores: [OLDEST, MARKET, PLAY], 'stores, empty storeParams': [OLDEST, MARKET, PLAY], 'Play app': [OLDEST, MARKET]};
        for (const [version, opens, expected] of [['40.0', false, scheme], ['41.0', true, oldest], ['43.0', true, oldest], ['44.0', true, crash], ['58.0', true, crash], ['59.0', true, mid], ['60.0', true, mid], ['61.0', true, mid], ['68.0', true, mid], ['79.0', true, fenix],
            ['80.0', false, scheme], ['81.0', false, scheme], ['82.0', true, fenix], ['95.0', true, fenix], ['96.0', true, fenix], ['106.0', true, fenix], ['107.0', true, fenix], ['110.0', true, fenix], ['111.0', true, asks], ['132.0', true, asks], ['133.0', true, asks],
            ['134.0', true, asks], ['135.0', true, asks], ['162.0', true, asks]]) {
            const ua = 'Mozilla/5.0 (Android 10; Mobile; rv:' + version + ') Gecko/' + version + ' Firefox/' + version;
            report('Firefox for Android ' + version + ', canOpenIntent', load(ua).kit.utils.canOpenIntent, opens);
            await Promise.all(Object.keys(calls).map(async (name) => {
                const {kit, fired} = load(ua);
                await run((onAttempt) => kit.app({android: {...calls[name], timeout: 20}, onAttempt}));
                report('Firefox for Android ' + version + ', ' + name, fired, expected[name]);
            }));
        }

        // A private tab of 44-110: `market://` a second after the app's address would turn Firefox's question for the app into one for Google Play.
        // So it goes where Play's page or the package in the intent can take over, and stays where nothing else leads to a missing app.
        {
            const own = given('S.a=1;');
            const more = {
                ...Object.fromEntries(['web', 'web and stores', 'stores', 'Play app', 'stores, storeParams', 'none', 'own, stores', 'own with package, stores', 'no intent', 'https scheme, storeParams'].map((name) => [name, calls[name]])),
                'Play app, storeParams': {...app, allowAppStore: true, storeParams: {referrer: 'a'}},
                'Play page, storeParams': {...app, allowWebStore: true, storeParams: {referrer: 'a'}},
                'own, Play app': {intent: own, packageName: 'com.example.app', allowAppStore: true},
                'no intent, Play app': {...app, allowAppStore: true, allowIntent: false},
                'upper-case scheme, Play app, storeParams': {...app, scheme: 'MyApp://open', allowAppStore: true, storeParams: {referrer: 'a'}},
                // No app is asked for before Google Play, so nothing is lost.
                'package only, stores': {packageName: 'com.example.app', ...stores},
                'package only, web fallback': {packageName: 'com.example.app', ...stores, fallback: WEB},
                'package only, function': {packageName: 'com.example.app', ...stores, fallback() { throw new Error('no'); }},
                'package only, another app': {packageName: 'com.example.app', ...stores, fallback: 'other://open'},
                'https scheme, no intent, stores': {scheme: W, packageName: 'com.example.app', ...stores, allowIntent: false},
            };
            const PARAMS = '&referrer=a';
            // [normal tab, private tab where it differs]
            const UPPER = 'MyApp://open';
            const packages = {
                'package only, stores': [[MARKET, PLAY]], 'package only, web fallback': [[WEB]], 'package only, function': [[MARKET, PLAY]],
                'package only, another app': [['other://open', MARKET, PLAY], ['other://open', PLAY]], 'https scheme, no intent, stores': [[W, MARKET, PLAY]],
            };
            const tables = {
                scheme: {
                    ...Object.fromEntries(['web', 'web and stores', 'none'].map((name) => [name, [scheme[name]]])),
                    stores: [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]], 'Play app': [[SCHEME, MARKET]], 'stores, storeParams': [[SCHEME, MARKET + PARAMS, PLAY + PARAMS], [SCHEME, PLAY + PARAMS]],
                    'own, stores': [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]], 'own with package, stores': [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]], 'no intent': [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]],
                    'https scheme, storeParams': [[W, MARKET + PARAMS]], 'Play app, storeParams': [[SCHEME, MARKET + PARAMS]], 'Play page, storeParams': [[SCHEME, PLAY + PARAMS]],
                    'own, Play app': [[SCHEME, MARKET]], 'no intent, Play app': [[SCHEME, MARKET]], 'upper-case scheme, Play app, storeParams': [[UPPER, MARKET + PARAMS]],
                },
                fenix: {
                    ...Object.fromEntries(['web', 'web and stores', 'none', 'stores', 'Play app', 'own with package, stores', 'https scheme, storeParams'].map((name) => [name, [fenix[name]]])),
                    'stores, storeParams': [[BARE, MARKET + PARAMS, PLAY + PARAMS], [BARE, PLAY + PARAMS]], 'own, stores': [[own, MARKET, PLAY], [own, PLAY]], 'no intent': [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]],
                    'Play app, storeParams': [[BARE, MARKET + PARAMS], [NAMED]], 'Play page, storeParams': [[BARE, PLAY + PARAMS]], 'own, Play app': [[own, MARKET]], 'no intent, Play app': [[SCHEME, MARKET]],
                    'upper-case scheme, Play app, storeParams': [[BARE.replace('myapp', 'MyApp'), UPPER, MARKET + PARAMS]],
                },
                fennec: {
                    ...Object.fromEntries(['web', 'web and stores', 'none', 'stores', 'Play app', 'own with package, stores'].map((name) => [name, [fennec[name]]])),
                    'stores, storeParams': [[intent(PLAY_PARAMS), MARKET + PARAMS, PLAY + PARAMS], [intent(PLAY_PARAMS), PLAY + PARAMS]], 'own, stores': [[own, MARKET, PLAY], [own, PLAY]], 'no intent': [[SCHEME, MARKET, PLAY], [SCHEME, PLAY]],
                    'https scheme, storeParams': [fennec['https scheme, storeParams'], fennec['https scheme, storeParams'].slice(0, 2)],
                    'Play app, storeParams': [[intent(PLAY_PARAMS), MARKET + PARAMS], [intent(PLAY_PARAMS)]], 'Play page, storeParams': [[intent(PLAY_PARAMS), PLAY + PARAMS]],
                    'own, Play app': [[own, MARKET]], 'no intent, Play app': [[SCHEME, MARKET]],
                    'upper-case scheme, Play app, storeParams': [(version) => version === '59.0' || version === '68.0' ? [UPPER, MARKET + PARAMS] : [intent(PLAY_PARAMS).replace('myapp', 'MyApp'), UPPER, MARKET + PARAMS]],
                },
                asks: {
                    ...Object.fromEntries(['web', 'web and stores', 'none', 'stores', 'Play app', 'own with package, stores', 'https scheme, storeParams', 'stores, storeParams', 'own, stores', 'no intent'].map((name) => [name, [asks[name]]])),
                    'Play app, storeParams': [[BARE, MARKET + PARAMS]], 'Play page, storeParams': [[BARE, PLAY + PARAMS]], 'own, Play app': [[own, MARKET]], 'no intent, Play app': [[SCHEME, MARKET]],
                    'upper-case scheme, Play app, storeParams': [[BARE.replace('myapp', 'MyApp'), UPPER, MARKET + PARAMS]],
                },
            };
            // 41-43 name Play's page where 44 leaves it to Firefox, and do not ask in a private tab.
            tables.first = {...tables.fennec, stores: [oldest.stores], 'Play app': [oldest['Play app']]};
            // `refuses` is how IndexedDB answers: `true` as in a private tab, `'fails'` as with a broken disk, `'throws'` or `'silent'` where the page may not use it.
            const database = (refuses, asked) => ({indexedDB: {deleteDatabase(name) {
                asked.push(name);
                if (refuses === 'throws') throw new Error('SecurityError');
                const failed = refuses === true || refuses === 'fails';
                const request = {error: null};
                if (refuses !== 'silent') Promise.resolve().then(() => {
                    if (failed) request.error = {name: refuses === true ? 'InvalidStateError' : 'UnknownError'};
                    const fn = failed ? request.onerror : request.onsuccess;
                    if (fn) fn({preventDefault() { asked.push('kept'); }});
                });
                return request;
            }}});
            for (const [version, table] of [['40.0', 'scheme'], ['43.0', 'first'], ['44.0', 'fennec'], ['58.0', 'fennec'], ['68.0', 'fennec'], ['79.0', 'fenix'], ['80.0', 'scheme'], ['81.0', 'scheme'], ['82.0', 'fenix'], ['110.0', 'fenix'], ['111.0', 'asks'], ['162.0', 'asks']]) {
                const ua = 'Mozilla/5.0 (Android 10; Mobile; rv:' + version + ') Gecko/' + version + ' Firefox/' + version;
                const isAsked = Number(version) >= 44 && Number(version) < 111;
                for (const refuses of [true, false, 'fails', 'throws', 'silent']) {
                    const tab = 'Firefox for Android ' + version + (refuses === true ? ', private tab' : ', normal tab' + (refuses === false ? '' : ', IndexedDB ' + refuses));
                    await Promise.all(Object.keys(more).map(async (name) => {
                        const asked = [];
                        const {kit, fired} = load(ua, {globals: database(refuses, asked)});
                        await sleep(5);
                        await run((onAttempt) => kit.app({android: {...more[name], timeout: 20}, onAttempt}));
                        const [normal, kept] = tables[table][name] || packages[name];
                        report(tab + ', ' + name, fired, isAsked && refuses === true && kept ? kept : typeof normal === 'function' ? normal(version) : normal);
                        if (name === 'none') report(tab + ', what is asked of IndexedDB', asked, !isAsked ? [] : refuses === true || refuses === 'fails' ? ['web-launch-kit', 'kept'] : ['web-launch-kit']);
                    }));
                }
            }
        }

        // From 111 Firefox asks in every tab, so the default wait is 2 s there. A wait of the caller is kept.
        for (const [version, timeout, waits] of [['110.0', undefined, 1000], ['111.0', undefined, 2000], ['111.0', 1000, 1000]]) {
            const {kit} = load('Mozilla/5.0 (Android 10; Mobile; rv:' + version + ') Gecko/' + version + ' Firefox/' + version);
            const from = Date.now();
            await run(() => kit.app({android: {scheme: SCHEME, timeout}}));
            const took = (Date.now() - from) * 10;
            report('Firefox for Android ' + version + ', wait of ' + waits + ' ms', took >= waits - 50 && took < waits + 700, true);
        }
    }

    // An incognito tab of Chrome 44-116: its question cannot be heard, so every address is tried there as in a normal tab.
    {
        const app = {scheme: 'myapp://open', packageName: 'com.example.app'};
        const stores = {allowAppStore: true, allowWebStore: true};
        const calls = {
            'stores': [{...app, ...stores}, 'intent>scheme>store>store'],
            'web fallback': [{...app, fallback: 'https://example.com/get'}, 'intent>scheme>fallback'],
            'own intent, web fallback': [{intent: 'intent://open#Intent;scheme=myapp;S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fget;end'}, 'intent>scheme>fallback'],
            'no fallback': [app, 'intent>scheme'],
            'function fallback': [{...app, fallback() { throw new Error('no'); }}, 'intent>scheme>fallback'],
            'fallback to another app': [{...app, fallback: 'other://open'}, 'intent>scheme>fallback'],
            'no intent': [{...app, ...stores, allowIntent: false}, 'scheme>store>store'],
            'own intent, no fallback': [{intent: 'intent://open#Intent;scheme=myapp;end', packageName: 'com.example.app', ...stores}, 'intent>scheme>store>store'],
        };
        // Less storage is the sign of an incognito tab. The kit does not ask for it.
        let asks = 0;
        const webkitTemporaryStorage = {queryUsageAndQuota(success) { asks++; Promise.resolve().then(() => success(0, 9e7)); }};
        for (const version of [43, 44, 78, 79, 110, 111, 116, 117]) {
            await Promise.all(Object.keys(calls).map(async (call) => {
                const [android, expected] = calls[call];
                const {kit} = load(CHROME(version).replace('Android 14', 'Android 9'), {navigator: {webkitTemporaryStorage}});
                await sleep(5);
                const {route} = await run((onAttempt) => kit.app({android: {...android, timeout: 50}, onAttempt}));
                report('Chrome ' + version + ', incognito, ' + call, route, expected);
            }));
        }
        report('Chrome, storage asked', asks, 0);
    }

    // Schemes without `//`, both ways.
    for (const [scheme, intent] of [['spotify:track:42', 'intent:track:42#Intent;scheme=spotify;'], ['myapp://', 'intent://#Intent;scheme=myapp;'], ['myapp:', 'intent:#Intent;scheme=myapp;'], ['myapp://a?u=https://b.c/d', 'intent://a?u=https://b.c/d#Intent;scheme=myapp;']]) {
        const {kit} = load(UA.android);
        const {attempts} = await run((onAttempt) => kit.app({android: {scheme, timeout: 20}, onAttempt}));
        report('scheme to intent: ' + scheme, attempts[0].url.indexOf(intent), 0);
    }
    for (const [intent, scheme] of [['intent:profile/42#Intent;scheme=myapp;end', 'myapp:profile/42'], ['intent://a/b#Intent;scheme=myapp;end', 'myapp://a/b'], ['intent:#Intent;scheme=myapp;end', 'myapp://']]) {
        const {kit} = load(UA.android);
        const {attempts} = await run((onAttempt) => kit.app({android: {intent, timeout: 20}, onAttempt}));
        report('intent to scheme: ' + intent, attempts[1].url, scheme);
    }

    // A function fallback's promise is waited for.
    for (const [name, fallback, expected] of [
        ['fulfilled', () => sleep(20), ['fallback', 'scheme>fallback']],
        ['rejected', () => sleep(20).then(() => { throw new Error('no'); }), ['store', 'scheme>fallback>store']],
        ['thrown', () => { throw new Error('no'); }, ['store', 'scheme>fallback>store']],
        ['plain value', () => 1, ['fallback', 'scheme>fallback']],
    ]) {
        const {kit} = load(UA.windows);
        const {by, route} = await run((onAttempt) => kit.app({windows: {scheme: 'myapp://', productId: '9X', allowWebStore: true, timeout: 20, fallback}, onAttempt}));
        report('function fallback, ' + name, [by, route], expected);
    }

    // The escape cooldown, per route.
    {
        const again = async (ua, options, first, second, change) => {
            const env = load(ua, options);
            const one = await settle(env.kit.escapeWebview(first), 300);
            if (change) change(env);
            const two = await settle(env.kit.escapeWebview(second || first), 300);
            return [one, two].map((text) => text.replace(/^resolved .*"route":"([a-z-]+)".*$/, '$1').replace('rejected ', ''));
        };
        const reopened = (env) => { env.page.href = env.fired[env.fired.length - 1]; };
        report('LINE reopens the page', await again(UA.line, {navigator: INACTIVE}, undefined, undefined, reopened), ['line', 'escape-cooldown']);
        report('LINE, no userActivation', await again(UA.line, {}, undefined, undefined, reopened), ['line', 'escape-cooldown']);
        report('LINE, a new press', await again(UA.line, {navigator: ACTIVE}, undefined, undefined, reopened), ['line', 'line']);
        report('LINE, cooldown over', await again(UA.line, {navigator: INACTIVE}, undefined, undefined, (env) => { reopened(env); env.wait(3001); }), ['line', 'line']);
        report('LINE, cooldown 0', await again(UA.line, {navigator: INACTIVE}, {cooldown: 0}, undefined, reopened), ['line', 'line']);
        report('intent, same URL', await again(UA.androidWebview, {navigator: INACTIVE}, {}), ['escape-failed', 'escape-cooldown']);
        report('intent, no userActivation', await again(UA.androidWebview, {}, {}), ['escape-failed', 'escape-failed']);
        report('intent, another URL', await again(UA.androidWebview, {navigator: INACTIVE}, {url: 'https://a.com/'}, {url: 'https://b.com/'}), ['escape-failed', 'escape-failed']);
        for (const [href, expected] of [['https://a.com/p?x=1#h', 'https://a.com/p?x=1&openExternalBrowser=1#h'], ['https://a.com/p?openExternalBrowser=1&x=1', 'https://a.com/p?x=1&openExternalBrowser=1'], ['https://a.com/p?openExternalBrowser=1#h', 'https://a.com/p?openExternalBrowser=1#h'], ['https://a.com/p?openExternalBrowser=10', 'https://a.com/p?openExternalBrowser=10&openExternalBrowser=1']]) {
            const {kit} = load(UA.line);
            report('LINE address: ' + href, (await kit.escapeWebview({url: href})).url, expected);
        }
    }

    // The way out of the Android in-app browsers, on both sides of each version. `kept`: the page is not told, so the call resolves at once.
    {
        const inApp = (name) => UA.androidWebview + ' ' + name;
        const CHROME_INTENT = 'intent://example.com/page#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.android.chrome;end';
        const WEIBO = inApp('Weibo (Google-Pixel 8__weibo__16.6.3__android__android14)');
        const REFUSED = [false, 'rejected no-escape-route', []];
        const kept = (route, url) => [true, 'resolved ' + JSON.stringify({route, url, verified: false}), [url]];
        const tried = [true, 'rejected escape-failed', [CHROME_INTENT]];
        for (const [name, ua, expected] of [
            ['Facebook 506', inApp('[FB_IAB/FB4A;FBAV/506.0.0.0.1;]'), REFUSED], ['Facebook 507', inApp('[FB_IAB/FB4A;FBAV/507.0.0.55.109;]'), kept('intent', CHROME_INTENT)],
            ['Facebook 593', inApp('[FB_IAB/FB4A;FBAV/593.0.0.0.77;IABMV/1;]'), kept('intent', CHROME_INTENT)], ['Facebook, no version', inApp('[FB_IAB/FB4A;]'), REFUSED],
            ['Messenger 481', inApp('[FB_IAB/Orca-Android;FBAV/481.1.0.74.109;]'), REFUSED], ['Messenger 507', inApp('[FB_IAB/Orca-Android;FBAV/507.0.0.55.109;]'), kept('intent', CHROME_INTENT)],
            ['Messenger by its old name', inApp('[FB_IAB/MESSENGER;FBAV/300.0.0.1;]'), REFUSED],
            ['Instagram 354', inApp('Instagram 354.0.0.0.1 Android (34/14; 420dpi)'), REFUSED], ['Instagram 355', inApp('Instagram 355.1.0.46.103 Android (34/14; 420dpi)'), kept('intent', CHROME_INTENT)],
            ['Threads 380', inApp('Barcelona 380.0.0.0.1 Android (34/14)'), REFUSED], ['Threads 381', inApp('Barcelona 381.0.0.51.88 Android (34/14)'), kept('intent', CHROME_INTENT)],
            ['TikTok', inApp('musical_ly_2024707020 AppName/musical_ly ByteLocale/en'), tried], ['TikTok for Asia', inApp('trill_460903 AppName/trill ByteLocale/ko-KR'), tried],
            ['TikTok Lite', inApp('Channel/release AppName/ultralite app_version/47.8.2 Region/KR BytedanceWebview/d8a21c6'), tried],
            ['Weibo', WEIBO, kept('weibo', 'https://example.com/page?sinainternalbrowser=external')],
            ['WeChat', inApp('MicroMessenger/8.0.81.3240(0x28005131) WeChat/arm64'), REFUSED], ['QQ', inApp('V1_AND_SQ_9.2.85 QQ/9.2.85.13860'), REFUSED], ['Baidu', inApp('baiduboxapp/15.90.0.10 (Baidu; P1 14)'), REFUSED],
            ['Weibo on iOS', IOS('18.0', 'Mobile/15E148 Weibo (iPhone15,2__weibo__14.9.0__iphone__os18.0)'), REFUSED],
        ]) {
            const {kit, fired} = load(ua);
            report('way out: ' + name, [kit.utils.canEscapeWebview, await settle(kit.escapeWebview(), 500), fired], expected);
        }

        // `app()` still leaves the intent out there.
        for (const name of ['[FB_IAB/FB4A;FBAV/593.0.0.0.77;]', 'Instagram 461.0.0.0.115 Android (34/14)', 'musical_ly_2024707020 AppName/musical_ly', 'Weibo (Google-Pixel 8__weibo__16.6.3__android__android14)']) {
            report('no intent in app(): ' + name.slice(0, 14), load(inApp(name)).kit.utils.canOpenIntent, false);
        }

        // Weibo reads the first value of its parameter alone.
        for (const [href, expected] of [['https://a.com/p?x=1#h', 'https://a.com/p?x=1&sinainternalbrowser=external#h'], ['https://a.com/p?sinainternalbrowser=topnav&x=1', 'https://a.com/p?x=1&sinainternalbrowser=external'], ['http://a.com/', 'http://a.com/?sinainternalbrowser=external'],
            ['https://a.com/p?sinainternalbrowser&x=1', 'https://a.com/p?x=1&sinainternalbrowser=external'], ['https://a.com/AT&&T/x', 'https://a.com/AT&&T/x?sinainternalbrowser=external'],
            ['https://a.com/login?to=https://b.com/?sinainternalbrowser=topnav&x=1', 'https://a.com/login?to=https://b.com/?sinainternalbrowser=topnav&x=1&sinainternalbrowser=external']]) {
            report('Weibo address: ' + href, (await load(WEIBO).kit.escapeWebview({url: href})).url, expected);
        }

        // In a frame of another origin the web view does not tell the app of an http(s) address. An intent goes through there.
        const FOREIGN = {globals: {top: {get document() { throw new Error('SecurityError'); }, get location() { throw new Error('SecurityError'); }}}};
        report('foreign frame', await Promise.all([WEIBO, inApp('[FB_IAB/FB4A;FBAV/593.0.0.0.77;]')].map(async (ua) => { const {kit, fired} = load(ua, FOREIGN); return [kit.utils.canEscapeWebview, await settle(kit.escapeWebview(), 500), fired]; })), [REFUSED, kept('intent', CHROME_INTENT)]);

        // TikTok's page may hear of the switch after more than the 1 s of the other apps.
        const late = async (ua) => {
            const env = load(ua);
            const settled = settle(env.kit.escapeWebview(), 500);
            await sleep(140);
            env.hide(true);
            env.hide(false);
            return (await settled).replace(/^resolved .*"verified":(\w+).*$/, '$1');
        };
        report('Chrome after 1.4 s', [await late(inApp('trill_460903 AppName/trill')), await late(UA.androidWebview)], ['true', 'rejected escape-failed']);

        // Weibo may load the page again, the apps that ask do not.
        const reopened = (env) => { env.page.href = env.fired[env.fired.length - 1]; };
        const twice = async (ua, options, change) => {
            const env = load(ua, options);
            await settle(env.kit.escapeWebview(), 300);
            if (change) change(env);
            return (await settle(env.kit.escapeWebview(), 300)).replace(/^resolved .*"route":"([a-z-]+)".*$/, '$1').replace('rejected ', '');
        };
        const FACEBOOK = inApp('[FB_IAB/FB4A;FBAV/593.0.0.0.77;]');
        report('Weibo again: no gesture, not told, a new press', [await twice(WEIBO, {navigator: INACTIVE}, reopened), await twice(WEIBO, {}, reopened), await twice(WEIBO, {navigator: ACTIVE}, reopened)], ['escape-cooldown', 'escape-cooldown', 'weibo']);
        report('Facebook again: no gesture, not told, a new press', [await twice(FACEBOOK, {navigator: INACTIVE}), await twice(FACEBOOK, {}), await twice(FACEBOOK, {navigator: ACTIVE})], ['escape-cooldown', 'intent', 'intent']);
    }

    // Threads has no way out by `x-safari-`; an iPad app's web view (no version in its UA) is taken for a current one.
    {
        report('Threads', await settle(load(UA.threads).kit.escapeWebview(), 100), 'rejected no-escape-route');
        const ipad = load(UA.ipadWebview, {navigator: {standalone: false, maxTouchPoints: 5}});
        const {attempts} = await run((onAttempt) => ipad.kit.app({ios: {universal: 'https://a.com/', timeout: 20}, onAttempt}));
        const sms = ipad.kit.message({to: '1', body: 'a'});
        report('iPad web view', [ipad.kit.utils.canOpenUniversal, ipad.kit.utils.canEscapeWebview, attempts[0].by, ipad.fired[ipad.fired.length - 2]], [true, true, 'universal', 'sms:1&body=a']);
        await settle(sms, 300);

        // Its engine tells what the user agent does not: `<style>` has its own `nonce` below 17.3. A version in the user agent goes first.
        class OldStyle { get nonce() { return ''; } }
        const tablet = {navigator: {standalone: false, maxTouchPoints: 5}};
        for (const [name, ua, options, expected] of [
            ['iPad web view, before 17.3', UA.ipadWebview, {...tablet, globals: {HTMLStyleElement: OldStyle}}, [false, 'rejected no-escape-route', []]],
            ['iPad web view, from 17.3', UA.ipadWebview, {...tablet, globals: {HTMLStyleElement: class {}}}, [true, 'rejected escape-failed', ['x-safari-https://example.com/page']]],
            ['iPhone web view 17.5, own nonce', IOS('17.5', 'Mobile/15E148'), {globals: {HTMLStyleElement: OldStyle}}, [true, 'rejected escape-failed', ['x-safari-https://example.com/page']]],
        ]) {
            const {kit, fired} = load(ua, options);
            report(name, [kit.utils.canEscapeWebview, await settle(kit.escapeWebview(), 500), fired.slice(0, 1)], expected);
        }

        // Safari registers `x-safari-https` from iOS 17.3 on, and never `x-safari-http`.
        const webview = (version) => IOS(version, 'Mobile/15E148');
        const IOS_REFUSED = [false, 'rejected no-escape-route', []];
        for (const [version, opens] of [['15.5', false], ['16.5', false], ['17.0', false], ['17.2', false], ['17.2.1', false], ['17.3', true], ['17.3.1', true], ['18.0', true], ['26.2', true]]) {
            const {kit, fired} = load(webview(version));
            const can = kit.utils.canEscapeWebview;
            const settled = await settle(kit.escapeWebview(), 500);
            report('iOS ' + version + ' web view', [can, settled, fired.slice(0, 1)], opens ? [true, 'rejected escape-failed', ['x-safari-https://example.com/page']] : IOS_REFUSED);
        }
        for (const [name, href, url, expected] of [
            ['http page', 'http://example.com/page', undefined, IOS_REFUSED],
            ['http page, https url', 'http://example.com/page', 'https://a.com/', [false, 'rejected escape-failed', ['x-safari-https://a.com/']]],
            ['https page, http url', undefined, 'http://a.com/', [true, 'rejected no-escape-route', []]],
        ]) {
            const {kit, fired} = load(webview('18.0'), {href});
            report('iOS 18 web view, ' + name, [kit.utils.canEscapeWebview, await settle(kit.escapeWebview(url ? {url} : {}), 500), fired.slice(0, 1)], expected);
        }
        report('iOS 16 LINE, http page', await (async () => { const {kit} = load(IOS('16.5', 'Mobile/15E148 Safari Line/14.8.0'), {href: 'http://example.com/page'}); return [kit.utils.canEscapeWebview, (await kit.escapeWebview()).route]; })(), [true, 'line']);
        report('iOS 7 SMS body', await (async () => { const {kit, fired} = load(IOS('7.1', 'Version/7.0 Mobile/11D167 Safari/9537.53')); kit.message({to: '1', body: 'a'}).catch(() => {}); return fired[0]; })(), 'sms:1;body=a');

        // Several recipients: Messages on iOS takes the first number alone of a comma list.
        for (const [name, ua, options, to, expected] of [
            ['iOS 17.5, two', UA.ios, {}, ['+1', '2'], 'sms:/open?addresses=+1,2&body=a%20b'],
            ['iOS 17.5, one in a list', UA.ios, {}, ['+1'], 'sms:+1&body=a%20b'],
            ['iOS 17.5, nobody', UA.ios, {}, undefined, 'sms:&body=a%20b'],
            ['iPad web view, two', UA.ipadWebview, tablet, ['1', '2'], 'sms:/open?addresses=1,2&body=a%20b'],
            ['iOS 7, two', IOS('7.1', 'Version/7.0 Mobile/11D167 Safari/9537.53'), {}, ['1', '2'], 'sms:1,2;body=a%20b'],
            ['Android, two', UA.android, {}, ['1', '2'], 'sms:1,2?body=a%20b'],
            ['macOS, two', MACOS('10.15.7'), {}, ['1', '2'], 'sms://open?addresses=1,2&body=a%20b'],
            ['macOS, one', MACOS('10.15.7'), {}, '1', 'sms:1?body=a%20b'],
            ['macOS, nobody', MACOS('10.15.7'), {}, undefined, 'sms:?body=a%20b'],
        ]) {
            const {kit, fired} = load(ua, options);
            await settle(kit.message({to, body: 'a b'}), 300);
            report('message, ' + name, fired[0], expected);
        }
    }

    // The picker settles after a cancel, with the event where file inputs fire it and by the returning focus elsewhere.
    for (const [name, ua, navigator, byEvent] of [
        ['Chrome 112', CHROME(112), {}, false], ['Chrome 113', CHROME(113), {}, true],
        ['Firefox 90', 'Mozilla/5.0 (Windows NT 10.0; rv:90.0) Gecko/20100101 Firefox/90.0', {}, false], ['Firefox 91', 'Mozilla/5.0 (Windows NT 10.0; rv:91.0) Gecko/20100101 Firefox/91.0', {}, true],
        ['Safari 16.3', MACOS('10.15.7'), {}, false], ['Safari 16.4', MACOS('10.15.7'), INACTIVE, true],
    ]) {
        const env = load(ua, {navigator});
        const picked = env.kit.filepicker({accept: 'image/*'});
        env.emit('focus');
        const returned = await settle(picked, 150);
        if (byEvent) env.inputs[0].emit('cancel');
        report('picker cancel, ' + name, [returned, await settle(picked, 50)], byEvent ? ['pending', 'resolved []'] : ['resolved []', 'resolved []']);
    }
    {
        const env = load(CHROME(112));
        const picked = env.kit.filepicker();
        env.emit('focus');
        env.inputs[0].files = {length: 1, 0: {name: 'a.png'}};
        env.inputs[0].onchange();
        report('picker choice, Chrome 112', await settle(picked, 50), 'resolved [{"name":"a.png"}]');
    }

    // Files that arrive after the focus came back (a folder, a photo Safari converts) are not taken for a cancel, a click on the page is.
    for (const [name, ua, options] of [
        ['folder, Chrome 112', CHROME(112), {directory: true}],
        ['a named image type, Safari 16.3', MACOS('10.15.7'), {accept: 'image/jpeg', multiple: true}],
        ['an image extension, Safari 16.3', MACOS('10.15.7'), {accept: ['.pdf', '.jpg']}],
    ]) {
        const env = load(ua);
        const chosen = env.kit.filepicker(options);
        env.emit('focus');
        const waiting = await settle(chosen, 150);
        env.inputs[0].files = {length: 1, 0: {name: 'b.txt'}};
        env.inputs[0].onchange();
        const cancelled = env.kit.filepicker(options);
        await sleep(120);
        env.emit('click');
        report('late files: ' + name, [waiting, await settle(chosen, 50), await settle(cancelled, 50)], ['pending', 'resolved [{"name":"b.txt"}]', 'resolved []']);
    }

    // Nothing listens on the page once every call has settled, also when a call ended before its `click` listener was due (1 s after the picker opened).
    for (const [name, ua] of [
        ['Chrome 112', CHROME(112)], ['Edge 112', WINDOWS(112)], ['Safari 16.3', MACOS('10.15.7')], ['Internet Explorer 11', 'Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko'],
        ['Firefox 90', 'Mozilla/5.0 (Windows NT 10.0; rv:90.0) Gecko/20100101 Firefox/90.0'], ['Chrome 113', CHROME(113)],
    ]) {
        for (const options of [{}, {directory: true}]) {
            const env = load(ua);
            const before = env.heard();
            const first = env.kit.filepicker(options);
            const second = env.kit.filepicker(options);
            await sleep(120);
            const open = env.heard();
            for (const input of env.inputs) { input.files = {length: 1, 0: {name: 'd.txt'}}; if (input.onchange) input.onchange(); }
            const settled = [await settle(first, 50), await settle(second, 50)];
            const only = /Safari|Firefox/.test(name);
            report('two calls at once, ' + name + ', ' + JSON.stringify(options), [settled, open.filter((one) => /^click/.test(one)), env.heard()], [['resolved [{"name":"d.txt"}]', only ? 'resolved []' : 'resolved [{"name":"d.txt"}]'], name === 'Chrome 113' ? [] : [only ? 'click 1' : 'click 2'], before]);

            // The click that calls `filepicker()` goes on up to the document, and a double click brings a second one: they are no cancel, one after 1 s is.
            const called = env.kit.filepicker(options);
            env.emit('click');
            await sleep(30);
            env.emit('click');
            const waiting = await settle(called, 90);
            env.emit('click');
            const clicked = await settle(called, 30);
            if (name === 'Chrome 113') env.inputs[env.inputs.length - 1].emit('cancel');
            report('the click that calls, ' + name + ', ' + JSON.stringify(options), [waiting, clicked, await settle(called, 30), env.heard()], ['pending', name === 'Chrome 113' ? 'pending' : 'resolved []', 'resolved []', before]);

            const quick = env.kit.filepicker(options);
            const input = env.inputs[env.inputs.length - 1];
            input.files = {length: 1, 0: {name: 'e.txt'}};
            input.onchange();
            await sleep(120);
            report('a file within 1 s, ' + name + ', ' + JSON.stringify(options), [await settle(quick, 50), env.heard()], ['resolved [{"name":"e.txt"}]', before]);
        }
    }

    // Firefox asks once more after a folder is picked: a refusal leaves an empty `value` and no event, a consent fills it before the files come.
    for (const [version, os] of [[90, 'Windows NT 10.0'], [162, 'Windows NT 10.0'], [162, 'Macintosh; Intel Mac OS X 10.15'], [162, 'X11; Linux x86_64']]) {
        const ua = 'Mozilla/5.0 (' + os + '; rv:' + version + '.0) Gecko/20100101 Firefox/' + version + '.0';
        const refused = load(ua);
        const none = refused.kit.filepicker({directory: true});
        refused.emit('focus');
        const accepted = load(ua);
        const chosen = accepted.kit.filepicker({directory: true});
        accepted.emit('focus');
        accepted.inputs[0].value = 'C:\\fakepath\\folder';
        const waiting = await settle(chosen, 150);
        accepted.inputs[0].files = {length: 1, 0: {name: 'b.txt'}};
        accepted.inputs[0].onchange();
        report('folder, Firefox ' + version + ', ' + os, [await settle(none, 50), waiting, await settle(chosen, 50)], ['resolved []', 'pending', 'resolved [{"name":"b.txt"}]']);
    }
    // Firefox for Android reads the folder before it asks: the input stops being `:open` when the question comes, and no timer runs until it is answered.
    for (const [name, value, options, expected] of [
        ['refused', '', {}, ['pending', 'resolved []', 'resolved []']],
        ['an empty folder, listed late', 'C:\\fakepath\\folder', {}, ['pending', 'pending', 'resolved [{"name":"b.txt"}]']],
        ['no `:open` (before 136)', '', {noOpen: true}, ['pending', 'pending', 'resolved [{"name":"b.txt"}]']],
    ]) {
        const env = load('Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0', options);
        const picked = env.kit.filepicker({directory: true});
        env.emit('focus');
        const reading = await settle(picked, 150);
        env.inputs[0].open = false;
        env.inputs[0].value = value;
        const answered = await settle(picked, 40);
        env.inputs[0].files = {length: 1, 0: {name: 'b.txt'}};
        env.inputs[0].onchange();
        report('folder, Firefox for Android: ' + name, [reading, answered, await settle(picked, 20)], expected);
    }
    {
        const env = load('Mozilla/5.0 (Android 14; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0', {noPicker: true});
        const picked = env.kit.filepicker({directory: true});
        report('folder, Firefox for Android: no picker without a gesture', await settle(picked, 60), 'pending');
    }

    // Chrome and Edge on Windows can hand the focus back while the first picker is still open: only an event of the user's tells that it is closed.
    for (const type of ['mousemove', 'mousedown', 'touchstart', 'keydown']) {
        const env = load(WINDOWS(112));
        const picked = env.kit.filepicker();
        env.emit('focus');
        const early = await settle(picked, 150);
        env.emit(type);
        report('early focus, Edge 112, ' + type, [early, await settle(picked, 150)], ['pending', 'resolved []']);
    }
    {
        const stopped = load(WINDOWS(112));
        const closed = stopped.kit.filepicker();
        stopped.emit('focus');
        stopped.emitStopped('mousemove');
        report('early focus, Edge 112, a page that stops the event', await settle(closed, 150), 'resolved []');

        const env = load(WINDOWS(112));
        const picked = env.kit.filepicker();
        env.emit('focus');
        await sleep(150);
        env.inputs[0].files = {length: 1, 0: {name: 'c.txt'}};
        env.inputs[0].onchange();
        report('early focus, Edge 112, a file after it', [await settle(picked, 50), env.heard()], ['resolved [{"name":"c.txt"}]', []]);
        const newer = load(WINDOWS(113));
        const cancelled = newer.kit.filepicker();
        newer.emit('focus');
        newer.emit('mousemove');
        const waiting = await settle(cancelled, 150);
        newer.inputs[0].emit('cancel');
        report('early focus, Edge 113', [waiting, await settle(cancelled, 50)], ['pending', 'resolved []']);
    }

    // `<input type="file">` where the File System Access API would throw.
    {
        const opened = [];
        const api = {showOpenFilePicker: () => { opened.push('api'); return Promise.resolve([]); }, showDirectoryPicker: () => { opened.push('directory api'); return Promise.resolve({kind: 'directory', name: 'd', values: () => ({next: () => Promise.resolve({done: true})})}); }};
        const foreign = {get location() { throw new Error('cross-origin'); }};
        const uses = async (options, globals) => { opened.length = 0; const {kit, inputs} = load(UA.windows, {globals: {...api, ...globals}}); kit.filepicker(options); await sleep(5); return opened.concat(inputs.map((input) => 'input ' + input.accept + (input.webkitdirectory ? 'directory' : ''))).join(' '); };
        report('picker, top page', await uses({accept: '.png'}), 'api');
        report('picker, any type', await uses({accept: '*/*'}), 'api');
        report('picker, cross-origin frame', await uses({accept: '.png'}, {top: foreign}), 'input .png');
        report('picker, cross-origin frame, directory', /^input /.test(await uses({directory: true}, {top: foreign})), true);
        report('picker, an extension too long for the API', await uses({accept: '.code-workspace'}), 'input .code-workspace');
        report('picker, a type with a parameter', await uses({accept: 'application/json;charset=utf-8'}), 'input application/json;charset=utf-8');
    }

    // setting(): the pane's URL per OS and version.
    {
        const PANE = 'x-apple.systempreferences:';
        const first = (ua, type) => { const {kit, fired} = load(ua); kit.setting(type).catch(() => {}); return fired[0]; };
        for (const [version, type, expected] of [
            ['13.2', 'general', PANE + 'com.apple.systempreferences.GeneralSettings'], ['10.15.7', 'general', PANE + 'com.apple.systempreferences.GeneralSettings'], ['10.10.5', 'general', PANE + 'com.apple.systempreferences.GeneralSettings'],
            ['13.2', 'storage', PANE + 'com.apple.settings.Storage'], ['10.15.7', 'storage', PANE + 'com.apple.settings.Storage'], ['12.6', 'storage', undefined],
            ['13.2', 'battery', PANE + 'com.apple.Battery-Settings.extension'], ['12.6', 'battery', PANE + 'com.apple.preference.battery'], ['10.15.7', 'battery', PANE + 'com.apple.preference.battery'], ['10.14.6', 'battery', undefined], ['10.10.5', 'battery', PANE + 'com.apple.preference.energysaver'],
            ['10.15.7', 'appearance', PANE + 'com.apple.preference.general'], ['10.14', 'appearance', undefined], ['10.15.7', 'network', PANE + 'com.apple.preference.network'], ['10.10.5', 'network', PANE + 'com.apple.preference.network'],
        ]) report('macOS ' + version + ' ' + type, first(MACOS(version), type), expected);
        // Where the fonts tell 13 or later, the panes get the new ids. Accessibility opens by the old one everywhere, so nothing is measured for it.
        for (const [draws, type, expected] of [
            ['macOS 13', 'network', 'com.apple.Network-Settings.extension'], ['macOS 15, Firefox', 'network', 'com.apple.Network-Settings.extension'], ['macOS 26', 'display', 'com.apple.Displays-Settings.extension'], ['macOS 12', 'battery', 'com.apple.preference.battery'],
            ['macOS, fonts hidden', 'network', 'com.apple.preference.network'], ['macOS, fonts hidden', 'battery', 'com.apple.preference.battery'], ['macOS 26', 'accessibility', 'com.apple.preference.universalaccess'],
        ]) {
            const {kit, fired} = load(MACOS('10.15.7'), {draws});
            kit.setting(type).catch(() => {});
            report('macOS 10.15.7, drawn as ' + draws + ', ' + type, fired[0], PANE + expected);
        }
        report('Windows display', first(UA.windows, 'display'), 'ms-settings:display');
        report('Windows general', first(UA.windows, 'general'), 'ms-settings:');
        report('Windows battery', first(UA.windows, 'battery'), 'ms-settings:powersleep');
        report('Android battery', first(UA.android, 'battery'), 'intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end');
        const SETTINGS = (action) => 'intent:#Intent;action=android.settings.' + action + ';end';
        const all = async (ua, type) => { const {kit, fired} = load(ua); return [await settle(kit.setting(type), 600), fired]; };
        report('Android general', await all(UA.android, 'general'), ['rejected Error', [SETTINGS('SETTINGS')]]);
        report('Android accounts', await all(UA.android, 'accounts'), ['rejected Error', [SETTINGS('SYNC_SETTINGS')]]);
        report('Android storage', await all(UA.android, 'storage'), ['rejected Error', [SETTINGS('INTERNAL_STORAGE_SETTINGS')]]);
        // As the user agent names version and model, then as the Client Hints do: Chrome writes "Android 10; K" on every phone.
        const phone = (os) => 'Mozilla/5.0 (Linux; Android ' + os + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36';
        const hints = (platformVersion, model) => ({navigator: {userAgentData: {getHighEntropyValues: () => Promise.resolve({platform: 'Android', platformVersion, mobile: true, brands: [], model})}}});
        const REDUCED = phone('10; K');
        // "Desktop site": the page's user agent is a desktop's, a shared worker still has the browser's own.
        const desktopSite = (original, own, delay = 1) => ({globals: {orientation: 0, Blob: function () {}, URL: {createObjectURL: () => 'blob:x', revokeObjectURL() {}}, SharedWorker: function () { const port = this.port = {}; setTimeout(() => port.onmessage({data: {userAgent: original, hints: own}}), delay); }}});
        // Chrome's: the page's own hints are a desktop's too, the shared worker's are the phone's.
        const CHROME_DESKTOP_SITE = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';
        const replaced = {navigator: {userAgentData: {getHighEntropyValues: () => Promise.resolve({platform: 'Linux', platformVersion: '', mobile: false, brands: [], model: ''})}}};
        const chromeDesktopSite = (platformVersion, model, delay) => Object.assign(desktopSite(REDUCED, {platform: 'Android', platformVersion, mobile: true, brands: [], model}, delay), replaced);
        const FIREFOX_DESKTOP_SITE = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
        const FIREFOX = (version, firefox = '140.0') => 'Mozilla/5.0 (Android ' + version + '; Mobile; rv:' + firefox + ') Gecko/' + firefox + ' Firefox/' + firefox;
        for (const [name, ua, options, expected] of [
            ['Android 9', phone('9; Pixel 2'), {}, [false, false]], ['Android 10 with a model', phone('10; SM-G981B'), {}, [false, false]], ['Android 12 Pixel', phone('12; Pixel 6'), {}, [false, false]],
            ['Android 13 Galaxy', phone('13; SM-S911B'), {}, [false, false]], ['Android 13 Pixel', phone('13; Pixel 7'), {}, [true, true]], ['Android 13 Pixel 4a (5G)', phone('13; Pixel 4a (5G)'), {}, [true, true]],
            ['Android 13 Pixel 4', phone('13; Pixel 4'), {}, [false, false]], ['Android 13 Pixel 4 XL', phone('13; Pixel 4 XL'), {}, [false, false]],
            ['Android 13 Pixel web view', phone('13; Pixel 7 Build/TQ2A.230305.008; wv'), {}, [true, true]], ['Android 13 Galaxy web view', phone('13; SM-S911B Build/TP1A.220624.014; wv'), {}, [false, false]],
            ['Android 14', phone('14; Pixel 8'), {}, [true, true]], ['Android 17', phone('17; Pixel 11'), {}, [true, true]],
            ['Firefox on Android 10', FIREFOX(10), {}, [false, false]], ['Firefox on Android 13', FIREFOX(13), {}, [false, false]], ['Firefox on Android 14', FIREFOX(14), {}, [false, false]],
            ['Firefox 68 on Android 10', FIREFOX(10, '68.0'), {}, [false, false]], ['Firefox 68 on Android 13', FIREFOX(13, '68.0'), {}, [false, false]], ['Firefox 60 on Android 14', FIREFOX(14, '60.0'), {}, [false, false]], ['Firefox 61 on Android 14', FIREFOX(14, '61.0'), {}, [true, true]],
            ['Firefox 68 on Android 14', FIREFOX(14, '68.0'), {}, [true, true]], ['Firefox 79 on Android 14', FIREFOX(14, '79.0'), {}, [false, false]],
            ['Firefox 68 "Desktop site" on Android 10', FIREFOX_DESKTOP_SITE.replace(/140/g, '68'), desktopSite(FIREFOX(10, '68.0')), [true, false]],
            ['Firefox "Desktop site" on Android 10', FIREFOX_DESKTOP_SITE, desktopSite(FIREFOX(10)), [false, false]], ['Firefox "Desktop site" on Android 14', FIREFOX_DESKTOP_SITE, desktopSite(FIREFOX(14)), [false, false]],
            ['Android 13 Pixel, a language before the model', phone('13; en-US; Pixel 7 Build/TQ2A.230305.008'), {}, [true, true]], ['Android 13 Galaxy, a language before the model', phone('13; en; SM-S911B Build/TP1A.220624.014'), {}, [false, false]],
            ['"Android 13; K" without hints', phone('13; K'), {}, [false, false]], ['"Android 13; K", hints: Pixel 7', phone('13; K'), hints('13.0.0', 'Pixel 7'), [true, true]], ['"Android 13; K", hints: Galaxy', phone('13; K'), hints('13.0.0', 'SM-S911B'), [true, false]],
            ['"Android 13; K", hints refused', phone('13; K'), {navigator: {userAgentData: {getHighEntropyValues: () => Promise.reject(new Error('refused'))}}}, [true, false]],
            ['"Android 10; K" without hints', REDUCED, {}, [true, true]], ['"Android 10; K; wv" without hints', phone('10; K; wv'), {}, [true, true]],
            ['"Android 10; KFTRWI", a Fire tablet', phone('10; KFTRWI'), {}, [false, false]],
            ['hints: 10', REDUCED, hints('10.0.0', 'SM-G981B'), [true, false]], ['hints: 13, Galaxy', REDUCED, hints('13.0.0', 'SM-S911B'), [true, false]], ['hints: 13, no model', REDUCED, hints('13.0.0', ''), [true, false]],
            ['hints: 13, Pixel 7', REDUCED, hints('13.0.0', 'Pixel 7'), [true, true]], ['hints: 13, Pixel 4', REDUCED, hints('13.0.0', 'Pixel 4'), [true, false]], ['hints: 13, Pixel 4a', REDUCED, hints('13.0.0', 'Pixel 4a'), [true, true]],
            ['"Desktop site": 13, Pixel 7', CHROME_DESKTOP_SITE, chromeDesktopSite('13.0.0', 'Pixel 7'), [true, true]], ['"Desktop site": 13, Galaxy', CHROME_DESKTOP_SITE, chromeDesktopSite('13.0.0', 'SM-S911B'), [true, false]],
            ['"Desktop site" without a shared worker', CHROME_DESKTOP_SITE, Object.assign({globals: {orientation: 0}}, replaced), [true, true]],
            ['hints: 14', REDUCED, hints('14.0.0', 'CPH2585'), [true, true]], ['hints: 17', REDUCED, hints('17.0.0', 'Pixel 11'), [true, true]],
        ]) {
            const {kit} = load(ua, options);
            const before = kit.utils.canOpenSetting('network');
            await new Promise((resolve) => setTimeout(resolve, 5));
            report('canOpenSetting, ' + name, [before, kit.utils.canOpenSetting('network')], expected);
        }
        report('Android 13 fires nothing', await all(phone('13; SM-S911B'), 'network'), ['rejected Error', []]);

        // Phones whose maker closes a screen to browsers: one address, the one that opens, or none.
        const actions = async (kit, fired, type) => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            await settle(kit.setting(type), 600);
            return fired.map((url) => /settings\.(\w+);/.exec(url)[1]).join(' ');
        };
        const on = (version, model, type) => { const {kit, fired} = load(REDUCED, hints(version, model)); return actions(kit, fired, type); };
        const PANES = 'INTERNAL_STORAGE_SETTINGS';
        const ABOUT = 'INTERNAL_STORAGE_SETTINGS DEVICE_INFO_SETTINGS';
        for (const [version, model, type, expected] of [
            ['14.0.0', 'LE2113', 'storage', ABOUT], ['14.0.0', 'LE2113', 'general', ''], ['14.0.0', 'KB2003', 'storage', ABOUT], ['13.0.0', 'LE2113', 'storage', ''],
            ['16.0.0', 'PJD110', 'storage', ABOUT], ['16.0.0', 'PKB110', 'general', 'SETTINGS'], ['14.0.0', 'PGEM10', 'storage', ABOUT], ['15.0.0', 'PHY120', 'storage', ABOUT], ['14.0.0', 'PACE10', 'storage', PANES], ['14.0.0', 'OPD2203', 'storage', ABOUT], ['15.0.0', 'OPD2402', 'general', ''], ['14.0.0', 'OPD2203', 'battery', 'BATTERY_SAVER_SETTINGS'],
            ['17.0.0', 'OPG07', 'storage', ABOUT], ['17.0.0', 'OPG07', 'general', ''], ['16.0.0', 'A501OP', 'storage', ABOUT], ['15.0.0', 'RMP2402', 'general', ''], ['14.0.0', 'NE2210', 'general', 'SETTINGS'], ['14.0.0', 'NE2210', 'storage', ABOUT],
            ['17.0.0', 'M610BB', 'accounts', ''], ['16.0.0', 'XIG07', 'accounts', ''], ['15.0.0', 'A402XM', 'accounts', ''], ['14.0.0', 'M100', 'accounts', 'SYNC_SETTINGS'],
            ['14.0.0', 'CPH2585', 'storage', ABOUT], ['16.0.0', 'CPH2767', 'storage', ABOUT], ['14.0.0', 'RMX3867', 'storage', ABOUT], ['17.0.0', 'CPH2999', 'storage', ABOUT], ['17.0.0', 'CPH2585', 'storage', ABOUT],
            ['16.0.0', 'V2545', 'storage', ''], ['15.0.0', 'V2437', 'storage', PANES], ['17.0.0', 'V2700', 'storage', PANES], ['16.0.0', 'V20401', 'storage', PANES],
            ['14.0.0', '2312DRA50I', 'accounts', ''], ['16.0.0', '25098RA98I', 'accounts', ''], ['17.0.0', '27000RA00G', 'accounts', ''], ['18.0.0', '27000RA00G', 'accounts', 'SYNC_SETTINGS'],
            ['14.0.0', '2211133G', 'accounts', ''], ['14.0.0', '22071212AG', 'accounts', ''], ['14.0.0', 'M2011K2G', 'accounts', ''], ['14.0.0', '2014', 'accounts', 'SYNC_SETTINGS'], ['14.0.0', 'm2467', 'accounts', 'SYNC_SETTINGS'],
             ['14.0.0', 'SM-S921B', 'accounts', 'SYNC_SETTINGS'],
            ['14.0.0', 'SM-S921B', 'storage', PANES], ['14.0.0', '', 'storage', PANES], ['14.0.0', 'CPH2585', 'general', ''], ['16.0.0', 'RMX5107', 'general', ''], ['17.0.0', 'CPH2999', 'general', ''], ['18.0.0', 'CPH2999', 'general', 'SETTINGS'], ['17.0.0', 'CPH2585', 'general', 'SETTINGS'], ['15.0.0', 'V2437', 'general', ''], ['16.0.0', 'V2545', 'general', 'SETTINGS'],
            ['15.0.0', 'CPH2721', 'storage', ABOUT], ['16.0.0', 'RMX5107', 'storage', ABOUT], ['15.0.0', '24090RA29I', 'accounts', ''],
            // The battery screen closes at once on Oppo and Realme with 14, not on OnePlus, which has models in CPH too.
            ['14.0.0', 'CPH2505', 'battery', 'IGNORE_BATTERY_OPTIMIZATION_SETTINGS'], ['14.0.0', 'RMX3867', 'battery', 'IGNORE_BATTERY_OPTIMIZATION_SETTINGS'], ['14.0.0', 'CPH2585', 'battery', 'BATTERY_SAVER_SETTINGS'],
            ['14.0.0', 'CPH2807', 'battery', 'BATTERY_SAVER_SETTINGS'], ['15.0.0', 'CPH2721', 'battery', 'BATTERY_SAVER_SETTINGS'], ['14.0.0', '', 'battery', 'BATTERY_SAVER_SETTINGS'],
            ['14.0.0', 'ELI-NX9', 'network', ''], ['16.0.0', 'LDY-AN00', 'storage', ''], ['15.0.0', 'REA-NX9', 'general', ''], ['17.0.0', 'ELI-NX9', 'network', 'WIFI_SETTINGS'], ['14.0.0', 'ROD2-W09', 'network', 'WIFI_SETTINGS'], ['15.0.0', 'NLS-N7', 'network', 'WIFI_SETTINGS'], ['16.0.0', 'GAS-L09', 'network', 'WIFI_SETTINGS'],
            ['16.0.0', 'V2545', 'language', ''], ['15.0.0', 'V2437', 'language', 'LOCALE_SETTINGS'], ['17.0.0', 'V2700', 'language', 'LOCALE_SETTINGS'], ['16.0.0', 'V2545', 'battery', 'BATTERY_SAVER_SETTINGS'],
        ]) report('Android ' + version + ' ' + (model || 'no model') + ' ' + type, await on(version, model, type), expected);
        // The makers' own browsers write a language before the model, or the phone's name in its place.
        for (const [name, os, type, expected] of [
            ['HeyTapBrowser, a Redmi', '; U; Android 14; es-es; 2409BRN2CY Build/UP1A.231005.007', 'accounts', ''], ['HeyTapBrowser, an Oppo', '; U; Android 14; en-us; CPH2505 Build/UP1A.231005.007', 'battery', 'IGNORE_BATTERY_OPTIMIZATION_SETTINGS'],
            ['Mi Browser', '; Android 16; Xiaomi 13T Pro Build/BP2A.250605.031.A3', 'accounts', ''], ['Mi Browser, a Redmi', '; Android 16; Redmi 14C Build/BP2A.250605.031.A3', 'accounts', ''],
        ]) {
            const {kit, fired} = load('Mozilla/5.0 (Linux' + os + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.7049.79 Mobile Safari/537.36');
            report(name + ' ' + type, await actions(kit, fired, type), expected);
        }
        for (const type of ['wifi', 'toString', undefined]) {
            const {kit, fired} = load(MACOS('13.2'));
            report('unknown pane: ' + type, [kit.utils.canOpenSetting(type), await settle(kit.setting(type), 50), fired], [false, 'rejected Error', []]);
        }

        // canOpenSetting(type) for every pane, and setting(type) with it: where it is `false` nothing is fired, where it is `true` one address.
        const OLD_MACOS = 'network display appearance battery datetime language accounts storage';
        const FIREFOX_WINDOWS = (version) => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:' + version + '.0) Gecko/20100101 Firefox/' + version + '.0';
        const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0';
        const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
        const IN_APP = (own, os = '14; SM-S921B') => 'Mozilla/5.0 (Linux; Android ' + os + ' Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 ' + own;
        const UC = (os) => 'Mozilla/5.0 (Linux; U; Android ' + os + ' Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.6312.80 UCBrowser/15.4.1.1417 Mobile Safari/537.36';
        const DOTNET = 'Mozilla/5.0 (Windows NT 6.2; WOW64; Trident/7.0; rv:11.0) like Gecko';
        const QT = 'Mozilla/5.0 (Windows NT 6.2; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) QtWebEngine/6.7.3 Chrome/118.0.5993.220 Safari/537.36';
        const EDGE = (version) => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/42.0.2311.135 Safari/537.36 Edge/' + version;
        const desktopHints = (platform, platformVersion, chromium = '128') => ({navigator: {userAgentData: {getHighEntropyValues: () => Promise.resolve({platform, platformVersion, mobile: false, brands: [{brand: 'Chromium', version: chromium}], fullVersionList: [{brand: 'Chromium', version: chromium + '.0.0.0'}], model: ''})}}});
        for (const [name, ua, options, expected] of [
            ['OnePlus 14', REDUCED, hints('14.0.0', 'CPH2585'), 'general'], ['OnePlus 16', REDUCED, hints('16.0.0', 'CPH2767'), 'general'], ['OnePlus 17', REDUCED, hints('17.0.0', 'CPH2767'), ''],
            ['Oppo 14', REDUCED, hints('14.0.0', 'CPH2505'), 'general'], ['Realme 16', REDUCED, hints('16.0.0', 'RMX5107'), 'general'], ['Oppo 17', REDUCED, hints('17.0.0', 'CPH2999'), 'general'], ['Realme 17', REDUCED, hints('17.0.0', 'RMX5107'), 'general'], ['Realme 18', REDUCED, hints('18.0.0', 'RMX5107'), ''],
            ['Vivo 14', REDUCED, hints('14.0.0', 'V2318'), 'general'], ['Vivo 15', REDUCED, hints('15.0.0', 'V2437'), 'general'], ['Vivo 16', REDUCED, hints('16.0.0', 'V2545'), 'language storage'], ['Vivo 17', REDUCED, hints('17.0.0', 'V2545'), ''],
            ['Xiaomi 14', REDUCED, hints('14.0.0', '2312DRA50I'), 'accounts'], ['Xiaomi 16', REDUCED, hints('16.0.0', '25098RA98I'), 'accounts'], ['Xiaomi 17', REDUCED, hints('17.0.0', '25098RA98I'), 'accounts'], ['Xiaomi 18', REDUCED, hints('18.0.0', '25098RA98I'), ''],
            ['Honor 14', REDUCED, hints('14.0.0', 'REA-NX9'), 'all'], ['Honor 15', REDUCED, hints('15.0.0', 'ELI-NX9'), 'all'], ['Honor 16', REDUCED, hints('16.0.0', 'LDY-AN00'), 'all'], ['Honor 17', REDUCED, hints('17.0.0', 'ELI-NX9'), ''],
            ['Pixel 14', REDUCED, hints('14.0.0', 'Pixel 8'), ''], ['Galaxy 17', REDUCED, hints('17.0.0', 'SM-S931B'), ''], ['moto 14', REDUCED, hints('14.0.0', 'motorola edge 50 fusion'), ''], ['no model, 14', REDUCED, hints('14.0.0', ''), ''],
            ['OnePlus 14, "Desktop site"', CHROME_DESKTOP_SITE, chromeDesktopSite('14.0.0', 'CPH2585'), 'general'], ['Vivo 16, "Desktop site"', CHROME_DESKTOP_SITE, chromeDesktopSite('16.0.0', 'V2545'), 'language storage'],
            ['Xiaomi 16, "Desktop site"', CHROME_DESKTOP_SITE, chromeDesktopSite('16.0.0', '25098RA98I'), 'accounts'], ['"Desktop site" without a shared worker', CHROME_DESKTOP_SITE, Object.assign({globals: {orientation: 0}}, replaced), ''],
            ['Android 13 Galaxy', phone('13; SM-S911B'), {}, 'all'], ['Firefox on Android 14', FIREFOX(14), {}, 'all'], ['iOS', UA.ios, {}, 'all'], ['macOS 13', MACOS('13.2'), {}, ''],
            // In-app browsers that let a settings address out, from the version that does.
            ['Facebook 592', IN_APP('[FB_IAB/FB4A;FBAV/592.0.0.0.50;]'), {}, 'all'], ['Facebook 593', IN_APP('[FB_IAB/FB4A;FBAV/593.0.0.0.77;]'), {}, ''], ['Facebook 593 on Android 13', IN_APP('[FB_IAB/FB4A;FBAV/593.0.0.0.77;]', '13; SM-S911B'), {}, 'all'],
            ['Facebook 593 on a Xiaomi', IN_APP('[FB_IAB/FB4A;FBAV/593.0.0.0.77;]', '16; 25098RA98I'), {}, 'accounts'], ['Messenger 559', IN_APP('[FB_IAB/Orca-Android;FBAV/559.0.0.1.1;]'), {}, 'all'], ['Messenger 560', IN_APP('[FB_IAB/Orca-Android;FBAV/560.0.0.1.1;]'), {}, ''],
            ['Instagram 460', IN_APP('Instagram 460.0.0.0.1 Android (34/14; 420dpi)'), {}, 'all'], ['Instagram 461', IN_APP('Instagram 461.0.0.0.1 Android (34/14; 420dpi)'), {}, ''], ['Threads 433', IN_APP('Barcelona 433.0.0.0.1 Android (34/14; 420dpi)'), {}, 'all'], ['Threads 434', IN_APP('Barcelona 434.0.0.0.1 Android (34/14; 420dpi)'), {}, ''],
            ['Baidu 15.89', IN_APP('baiduboxapp/15.89.5.10 (Baidu; P1 14)'), {}, 'all'], ['Baidu 15.90', IN_APP('baiduboxapp/15.90.0.10 (Baidu; P1 14)'), {}, ''], ['TikTok', IN_APP('musical_ly_2024707020 JsSdk/1.0'), {}, 'all'], ['TikTok for Asia', IN_APP('trill_460903 JsSdk/1.0 AppName/trill'), {}, 'all'], ['WeChat', IN_APP('MicroMessenger/8.0.50'), {}, 'all'],
            // KakaoTalk and UC Browser open what the makers close to other browsers, but for the two of Vivo 16.
            ['KakaoTalk on an Honor', IN_APP('KAKAOTALK/26.11.1 (INAPP)', '16; LDY-AN00'), {}, ''], ['KakaoTalk on an Oppo', IN_APP('KAKAOTALK/26.11.1 (INAPP)', '17; CPH2999'), {}, ''], ['KakaoTalk on a Xiaomi', IN_APP('KAKAOTALK/26.11.1 (INAPP)', '16; 25098RA98I'), {}, ''],
            ['KakaoTalk on a Vivo 16', IN_APP('KAKAOTALK/26.11.1 (INAPP)', '16; V2545'), {}, 'language storage'], ['KakaoTalk on Android 13', IN_APP('KAKAOTALK/26.11.1 (INAPP)', '13; SM-S911B'), {}, 'all'], ['UC Browser on an Honor', UC('15; en-US; ELI-NX9'), {}, ''], ['UC Browser on a Vivo 16', UC('16; en-US; V2545'), {}, 'language storage'], ['QQ Browser on an Honor', UC('15; zh-CN; ELI-NX9').replace('UCBrowser/15.4.1.1417', 'MQQBrowser/20.9'), {}, 'all'], ['Messenger 586 as Facebook', IN_APP('[FB_IAB/FB4A;FBAV/586.0.0.55.92;]'), {}, 'all'], ['LINE on an Honor', IN_APP('Line/26.20.0/IAB', '16; LDY-AN00'), {}, 'all'],
            // macOS by its version, then where the browser hides it by the system's fonts.
            ['macOS 10.9', MACOS('10.9.5'), {}, 'all'], ['macOS 10.9, Firefox', FIREFOX_MAC.replace('10.15', '10.9').replace(/162/g, '78'), {}, 'all'], ['macOS 14.5 with a UA of 10.9', MACOS('10.9.5'), desktopHints('macOS', '14.5.0'), ''], ['macOS 10.10', MACOS('10.10.5'), {}, 'appearance storage'], ['macOS 10.11', MACOS('10.11.6'), {}, OLD_MACOS], ['macOS 10.14', MACOS('10.14.6'), {}, OLD_MACOS],
            ['macOS 11 by its version', MACOS('11.6.2'), {}, 'network display appearance datetime language accounts storage'], ['macOS 12 by its version', MACOS('12.5.1'), {}, 'network display appearance datetime accounts storage'],
            ['macOS, no canvas', MACOS('10.15.7'), {}, ''], ['macOS, every text as wide', MACOS('10.15.7'), {draws: 'the same'}, ''], ['macOS, a canvas that refuses fonts', MACOS('10.15.7'), {draws: 'throws'}, ''], ['macOS, no context', MACOS('10.15.7'), {draws: 'none'}, ''], ['macOS, fonts hidden', MACOS('10.15.7'), {draws: 'macOS, fonts hidden'}, ''],
            ['macOS 10.15, Client Hints, no canvas', MAC_CHROME, desktopHints('macOS', '10.15.7'), OLD_MACOS], ['macOS 10.16 in the Client Hints', MAC_CHROME, {...desktopHints('macOS', '10.16.0'), draws: 'macOS 13'}, ''], ['macOS 10.15', MACOS('10.15.7'), {draws: 'macOS 10.15'}, OLD_MACOS],
            ['macOS 11', MACOS('10.15.7'), {draws: 'macOS 11'}, 'network display appearance datetime language accounts storage'], ['macOS 12', MACOS('10.15.7'), {draws: 'macOS 12'}, 'network display appearance datetime accounts storage'],
            ['macOS 13, hidden', MACOS('10.15.7'), {draws: 'macOS 13'}, ''], ['macOS 26, hidden', MACOS('10.15.7'), {draws: 'macOS 26'}, ''], ['macOS 15, Firefox', FIREFOX_MAC, {draws: 'macOS 15, Firefox'}, ''], ['macOS 12, Firefox', FIREFOX_MAC, {draws: 'macOS 12'}, 'network display appearance datetime accounts storage'],
            ['macOS 11, Firefox 86', FIREFOX_MAC.replace('10.15', '10.16').replace(/162/g, '86'), {draws: 'macOS 11'}, 'network display appearance datetime language accounts storage'],
            // Chrome 90 to 92 send `10_15_7` on every later macOS too, `10.15.7` from web-platform-kit 0.0.11 on: the fonts decide. From 93 on the hint does.
            ['macOS 12, Chrome 92', MAC_CHROME.replace('128', '92'), {...desktopHints('macOS', '10.15.7', '92'), draws: 'macOS 12'}, 'network display appearance datetime accounts storage'], ['macOS 10.15, Chrome 92', MAC_CHROME.replace('128', '92'), {...desktopHints('macOS', '10.15.7', '92'), draws: 'macOS 10.15'}, OLD_MACOS],
            ['macOS 10.15, Chrome 93, the fonts of 12', MAC_CHROME.replace('128', '93'), {...desktopHints('macOS', '10.15.7', '93'), draws: 'macOS 12'}, OLD_MACOS],
            ['macOS 12, Client Hints', MAC_CHROME, desktopHints('macOS', '12.5.1'), 'network display appearance datetime accounts storage'], ['macOS 26, Client Hints', MAC_CHROME, desktopHints('macOS', '26.3.0'), ''],
            // Windows by its fonts, by Client Hints, by the name of an old Edge.
            ['Windows, no canvas', UA.windows, {}, ''], ['Windows 10', UA.windows, {draws: 'Windows 10'}, 'accessibility'], ['Windows 11', UA.windows, {draws: 'Windows 11'}, ''], ['Windows 11, private window', UA.windows, {draws: 'Windows 11, private'}, ''],
            ['Windows without Sitka', UA.windows, {draws: 'Windows without Sitka'}, ''], ['Windows, every text as wide', UA.windows, {draws: 'the same'}, ''], ['Windows, a canvas that refuses fonts', UA.windows, {draws: 'throws'}, ''], ['Windows, no context', UA.windows, {draws: 'none'}, ''],
            ['Windows 10, Firefox', FIREFOX_WINDOWS(162), {draws: 'Windows 10'}, 'accessibility'], ['Windows 10, IE 11', 'Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko', {draws: 'Windows 10'}, 'accessibility'],
            ['Windows 11, Firefox 61', FIREFOX_WINDOWS(61), {draws: 'Windows 11, Firefox 61'}, ''], ['Windows 10, Firefox 61', FIREFOX_WINDOWS(61), {draws: 'Windows 10'}, 'accessibility'], ['Windows 7, Chrome 109', UA.windows.replace('128', '109'), desktopHints('Windows', '0.1.0', '109'), 'all'],
            ['Windows 10, Client Hints, no canvas', UA.windows, desktopHints('Windows', '10.0.0'), 'accessibility'], ['Windows 11, Client Hints, the fonts of 10', UA.windows, {...desktopHints('Windows', '15.0.0'), draws: 'Windows 10'}, ''],
            ['Windows 11, Chrome 94', UA.windows.replace('128', '94'), {...desktopHints('Windows', '10.0.0', '94'), draws: 'Windows 11'}, ''], ['Windows 10, Chrome 94', UA.windows.replace('128', '94'), {...desktopHints('Windows', '10.0.0', '94'), draws: 'Windows 10'}, 'accessibility'],
            ['Windows 10 1507, Client Hints', UA.windows, desktopHints('Windows', '1.0.0'), 'network accessibility'], ['Windows 10 1511, Client Hints', UA.windows, desktopHints('Windows', '2.0.0'), 'accessibility'],
            ['Windows 10 1507, Edge 12', EDGE('12.10240'), {}, 'network accessibility'], ['Windows 10 1511, Edge 13', EDGE('13.10586'), {}, 'accessibility'], ['Windows 10, Edge 18', EDGE('18.18363'), {}, 'accessibility'],
            ['Windows 8.1', 'Mozilla/5.0 (Windows NT 6.3; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0', {draws: 'Windows 10'}, 'all'],
            // Chrome 107 to 109 say Windows 10 on 7 to 8.1 too: on http the fonts tell 8.1.
            ['Windows 8.1, Chrome 109, http', UA.windows.replace('128', '109'), {draws: 'Windows 8.1'}, 'all'], ['Windows 8.1, Chrome 107, http', UA.windows.replace('128', '107'), {draws: 'Windows 8.1'}, 'all'], ['Windows 8.1, Chrome 109', UA.windows.replace('128', '109'), {...desktopHints('Windows', '0.3.0', '109'), draws: 'Windows 8.1'}, 'all'],
            ['Windows 10, Chrome 109, http', UA.windows.replace('128', '109'), {draws: 'Windows 10'}, 'accessibility'], ['Windows 11, Chrome 109, http', UA.windows.replace('128', '109'), {draws: 'Windows 11'}, ''], ['Windows, Chrome 109, http, no canvas', UA.windows.replace('128', '109'), {}, ''],
            // Programs that say an older Windows: .NET, Qt, CEF.
            ['.NET on Windows 11', DOTNET, {draws: 'Windows 11'}, ''], ['.NET on Windows 10', DOTNET, {draws: 'Windows 10'}, 'accessibility'], ['.NET on Windows 8.1', DOTNET, {draws: 'Windows 8.1'}, 'all'], ['IE 11 on Windows Server 2012', DOTNET, {draws: 'Windows without Sitka'}, 'all'],
            ['Qt 6.7 on Windows 11', QT, {...desktopHints('Windows', '15.0.0', '118'), draws: 'Windows 11'}, ''], ['Qt 6.7 on Windows 10', QT, {...desktopHints('Windows', '10.0.0', '118'), draws: 'Windows 10'}, 'accessibility'], ['Qt 6.7 on Windows 11, http', QT, {draws: 'Windows 11'}, ''],
            ['CEF 106 on Windows 10', QT.replace(/QtWebEngine.*Safari/, 'Chrome/106.0.0.0 Safari'), {...desktopHints('Windows', '0.2.0', '106'), draws: 'Windows 10'}, 'accessibility'], ['a Store app on Windows 11', EDGE('18.22000'), {}, ''],
            // `--user-agent` with the UA of another system or browser: Chromium 117 and later name Windows without its version.
            ['Chrome 140 with the UA of an iPhone on Windows', UA.ios, {...desktopHints('Windows', '', '140'), draws: 'Windows 11'}, ''], ['Chrome 117 with the UA of Firefox on Windows', FIREFOX_MAC, {...desktopHints('Windows', '', '117'), draws: 'Windows 11'}, ''],
            // A UA of `NT 10.0` on an older Windows, whose hints name it.
            ['Windows 7, Chrome 94', UA.windows.replace('128', '94'), desktopHints('Windows', '6.1.7601', '94'), 'all'], ['Windows 8.1, Chrome 93', UA.windows.replace('128', '93'), {...desktopHints('Windows', '6.3.9600', '93'), draws: 'Windows 8.1'}, 'all'], ['Windows 10, Chrome 94', UA.windows.replace('128', '94'), {...desktopHints('Windows', '10.0.0', '94'), draws: 'Windows 10'}, 'accessibility'],
            ['Windows 7, Chrome 144, http', UA.windows.replace('NT 10.0', 'NT 6.1').replace('128', '144'), {}, 'all'], ['Windows 95', 'Mozilla/4.0 (compatible; MSIE 5.0; Windows 95)', {}, 'all'],
            ['Chrome 140 with the UA of macOS on Windows', MAC_CHROME.replace('128', '140'), {...desktopHints('Windows', '', '140'), draws: 'Windows 11'}, ''], ['Chrome 109 with the UA of macOS on Windows', MAC_CHROME.replace('128', '109'), {...desktopHints('Windows', '', '109'), draws: 'Windows 11'}, 'all'],
            ['Windows 2000', 'Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.0)', {}, 'all'], ['Windows 98', 'Mozilla/4.0 (compatible; MSIE 6.0; Windows 98)', {}, 'all'], ['Windows, no version', 'Mozilla/5.0 (Win32; U; en) Gecko', {}, 'all'],
            // A UA of 10.16 (Firefox to 86) and Chromium from 129 on mean 11 at least, whatever the fonts look like.
            ['macOS 11.0, Firefox 86, the fonts of 10.15', FIREFOX_MAC.replace('10.15', '10.16').replace(/162/g, '86'), {draws: 'macOS 10.15'}, 'network display appearance datetime language accounts storage'],
            ['macOS 11.0, Chrome 138, http, the fonts of 10.15', MAC_CHROME.replace('128', '138'), {draws: 'macOS 10.15'}, 'network display appearance datetime language accounts storage'],
        ]) {
            const panes = await Promise.all(Object.values(load(ua, options).kit.SettingType).map(async (type) => {
                const {kit, fired} = load(ua, options);
                await new Promise((resolve) => setTimeout(resolve, 5));
                const open = kit.utils.canOpenSetting(type);
                const outcome = await settle(kit.setting(type), 600);
                return {type, open, wrong: open ? fired.filter((url) => !/^iframe /.test(url)).length !== (/DEVICE_INFO/.test(fired[1]) ? 2 : 1) : fired.length !== 0 || outcome !== 'rejected Error'};
            }));
            const closed = panes.filter((pane) => !pane.open).map((pane) => pane.type);
            report('closed panes, ' + name, [closed.length === 10 ? 'all' : closed.join(' '), panes.filter((pane) => pane.wrong)], [expected, []]);
        }
        // The fonts are measured for the panes that need the version alone, and never at import.
        for (const [name, ua, options, expected] of [
            ['Safari on macOS 26', MACOS('10.15.7'), {draws: 'macOS 26'}, 'network display appearance battery datetime language accounts storage'], ['macOS 10.14', MACOS('10.14.6'), {draws: 'macOS 10.15'}, ''],
            ['Chrome on macOS 26', MAC_CHROME, {...desktopHints('macOS', '26.3.0'), draws: 'macOS 26'}, ''], ['Firefox on Windows 11', FIREFOX_WINDOWS(162), {draws: 'Windows 11'}, 'accessibility'],
            ['Windows 8.1', 'Mozilla/5.0 (Windows NT 6.3; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0', {draws: 'Windows 10'}, ''], ['Android', REDUCED, {}, ''],
            ['Chrome 128 on http', UA.windows, {draws: 'Windows 10'}, 'accessibility'], ['Chrome 106 on http', UA.windows.replace('128', '106'), {draws: 'Windows 10'}, 'accessibility'], ['Chrome 110 on http', UA.windows.replace('128', '110'), {draws: 'Windows 10'}, 'accessibility'], ['Chrome 109 on http', UA.windows.replace('128', '109'), {draws: 'Windows 10'}, 'general network display appearance accessibility battery datetime language accounts storage'], ['Chrome 109 on https', UA.windows.replace('128', '109'), {...desktopHints('Windows', '10.0.0', '109'), draws: 'Windows 10'}, ''],
        ]) {
            const measured = [];
            for (const type of Object.values(load(ua, options).kit.SettingType)) {
                const {kit, canvases} = load(ua, options);
                await sleep(5);
                const early = canvases.length;
                kit.utils.canOpenSetting(type);
                kit.setting(type).catch(() => {});
                if (early > 0 || canvases.length > 1) measured.push(type + ' ' + early + ' ' + canvases.length);
                else if (canvases.length === 1) measured.push(type);
            }
            report('panes that measure the fonts, ' + name, measured.join(' '), expected);
        }
        // Firefox to 103 in a frame that is `display: none`: the canvas throws. Once the frame is shown, the closed panes are told.
        for (const [name, ua, draws, expected] of [
            ['macOS 10.15', FIREFOX_MAC.replace(/162/g, '103'), 'macOS 10.15', OLD_MACOS], ['Windows 10', FIREFOX_WINDOWS(103), 'Windows 10', 'accessibility'],
        ]) {
            const options = {draws: 'throws'};
            const {kit} = load(ua, options);
            const closed = () => Object.values(kit.SettingType).filter((type) => !kit.utils.canOpenSetting(type)).join(' ');
            const hidden = closed();
            options.draws = draws;
            report('closed panes, a hidden frame that is shown, ' + name, [hidden, closed()], ['', expected]);
        }
        // Their own question is open when the time runs out: it counts as opened. Baidu opens the pane without one.
        for (const [name, own, expected] of [
            ['Facebook', '[FB_IAB/FB4A;FBAV/593.0.0.0.77;]', 'resolved undefined'], ['Messenger', '[FB_IAB/Orca-Android;FBAV/586.0.0.55.92;]', 'resolved undefined'], ['Instagram', 'Instagram 461.0.0.0.1 Android (34/14)', 'resolved undefined'],
            ['Threads', 'Barcelona 460.0.0.49.74 Android (34/14)', 'resolved undefined'], ['UC Browser', 'UCBrowser/15.4.1.1417', 'resolved undefined'], ['QQ Browser', 'MQQBrowser/20.9', 'resolved undefined'], ['an app with the X5 web view', 'MQQBrowser/6.2 TBS/045738', 'rejected Error'], ['Baidu', 'baiduboxapp/15.90.0.10', 'rejected Error'], ['LINE', 'Line/14.8.0', 'rejected Error'],
        ]) {
            const {kit, fired} = load(IN_APP(own));
            report('setting(), no event, ' + name, [await settle(kit.setting('network'), 600), fired], [expected, [SETTINGS('WIFI_SETTINGS')]]);
        }
        // The storage screen of OnePlus, Oppo and Realme, then "About device". Where Chrome asks about the second address, that counts as opened.
        {
            const STORAGE = SETTINGS('INTERNAL_STORAGE_SETTINGS');
            const BOTH = [STORAGE, SETTINGS('DEVICE_INFO_SETTINGS')];
            const oppo = (chrome, rest = '') => phone('15; CPH2721').replace('Chrome/128.0.0.0', rest + 'Chrome/' + chrome);
            for (const [name, ua, expected] of [
                ['Chrome 124', oppo('124.0.6367.243'), ['rejected Error', BOTH]], ['Chrome 125', oppo('125.0.6422.165'), ['resolved undefined', BOTH]], ['Chrome 152', oppo('152.0.0.0'), ['resolved undefined', BOTH]],
                ['Samsung Internet 30', oppo('136.0.0.0', 'SamsungBrowser/30.0 '), ['resolved undefined', BOTH]],
                ['a web view', phone('15; CPH2721; wv').replace('Chrome/128.0.0.0', 'Version/4.0 Chrome/152.0.0.0'), ['rejected Error', BOTH]], ['LINE', phone('15; CPH2721; wv').replace('Chrome/128.0.0.0', 'Version/4.0 Chrome/152.0.0.0') + ' Line/26.20.0/IAB', ['rejected Error', BOTH]],
                ['HeyTap Browser', phone('15; CPH2721').replace('Chrome/128.0.0.0', 'Version/4.0 Chrome/135.0.7049.79') + ' HeyTapBrowser/45.10.2.1', ['rejected Error', BOTH]],
                ['UC Browser', UC('15; en-US; CPH2721'), ['resolved undefined', [STORAGE]]], ['another maker', phone('15; SM-S911B').replace('128', '152'), ['rejected Error', [STORAGE]]],
            ]) {
                const {kit, fired} = load(ua);
                report('storage of an Oppo, ' + name, [await settle(kit.setting('storage'), 600), fired], expected);
            }
        }
        {
            const {kit} = load(REDUCED, hints('16.0.0', '25098RA98I'));
            report('accounts before the hints are in', kit.utils.canOpenSetting('accounts'), true);
        }
        {
            const {kit, fired} = load(CHROME_DESKTOP_SITE, chromeDesktopSite('14.0.0', 'CPH2585'));
            report('storage of a OnePlus 14, "Desktop site"', await actions(kit, fired, 'storage'), ABOUT);
        }
        {
            // An answer that comes after `ready`, which waits for 1 s, counts too.
            const {kit} = load(CHROME_DESKTOP_SITE, chromeDesktopSite('16.0.0', '25098RA98I', 1100));
            await new Promise((resolve) => setTimeout(resolve, 1050));
            const waiting = kit.utils.canOpenSetting('accounts');
            await new Promise((resolve) => setTimeout(resolve, 100));
            report('accounts, the worker answers after 1.1 s', [waiting, kit.utils.canOpenSetting('accounts')], [true, false]);
        }
        {
            let asked = 0;
            const {kit} = load(REDUCED, {navigator: {userAgentData: {getHighEntropyValues: () => { asked++; return Promise.resolve({}); }}}});
            await new Promise((resolve) => setTimeout(resolve, 5));
            kit.utils.canOpenSetting('accounts');
            report('the Client Hints are asked for once', asked, 1);
        }
    }

    // telephone(): extensions, pauses and `#`.
    for (const [to, expected] of [
        ['+82 (0)2-1234.5678', 'tel:+820212345678'], ['02-1234-5678 ext. 12', 'tel:0212345678,12'], ['02-1234-5678 x12', 'tel:0212345678,12'], ['+82-2-1234-5678;ext=12', 'tel:+82212345678,12'],
        ['02-1234-5678 내선 12번', 'tel:0212345678,12'], ['02-1234-5678 (내선번호: 12)', 'tel:0212345678,12'], ['1588-0000,,1', 'tel:15880000,,1'], ['*#06#', 'tel:*%2306%23'], ['', 'tel:'],
    ]) {
        const {kit, fired} = load(UA.android);
        kit.telephone({to}).catch(() => {});
        report('telephone: ' + JSON.stringify(to), fired[0], expected);
    }

    // Half an emoji does not throw.
    {
        const {kit, fired} = load(UA.android);
        kit.message({to: '1', body: 'ok \uD83D'}).catch(() => {});
        kit.mail({subject: '\uDE00', body: '\uD83D\uDE00'}).catch(() => {});
        report('half an emoji', fired, ['sms:1?body=ok%20%EF%BF%BD', 'mailto:?subject=%EF%BF%BD&body=%F0%9F%98%80']);
    }

    // The same URL in a hidden iframe: never in Blink on Android, where it closes the "Leave Incognito mode?" prompt
    // and opens the app twice from a WebView, and never in Firefox for Android, where it opens the app twice or crashes the browser.
    {
        const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
        const cases = [
            ['Chrome 133', chrome, false],
            ['Chrome 28 (first with Blink)', 'Mozilla/5.0 (Linux; Android 4.2.2; Nexus 4 Build/JDQ39) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/28.0.1500.64 Mobile Safari/537.36', false],
            ['Chrome 27 (WebKit)', 'Mozilla/5.0 (Linux; Android 4.2.2; Nexus 4 Build/JDQ39) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/27.0.1453.90 Mobile Safari/537.36', true],
            ['Samsung Internet', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36', false],
            ['Android WebView', 'Mozilla/5.0 (Linux; Android 14; Pixel 2 Build/UE1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36', false],
            ['Firefox for Android', 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', false],
            ['Firefox for Android 68', 'Mozilla/5.0 (Android 10; Mobile; rv:68.0) Gecko/68.0 Firefox/68.0', false],
            ['Android 4.1 browser', 'Mozilla/5.0 (Linux; U; Android 4.1.2; en-us; GT-I9300 Build/JZO54K) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30', true],
            ['iOS Safari', UA.ios, true],
            ['Windows', UA.windows, true],
        ];

        for (const [name, ua, nudged] of cases) {
            const {kit, fired} = load(ua);
            const app = {scheme: 'kitcheck://x'};
            kit.app({android: Object.assign({allowIntent: false}, app), ios: app, windows: app}).catch(() => {});
            report('nudge iframe: ' + name, fired, nudged ? ['kitcheck://x', 'iframe kitcheck://x'] : ['kitcheck://x']);
        }

        const {kit, fired} = load(chrome);
        kit.app({android: {scheme: 'kitcheck://x', packageName: 'com.example.kitcheck'}}).catch(() => {});
        report('nudge iframe: intent', fired.length, 1);
    }

    // Safari on macOS opens an app from the iframe alone: it asks once, and nothing covers or replaces the page where the app is missing.
    // At the end of the time a second iframe tells whether the question is still open.
    {
        const CSP = {SecurityPolicyViolationEvent: function () {}};
        const start = (options = {}, ua = MACOS('10.15.7')) => {
            const env = load(ua, {globals: CSP, ...options});
            const seen = [];
            const settled = run((onAttempt) => env.kit.app({macos: {scheme: 'myapp://x', fallback: () => seen.push('fallback'), timeout: 200}, onAttempt})).then((result) => { seen.push(result.by || result.code); });
            return {...env, seen, settled};
        };
        const missing = start();
        await settle(missing.settled, 400);
        report('macOS Safari, app missing', [missing.fired, missing.seen, missing.removed.sort()], [['iframe myapp://x', 'probe'], ['fallback', 'fallback'], ['myapp://x', 'probe']]);

        const asked = start({asking: true});
        await sleep(80);
        const open = [asked.fired.slice(), asked.seen.slice(), asked.removed.slice()];
        asked.emit('blur');
        asked.emit('focus');
        await settle(asked.settled, 400);
        report('macOS Safari, question open', [open, asked.seen], [[['iframe myapp://x', 'probe'], [], []], ['scheme']]);

        const early = start();
        early.emit('blur');
        await sleep(80);
        const quiet = [early.fired.slice(), early.seen.slice()];
        early.emit('focus');
        await settle(early.settled, 400);
        report('macOS Safari to 14, the question takes the focus', [quiet, early.seen], [[['iframe myapp://x'], []], ['scheme']]);

        // Allow: the page loses its focus to the app, and what waited loads before the user is back.
        const allowed = start({asking: true});
        await sleep(80);
        allowed.emit('blur');
        allowed.load();
        await sleep(20);
        const away = allowed.seen.slice();
        allowed.emit('focus');
        await settle(allowed.settled, 400);
        report('macOS Safari, question answered with Allow', [away, allowed.seen], [[], ['scheme']]);

        // A web page after the app goes by the page itself.
        const web = load(MACOS('10.15.7'), {globals: CSP});
        const {by} = await run((onAttempt) => web.kit.app({macos: {scheme: 'myapp://x', fallback: 'https://example.com/get', timeout: 200}, onAttempt}));
        report('macOS Safari, a web page as fallback', [web.fired, by], [['iframe myapp://x', 'probe', 'https://example.com/get'], 'fallback']);

        const padded = load(MACOS('10.15.7'), {globals: CSP});
        const launched = padded.kit.app({macos: {scheme: ' MyApp://x', timeout: 200}});
        padded.emit('securitypolicyviolation', {violatedDirective: "frame-src 'self'", blockedURI: 'myapp://'});
        await settle(launched, 400);
        report('macOS Safari, blocked, a blank before the scheme', padded.fired, ['iframe  MyApp://x', ' MyApp://x']);

        // The page's own policy keeps the scheme out of an iframe: the address is opened by the page itself, once.
        for (const [name, detail, expected] of [
            ['blocked, Safari 27', {violatedDirective: 'frame-src', blockedURI: 'null', disposition: 'enforce'}, ['iframe myapp://x', 'myapp://x']],
            ['blocked, Safari 11', {violatedDirective: "frame-src 'self'", blockedURI: 'myapp://'}, ['iframe myapp://x', 'myapp://x']],
            ['blocked by default-src', {violatedDirective: "default-src 'self'", blockedURI: 'myapp'}, ['iframe myapp://x', 'myapp://x']],
            ['only reported', {violatedDirective: 'frame-src', blockedURI: 'null', disposition: 'report'}, ['iframe myapp://x', 'probe']],
            ['another frame', {violatedDirective: 'frame-src', blockedURI: 'https://ads.example'}, ['iframe myapp://x', 'probe']],
            ['an image', {violatedDirective: 'img-src', blockedURI: 'null'}, ['iframe myapp://x', 'probe']],
        ]) {
            const env = start();
            env.emit('securitypolicyviolation', detail);
            env.emit('securitypolicyviolation', detail);
            await settle(env.settled, 400);
            report('macOS Safari, ' + name, [env.fired, env.seen], [expected, ['fallback', 'fallback']]);
        }

        // Safari before 15 does not tell a policy that only reports: the page opens the address only when no question has taken the focus.
        const reported = start();
        reported.emit('securitypolicyviolation', {violatedDirective: "frame-src 'self'", blockedURI: 'myapp://'});
        const waiting = reported.fired.slice();
        reported.emit('blur');
        await sleep(80);
        reported.emit('focus');
        await settle(reported.settled, 400);
        report('macOS Safari 11, only reported, question open', [waiting, reported.fired, reported.seen], [['iframe myapp://x'], ['iframe myapp://x'], ['scheme']]);

        const trusted = start({asking: true, trustedTypes: true});
        await sleep(80);
        const held = [trusted.fired.slice(), trusted.seen.slice()];
        trusted.emit('blur');
        trusted.emit('focus');
        await settle(trusted.settled, 400);
        report('macOS Safari, Trusted Types, question open', [held, trusted.seen], [[['iframe myapp://x', 'probe'], []], ['scheme']]);

        // A question in a frame of the same origin gives `blur` and `focus` to the frame alone.
        const framed = start({asking: true, frame: true});
        await sleep(80);
        const before = framed.seen.slice();
        framed.emitInner('blur');
        framed.emitInner('focus');
        await settle(framed.settled, 400);
        report('macOS Safari, in a frame of the same origin', [before, framed.seen], [[], ['scheme']]);

        // Before there is a body the page itself opens the address.
        const early_ = load(MACOS('10.15.7'), {globals: CSP});
        early_.head(true);
        early_.kit.app({macos: {scheme: 'myapp://x', timeout: 200}}).catch(() => {});
        early_.head(false);
        report('macOS Safari, a script in <head>', early_.fired, ['myapp://x']);

        // What is not an app address never goes into the iframe alone.
        for (const url of ['/get', '//example.com/get', 'get.html', 'https://example.com/get']) {
            const env = load(MACOS('10.15.7'), {globals: CSP});
            env.kit.app({macos: {scheme: url, timeout: 200}}).catch(() => {});
            report('macOS Safari, opened by the page: ' + url, env.fired[0], url);
        }

        const phone = load(UA.ios, {globals: CSP});
        phone.kit.app({ios: {scheme: 'myapp://x', timeout: 200}}).catch(() => {});
        report('iOS Safari keeps both ways', phone.fired, ['myapp://x', 'iframe myapp://x']);

        const old = start({globals: {}});
        await settle(old.settled, 400);
        report('macOS Safari 9', [old.fired, old.seen], [['myapp://x', 'iframe myapp://x'], ['fallback', 'fallback']]);
        const chrome = start({}, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');
        await settle(chrome.settled, 400);
        report('macOS Chrome', [chrome.fired, chrome.seen], [['myapp://x', 'iframe myapp://x'], ['fallback', 'fallback']]);
    }

    // Safari on iOS: a question, or the alert about an unknown address, takes the focus and leaves the page visible. The time stops, and starts anew once it is answered.
    for (const [name, ua, answer, expected] of [
        ['Safari, closed', UA.ios, null, [[], ['fallback', 'fallback']]],
        ['Safari, opened', UA.ios, 'hidden', [[], ['scheme']]],
        ['Chrome', IOS('17.5', 'CriOS/128.0.0.0 Mobile/15E148 Safari/604.1'), null, [['fallback', 'fallback'], ['fallback', 'fallback']]],
    ]) {
        const env = load(ua);
        const seen = [];
        const settled = run((onAttempt) => env.kit.app({ios: {scheme: 'myapp://x', fallback: () => seen.push('fallback'), timeout: 300}, onAttempt})).then((result) => { seen.push(result.by || result.code); });
        env.emit('blur');
        await sleep(100);
        const open = seen.slice();
        env.emit('focus');
        if (answer !== null) {
            await sleep(15);
            env.hide(true);
            await sleep(60);
            env.hide(false);
        }
        await settle(settled, 400);
        report('iOS question, ' + name, [open, seen], expected);
    }

    // The focus going to a frame inside the page asks nothing: the time runs on. In a frame of the same origin the question tells the frame alone.
    {
        const start = (options) => {
            const env = load(UA.ios, options);
            const seen = [];
            const settled = run((onAttempt) => env.kit.app({ios: {scheme: 'myapp://x', fallback: () => seen.push('fallback'), timeout: 300}, onAttempt})).then((result) => { seen.push(result.by || result.code); });
            return {...env, seen, settled};
        };
        const video = start();
        video.emit('blur');
        video.emit('focus');
        video.activate('IFRAME');
        video.emit('blur');
        report('iOS, a tap into a frame of the page', [await settle(video.settled, 200), video.seen], ['resolved undefined', ['fallback', 'fallback']]);

        const framed = start({frame: true});
        framed.emitInner('blur');
        await sleep(100);
        const open = framed.seen.slice();
        framed.emitInner('focus');
        await settle(framed.settled, 400);
        report('iOS question, in a frame of the same origin', [open, framed.seen], [[], ['fallback', 'fallback']]);

        const outside = start({frame: true});
        outside.emitInner('blur');
        outside.activate('BODY');
        outside.emit('focus');
        report('iOS, a tap outside the frame of the kit', await settle(outside.settled, 200), 'resolved undefined');
    }

    // A page that calls the kit from a click handler on the whole document hears the kit's click on its own link: that starts nothing more.
    for (const [name, ua, navigator, call, expected] of [
        ['app(), a universal link', UA.ios, {}, (kit) => kit.app({ios: {universal: 'https://foo.com/x', timeout: 300}}), ['https://foo.com/x']],
        ['app(), onAttempt that calls app()', UA.ios, {}, (kit) => kit.app({ios: {scheme: 'a://x', timeout: 300}, onAttempt: () => { kit.app({ios: {scheme: 'b://x', timeout: 300}}).catch(() => {}); }}), ['a://x', 'iframe a://x']],
        ['map(), the page of Google Maps', CHROME(60), {}, (kit) => kit.map({query: 'x'}), ['geo:0,0?q=x', 'https://www.google.com/maps/search/?api=1&query=x']],
        ['setting()', CHROME(60), {}, (kit) => kit.setting('storage'), ['intent:#Intent;action=android.settings.INTERNAL_STORAGE_SETTINGS;end']],
    ]) {
        const env = load(ua, {navigator});
        const calls = [];
        env.listen('click', () => { if (calls.length < 9) { calls.push(call(env.kit)); calls[calls.length - 1].catch(() => {}); } });
        env.emit('click');
        const outcomes = await Promise.all(calls.map((one) => settle(one, 400)));
        await sleep(400);
        report('a click handler on the whole page: ' + name, [env.fired, calls.length < 9, outcomes.every((one) => one === outcomes[0] && one !== 'pending'), env.heard()], [expected, true, true, ['click 1']]);
    }

    // The function fallback may open another app itself; until it is done, another tap is a new call as well.
    {
        const one = (name, more) => ({ios: {scheme: name + '://x', timeout: 200, ...more}});
        const fired = (env) => env.fired.filter((url) => !/^iframe/.test(url));

        for (const [name, fallback, expected] of [
            ['returned', (env) => () => env.kit.app(one('b')), 'rejected all-failed'],
            ['awaited later', (env) => async () => { await sleep(5); await env.kit.app(one('b')); }, 'rejected all-failed'],
            ['not returned', (env) => () => { env.kit.app(one('b')).catch(() => {}); }, 'resolved "fallback"'],
        ]) {
            const env = load(UA.ios);
            const outcome = await settle(env.kit.app(one('a', {fallback: fallback(env)})), 400);
            await sleep(30);
            const later = env.kit.app(one('c'));
            report('app() inside its fallback, ' + name, [outcome, await settle(later, 400), fired(env)], [expected, 'rejected all-failed', ['a://x', 'b://x', 'c://x']]);
        }

        // The other app opens: that is the outcome of the fallback.
        const env = load(UA.ios);
        const outer = env.kit.app(one('a', {fallback: () => env.kit.app(one('b'))}));
        await sleep(30);
        env.hide(true); env.hide(false);
        report('app() inside its fallback, the other app is there', [await settle(outer, 100), fired(env)], ['resolved "fallback"', ['a://x', 'b://x']]);

        // The function as the first candidate, and the promise shared again once it has failed.
        for (const [name, options] of [['the only app candidate missing', {}], ['after a scheme', {scheme: 'a://x'}]]) {
            const env = load(UA.windows);
            let fail;
            const waiting = env.kit.app({windows: {timeout: 200, ...options, fallback: () => new Promise((resolve, reject) => { fail = reject; }), productId: '9WZDNCRFJ3TJ', allowAppStore: true}});
            await sleep(40);
            const meanwhile = env.kit.app({windows: {scheme: 'b://x', timeout: 50}});
            const fresh = meanwhile !== waiting;
            await settle(meanwhile, 100);
            // Another call is on its way when the fallback fails.
            const beside = env.kit.app({windows: {scheme: 'b://x', timeout: 50}});
            fail();
            await settle(beside, 100);
            const store = env.kit.app({windows: {scheme: 'c://x', timeout: 50}}) === waiting;
            report('app() while the fallback runs, ' + name, [fresh, store, await settle(waiting, 400), env.kit.app({windows: {scheme: 'd://x', timeout: 50}}) !== waiting], [true, true, 'rejected all-failed', true]);
        }

        const twice = load(UA.ios);
        const first = twice.kit.app(one('a'));
        report('a second app() while the first is pending', [twice.kit.app(one('b')) === first, await settle(first, 200)], [true, 'rejected all-failed']);
    }

    // The page cancels the kit's click on its link and opens the app in its own way: that is a launch of its own, once.
    for (const [name, call, expected] of [
        ['app()', (kit) => kit.app({ios: {scheme: 'b://x', timeout: 200}}), ['b://x', 'iframe b://x']],
        ['telephone()', (kit) => kit.telephone({to: '1'}), ['tel:1', 'iframe tel:1']],
        ['app(), another link each time', (kit) => kit.app({ios: {universal: 'https://foo.com/x?' + Math.random(), timeout: 200}}), []],
    ]) for (const when of ['before its call', 'after its call']) {
        const env = load(UA.ios);
        const calls = [];
        env.listen('click', (event) => {
            if (when === 'before its call') event.preventDefault();
            if (calls.length < 9) { calls.push(call(env.kit)); calls[calls.length - 1].catch(() => {}); }
            event.preventDefault();
        });
        const outer = env.kit.app({ios: {universal: 'https://foo.com/x', timeout: 200}});
        report('a link that the page takes over ' + when + ': ' + name, [await settle(outer, 400), await settle(calls[0], 400), calls.length < 3, env.fired], ['rejected all-failed', 'rejected all-failed', true, expected]);
    }

    // Two handlers of the page do so on one click: one launch, whichever cancels it and when.
    for (const when of ['before its call', 'after its call', 'only the last, after both calls']) {
        const env = load(UA.ios);
        const calls = [];
        for (const last of [false, true]) env.listen('click', (event) => {
            if (event.target.tag !== 'a') return;
            if (when === 'before its call') event.preventDefault();
            calls.push(env.kit.app({ios: {scheme: 'b://x', timeout: 200}}));
            if (when === 'after its call' || last) event.preventDefault();
        });
        const outer = env.kit.app({ios: {universal: 'https://foo.com/x', timeout: 200}});
        report('two handlers take a link over, cancelled ' + when, [await settle(outer, 400), await settle(calls[0], 400), await settle(calls[1], 400), calls.length, env.fired], ['rejected all-failed', 'rejected all-failed', 'rejected all-failed', 2, ['b://x', 'iframe b://x']]);
    }

    // Several calls on one such click: each is started when the page cancels it, none when it does not.
    for (const cancelled of [true, false]) {
        const env = load(UA.ios);
        const calls = [];
        env.listen('click', (event) => {
            if (event.target.tag !== 'a') return;
            calls.push(env.kit.telephone({to: '1'}), env.kit.app({ios: {scheme: 'b://x', timeout: 200}}), env.kit.app({ios: {scheme: 'c://x', timeout: 200}}));
            calls.forEach((made) => made.catch(() => {}));
            if (cancelled) event.preventDefault();
        });
        const outer = env.kit.app({ios: {universal: 'https://foo.com/x', timeout: 200}});
        report('three calls on a link, ' + (cancelled ? 'cancelled' : 'not cancelled'), [await settle(outer, 400), await settle(calls[0], 600), await settle(calls[1], 400), await settle(calls[2], 400), env.fired], ['rejected all-failed', 'rejected all-failed', 'rejected all-failed', 'rejected all-failed', cancelled ? ['tel:1', 'iframe tel:1', 'b://x', 'iframe b://x'] : ['https://foo.com/x']]);
    }

    // The link of a later candidate, here the page behind the scheme.
    for (const when of ['before its call', 'after its call']) {
        for (const [name, call, expected] of [
            ['telephone()', (kit) => kit.telephone({to: '1'}), ['resolved "fallback"', 'rejected all-failed', 1, ['a://x', 'iframe a://x', 'tel:1', 'iframe tel:1']]],
            ['app()', (kit) => kit.app({ios: {scheme: 'b://x', timeout: 200}}), ['resolved "fallback"', 'rejected all-failed', 1, ['a://x', 'iframe a://x', 'b://x', 'iframe b://x']]],
            ['the same app()', (kit) => kit.app({ios: {scheme: 'a://x', timeout: 200, fallback: 'https://foo.com/get'}}), ['resolved "fallback"', 'resolved "fallback"', 2, ['a://x', 'iframe a://x', 'a://x', 'iframe a://x']]],
        ]) {
            const env = load(UA.ios);
            const calls = [];
            env.listen('click', (event) => {
                if (event.target.tag !== 'a') return;
                if (when === 'before its call') event.preventDefault();
                if (calls.push(null) < 9) calls[calls.length - 1] = call(env.kit);
                event.preventDefault();
            });
            const outer = env.kit.app({ios: {scheme: 'a://x', timeout: 200, fallback: 'https://foo.com/get'}});
            report('the link of a later candidate is taken over ' + when + ': ' + name, [await settle(outer, 400), await settle(calls[0], 500), calls.length, env.fired], expected);
        }
    }

    // Every link of a launch is taken over, always with the same call: the page's launch starts once, and through its own function if it has wrapped app().
    {
        const env = load(UA.ios);
        const app = env.kit.app;
        let wrapped = 0;
        let launches = 0;
        env.kit.app = (options) => { wrapped++; return app(options); };
        const open = () => env.kit.app({ios: {universal: 'https://foo.com/u', scheme: 'a://x', timeout: 200, fallback: 'https://foo.com/get'}, onAttempt: (attempt) => { if (attempt.index === 0) launches++; }});
        const calls = [];
        env.listen('click', (event) => { if (event.target.tag === 'a' && calls.length < 9) { calls.push(open()); event.preventDefault(); } });
        const outer = open();
        const results = [await settle(outer, 900), await settle(calls[0], 900)];
        report('every link of a launch is taken over', [results, wrapped - calls.length, launches], [['resolved "fallback"', 'resolved "fallback"'], 1, 2]);
    }

    // What the page opens in the link's place has a fallback that leads back to such a link.
    for (const [name, returned] of [['returned', true], ['not returned', false]]) {
        const env = load(UA.ios);
        let calls = 0;
        const other = () => env.kit.app({ios: {universal: 'https://foo.com/y', timeout: 200}});
        env.listen('click', (event) => {
            if (event.target.tag !== 'a') return;
            event.preventDefault();
            if (++calls < 9) env.kit.app({ios: {scheme: 'b://x', timeout: 200, fallback: () => { const next = other(); return returned ? next : undefined; }}}).catch(() => {});
        });
        report('a link that the page takes over, with a fallback that leads back, ' + name, [await settle(other(), 400), await sleep(150), calls, env.fired], ['rejected all-failed', undefined, 2, ['b://x', 'iframe b://x']]);
    }

    // The function fallback clicks a link of the page, and the page calls app() for every click.
    for (const [name, late] of [['at once', false], ['later', true]]) {
        const env = load(UA.ios);
        const calls = [];
        const open = () => env.kit.app({ios: {scheme: 'a://x', timeout: 200, fallback: async () => { if (late) await sleep(5); env.click(); }}});
        env.listen('click', () => { if (calls.length < 9) calls.push(open()); });
        env.emit('click');
        await sleep(150);
        report('a fallback that clicks a link, ' + name, [calls.length, calls[1] === calls[0], await settle(calls[0], 100), env.fired], [2, true, 'resolved "fallback"', ['a://x', 'iframe a://x']]);
    }

    // A click made by a script runs the function at once, and the function calls app(): not the fallback's own click.
    {
        const env = load(UA.ios);
        let got;
        env.listen('click', () => { got = env.kit.app({ios: {fallback: () => env.kit.app({ios: {scheme: 'b://x', timeout: 200}})}}); });
        env.click();
        report('app() in a fallback that a click by a script runs', [await settle(got, 400), await settle(env.kit.app({ios: {scheme: 'c://x', timeout: 200}}), 400), env.fired], ['rejected all-failed', 'rejected all-failed', ['b://x', 'iframe b://x', 'c://x', 'iframe c://x']]);
    }

    // The function is the only candidate, or the last of two apps that do not wait for each other.
    {
        const alone = load(UA.windows);
        let calls = 0;
        const open = () => { calls++; return alone.kit.app({windows: {fallback: () => { if (calls < 9) alone.click(); }}}); };
        alone.listen('click', open);
        report('a fallback that clicks a link, the only candidate', [await settle(open(), 100), calls], ['resolved "fallback"', 2]);

        const env = load(UA.ios);
        let taps = 0;
        const both = () => env.kit.app({ios: {scheme: 'a://x', timeout: 200, fallback: () => { env.kit.app({ios: {scheme: 'b://x', timeout: 200, fallback: () => env.click()}}); }}});
        env.listen('click', () => { if (++taps < 9) both(); });
        env.emit('click');
        await sleep(250);
        report('a fallback that clicks a link, two apps', [taps, env.fired], [2, ['a://x', 'iframe a://x', 'b://x', 'iframe b://x']]);

        // The user presses "try again" in a dialog that the fallback waits for.
        const dialog = load(UA.ios);
        const again = () => dialog.kit.app({ios: {scheme: 'a://x', timeout: 200}});
        const waiting = dialog.kit.app({ios: {scheme: 'a://x', timeout: 200, fallback: () => new Promise((resolve, reject) => { dialog.listen('click', () => again().then(resolve, reject)); })}});
        await sleep(40);
        dialog.emit('click');
        report('a fallback that waits for another try', [await settle(waiting, 400), dialog.fired], ['rejected all-failed', ['a://x', 'iframe a://x', 'a://x', 'iframe a://x']]);
    }

    // With getInstalledRelatedApps in between too, a handler of the page starts nothing while map() clicks its link.
    {
        let asked = 0;
        const navigator = {...INACTIVE, getInstalledRelatedApps: () => { asked++; return Promise.resolve([]); }};
        const options = {android: {packageName: 'com.foo', scheme: 'a://x', allowIntent: false, timeout: 200, fallback: 'https://foo.com/get'}};
        const env = load(CHROME(128), {navigator, manifest: true});
        const calls = [];
        env.listen('click', () => { if (calls.length < 9) { calls.push(env.kit.app(options)); calls[calls.length - 1].catch(() => {}); } });
        await settle(env.kit.map({query: 'x'}), 400);
        await sleep(60);
        report('a click handler on the whole page: map(), then app() with detection', [calls.length, asked, env.fired], [1, 0, ['geo:0,0?q=x', 'https://www.google.com/maps/search/?api=1&query=x']]);

        // The page takes every link over: its own launch starts only when the click is long over, and is still the last one.
        const over = load(CHROME(128), {navigator, manifest: true});
        let taken = 0;
        over.listen('click', (event) => { if (event.target.tag === 'a' && ++taken < 9) { event.preventDefault(); over.kit.app(options).catch(() => {}); } });
        const outcome = await settle(over.kit.app(options), 600);
        await sleep(300);
        report('a link that the page takes over, with detection', [outcome, taken, asked, over.fired], ['resolved "fallback"', 2, 2, ['a://x', 'a://x']]);
    }

    // What setting() says.
    {
        const env = load(CHROME(60));
        const message = await env.kit.setting('network').then(() => 'opened', (error) => error.message);
        report('setting(), the message', message, 'Failed to open the "network" settings pane.\n\nAttempted URLs:\nintent:#Intent;action=android.settings.WIFI_SETTINGS;end');
        const two = await load(CHROME(124).replace('14; Pixel 8', '15; CPH2721')).kit.setting('storage').then(() => 'opened', (error) => error.message);
        report('setting(), the message with two addresses', two.split('Attempted URLs:\n')[1], 'intent:#Intent;action=android.settings.INTERNAL_STORAGE_SETTINGS;end\n\u2193\nintent:#Intent;action=android.settings.DEVICE_INFO_SETTINGS;end');
        const tried = await env.kit.app({android: {scheme: 'a://x', packageName: 'com.a', allowAppStore: false, allowWebStore: false}}).then(() => 'opened', (error) => error.message);
        report('app(), the message with two addresses', tried, 'Failed to open the application. 2 candidate(s) attempted (intent \u2b62 scheme). Read error.attempted for the URLs.');
        // Accessibility gets the address of 13 where the hints name it.
        for (const [version, expected] of [['12.6.0', 'com.apple.preference.universalaccess'], ['13.0.0', 'com.apple.Accessibility-Settings.extension']]) {
            const mac = load(MACOS('10.15.7').replace('Version/14.0', 'Chrome/128.0.0.0'), {navigator: {userAgentData: {getHighEntropyValues: () => Promise.resolve({platform: 'macOS', platformVersion: version, mobile: false, brands: [], fullVersionList: [], model: ''})}}});
            await sleep(5);
            mac.kit.setting('accessibility').catch(() => {});
            report('accessibility on macOS ' + version + ', Client Hints', mac.fired[0], 'x-apple.systempreferences:' + expected);
        }
    }

    // A handler of the page that calls setting() on the kit's own click gets the launch that clicked, with its error.
    {
        const env = load(CHROME(60));
        const heard = [];
        env.listen('click', () => { if (heard.length < 9) heard.push(settle(env.kit.setting('network'), 400)); });
        const outcome = await settle(env.kit.app({android: {scheme: 'a://x', fallback: 'b://x', timeout: 200}}), 400);
        report('setting() from the click of an app() that fails', [outcome, heard.length, await heard[0], env.fired], ['rejected all-failed', 2, 'rejected all-failed', ['intent://x#Intent;scheme=a;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end', 'a://x', 'b://x']]);
    }

    // A universal link never goes through the hidden iframe, whatever its address.
    for (const url of ['https://foo.com/u', 'a://x']) {
        const env = load(UA.ios);
        report('a universal link that is ' + url, [await settle(env.kit.app({ios: {universal: url, timeout: 200}}), 400), env.fired], ['rejected all-failed', [url]]);
    }

    // A web address or a path is opened by the page alone: the hidden iframe would fetch it a second time.
    for (const [os, ua] of [['ios', UA.ios], ['macos', MACOS('10.15.7')], ['macos', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0'], ['windows', UA.windows], ['android', 'Mozilla/5.0 (Linux; U; Android 4.1.2; en-us; GT-I9100) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30']]) {
        for (const [url, framed] of [['https://foo.com/x', false], ['HTTP://foo.com/x', false], ['/x', false], ['//foo.com/x', false], ['?x=a://b', false], ['a://x', true], ['a:x', true]]) {
            const env = load(ua, {globals: {SecurityPolicyViolationEvent: function () {}}});
            const outcome = await settle(env.kit.app({[os]: {scheme: url, allowIntent: false, timeout: 200}}), 400);
            const alone = framed && os === 'macos' && /Safari/.test(ua);
            report('a scheme that is ' + url + ', ' + ua.slice(13, 45), [outcome, env.fired], ['rejected all-failed', alone ? ['iframe ' + url, 'probe'] : framed ? [url, 'iframe ' + url] : [url]]);
        }
        // URL parsers drop blanks before the address and line breaks in it, so an app is still an app.
        for (const url of [' a://x', '\n\ta\n://x']) {
            const env = load(ua, {globals: {SecurityPolicyViolationEvent: function () {}}});
            const outcome = await settle(env.kit.app({[os]: {scheme: url, allowIntent: false, timeout: 200}}), 400);
            report('a scheme behind blanks, ' + ua.slice(13, 45), [outcome, env.fired], ['rejected all-failed', os === 'macos' && /Safari/.test(ua) ? ['iframe ' + url, 'probe'] : [url, 'iframe ' + url]]);
        }
        const env = load(ua);
        report('a fallback that is a path, ' + ua.slice(13, 45), [await settle(env.kit.app({[os]: {fallback: '/get', timeout: 200}}), 400), env.fired], ['rejected all-failed', ['/get']]);
    }

    // A script in <head> runs before there is a body, and in a page opened in the background without the focus.
    for (const [name, ua, call, expected] of [
        ['a scheme, Android', CHROME(128), (kit) => kit.app({android: {scheme: 'a://x', allowIntent: false, timeout: 200}}), ['a://x']],
        ['a scheme, iOS', UA.ios, (kit) => kit.app({ios: {scheme: 'a://x', timeout: 200}}), ['a://x']],
        ['a universal link', UA.ios, (kit) => kit.app({ios: {universal: 'https://foo.com/x', timeout: 200}}), ['https://foo.com/x']],
        ['the page after a scheme', UA.windows, (kit) => kit.app({windows: {scheme: 'a://x', fallback: 'https://foo.com/', timeout: 200}}), ['a://x', 'https://foo.com/']],
        ['telephone()', UA.ios, (kit) => kit.telephone({to: '1'}), ['tel:1']],
    ]) {
        for (const focused of [true, false]) {
            const env = load(ua, {focused});
            env.head(true);
            const pending = call(env.kit);
            const early = await settle(pending, 5);
            const outcome = await settle(pending, 400);
            report('before the body, ' + (focused ? 'with' : 'without') + ' the focus: ' + name, [early, env.fired, outcome, env.heard()], ['pending', expected, expected.length > 1 ? 'resolved "fallback"' : 'rejected all-failed', []]);
        }
    }

    // One user gesture opens one file input: Firefox, Safari and Chromium from 150 give the others no picker, and tell none. They end with the first.
    {
        const FIREFOX = (version, android) => 'Mozilla/5.0 (' + (android ? 'Android 14; Mobile' : 'Windows NT 10.0') + '; rv:' + version + '.0) Gecko/' + (android ? version + '.0' : '20100101') + ' Firefox/' + version + '.0';
        const choose = (input, name) => { input.files = {length: 1, 0: {name}}; input.value = name; input.onchange(); };
        const file = (name) => 'resolved [{"name":"' + name + '"}]';

        for (const [name, ua, navigator, dropped] of [
            ['Firefox 91', FIREFOX(91), {}, true], ['Firefox 162, Android', FIREFOX(162, true), {}, true], ['Safari 16.4', MACOS('10.15.7'), INACTIVE, true], ['Safari, iOS 17.5', UA.ios, INACTIVE, true],
            ['Chrome 150', CHROME(150), {}, true], ['Chrome 149', CHROME(149), {}, false], ['Chrome 113', CHROME(113), {}, false],
        ]) {
            for (const chosen of [false, true]) {
                const env = load(ua, {navigator, onePicker: dropped});
                const calls = [env.kit.filepicker(), env.kit.filepicker({directory: true}), env.kit.filepicker()];
                const waiting = [await settle(calls[0], 20), await settle(calls[1], 20), await settle(calls[2], 20)];
                if (chosen) choose(env.inputs[0], 'f.txt'); else env.inputs[0].emit('cancel');
                const outcomes = [await settle(calls[0], 20), await settle(calls[1], 20), await settle(calls[2], 20)];
                const other = dropped ? 'resolved []' : 'pending';
                report('three pickers at once, ' + name + ', ' + (chosen ? 'a file' : 'a cancel'), [waiting, outcomes], [['pending', 'pending', 'pending'], [chosen ? file('f.txt') : 'resolved []', other, other]]);

                // The next call has a picker of its own.
                const next = env.kit.filepicker();
                const open = await settle(next, 20);
                choose(env.inputs[3], 'g.txt');
                report('the next picker, ' + name + ', ' + (chosen ? 'a file' : 'a cancel'), [open, await settle(next, 20)], ['pending', file('g.txt')]);
            }
        }

        // A call on another gesture has its own picker, and neither end touches the other: Safari reads a chosen folder long after its picker has closed, and Firefox can show two pickers.
        for (const [name, ua, options] of [['Safari 16.4', MACOS('10.15.7'), {navigator: INACTIVE, noOpen: true}], ['Firefox 115', FIREFOX(115), {noOpen: true}], ['Firefox 162', FIREFOX(162), {}], ['Chrome 150', CHROME(150), {}]]) {
            for (const last of [0, 1]) {
                const env = load(ua, options);
                const calls = [env.kit.filepicker({directory: true})];
                env.wait(1000);
                calls.push(env.kit.filepicker());
                await sleep(5);
                env.inputs[1 - last].emit('cancel');
                const waiting = await settle(calls[last], 20);
                choose(env.inputs[last], 'h.txt');
                report('two pickers, each on its own gesture, ' + name + ', ' + (last ? 'the second' : 'the first') + ' gets a file', [waiting, await settle(calls[last], 20), await settle(calls[1 - last], 20)], ['pending', file('h.txt'), 'resolved []']);
            }
        }

        // Safari collects an input that nothing holds, though its picker is open.
        {
            v8.setFlagsFromString('--expose-gc');
            const collect = vm.runInNewContext('gc');
            const env = load(IOS('16.4', 'Version/16.4 Mobile/15E148 Safari/604.1'), {navigator: INACTIVE, noOpen: true, weakInputs: true});
            const held = () => env.inputs.map((input) => typeof input.deref() !== 'undefined');
            const calls = [env.kit.filepicker(), env.kit.filepicker()];
            await sleep(20);
            collect();
            const open = held();
            if (open[0]) env.inputs[0].deref().emit('cancel');
            const outcomes = [await settle(calls[0], 20), await settle(calls[1], 20)];
            await sleep(20);
            collect();
            report('inputs held while the picker is open, and no longer, Safari 16.4', [open, outcomes, held()], [[true, true], ['resolved []', 'resolved []'], [false, false]]);
        }

        // A double click is one wish, and its second click can be handled before any timer of the first one. A click 1 s later is another.
        for (const [name, later, outcomes, last] of [['a double click', 0, ['resolved []', 'resolved []', 'resolved []', 'resolved []'], 'resolved []'], ['two clicks', 1000, ['resolved []', 'resolved []', 'pending', 'pending'], file('k.txt')]]) {
            const env = load(FIREFOX(115), {noOpen: true});
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker(), env.kit.filepicker()); });
            env.emit('click');
            await null;
            env.wait(later);
            env.emit('click');
            env.inputs[0].emit('cancel');
            const first = [await settle(calls[0], 20), await settle(calls[1], 20), await settle(calls[2], 20), await settle(calls[3], 20)];
            if (later) choose(env.inputs[2], 'k.txt');
            report(name + ', two calls on each, Firefox 115', [first, await settle(calls[2], 20), await settle(calls[3], 20)], [outcomes, last, 'resolved []']);
        }

        // One tap, two click events: on a label and its control, or on a button whose handler clicks another one. Firefox gives them two times, from 120 the gesture is spent by then.
        for (const [name, ua, navigator, stamps, between] of [
            ['a label, Safari 16.4', IOS('16.4', 'Version/16.4 Mobile/15E148 Safari/604.1'), {userActivation: {isActive: true, hasBeenActive: true}}, [5, 5], true],
            ['a label, Firefox 162', FIREFOX(162), {userActivation: {isActive: true, hasBeenActive: true}}, [5, 9], true],
            ['a click by the handler, Firefox 115', FIREFOX(115), {}, [5, 9], false],
        ]) {
            const env = load(ua, {navigator, noOpen: true});
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker()); if (/Firefox 162/.test(name)) navigator.userActivation.isActive = false; });
            env.emit('click', {timeStamp: stamps[0]});
            if (between) await null;
            env.emit('click', {timeStamp: stamps[1]});
            await sleep(5);
            choose(env.inputs[0], 'l.txt');
            report('one tap, two clicks: ' + name, [await settle(calls[0], 20), await settle(calls[1], 20), calls.length], [file('l.txt'), 'resolved []', 2]);
        }

        // A declined folder tells by the focus alone, 1 s later. A folder that never had a picker does not end the files that are still on their way.
        const folder = load(FIREFOX(115), {noOpen: true, onePicker: true});
        const calls = [folder.kit.filepicker({directory: true}), folder.kit.filepicker()];
        folder.emit('focus');
        await sleep(20);
        folder.wait(1000);
        const next = folder.kit.filepicker();
        const outcomes = [await settle(calls[0], 120), await settle(calls[1], 20), await settle(next, 20)];
        choose(folder.inputs[2], 'i.txt');
        report('a declined folder and a file at once, Firefox 115', [outcomes, await settle(next, 20)], [['resolved []', 'resolved []', 'pending'], file('i.txt')]);

        const slow = load(FIREFOX(115), {noOpen: true});
        const files = [slow.kit.filepicker({multiple: true}), slow.kit.filepicker({directory: true})];
        slow.emit('focus');
        await sleep(150);
        choose(slow.inputs[0], 'j.txt');
        report('files that arrive late, and a folder at once, Firefox 115', [await settle(files[0], 20), await settle(files[1], 20)], [file('j.txt'), 'resolved []']);
    }

    // filepicker() without a gesture of the user: refused where the browser opens no picker and the page can tell, as `showOpenFilePicker()` refuses it.
    {
        const GECKO = (version) => 'Mozilla/5.0 (Windows NT 10.0; rv:' + version + '.0) Gecko/20100101 Firefox/' + version + '.0';
        const SAFARI = (version) => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/' + version + ' Safari/605.1.15';
        const IPHONE = (version) => IOS(version, 'Version/' + version + ' Mobile/15E148 Safari/604.1');
        const PHONE = (version) => 'Mozilla/5.0 (Android 9; Mobile; rv:' + version + '.0) Gecko/' + version + '.0 Firefox/' + version + '.0';
        const MACFOX = (version) => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.12; rv:' + version + '.0) Gecko/20100101 Firefox/' + version + '.0';
        const active = () => ({userActivation: {isActive: true, hasBeenActive: true}});
        const REFUSED = ['rejected SecurityError', false, []];
        // Refused after a while, unless the user allowed the site to open pop-ups: see below.
        const LATER = 'later';
        const OPEN = ['pending', true];
        const choose = (input, name) => { input.files = {length: 1, 0: {name}}; input.value = name; input.onchange(); };
        const file = (name) => 'resolved [{"name":"' + name + '"}]';

        for (const [name, ua, options, refused] of [
            ['Chrome 40', CHROME(40), {copies: 'unknown'}, false], ['Chrome 41', CHROME(41), {copies: 'unknown'}, true], ['Chrome 47', CHROME(47), {copies: 'unknown'}, true], ['Chrome 47, after a click', CHROME(47), {copies: true}, false], ['Chrome 47, Windows', WINDOWS(47), {copies: 'unknown'}, true], ['Chrome 48', CHROME(48), {copies: false}, true], ['Chrome 71', CHROME(71), {copies: false}, true], ['Chrome 71, no commands', CHROME(71), {}, false],
            ['Chrome 72', CHROME(72), {navigator: INACTIVE}, true], ['Chrome 112', CHROME(112), {navigator: INACTIVE}, true], ['Chrome 150', CHROME(150), {navigator: INACTIVE}, true], ['Edge 112', WINDOWS(112), {navigator: INACTIVE}, true],
            ['Firefox 40', GECKO(40), {noPicker: true, tellsBlocked: true}, true], ['Firefox 65', GECKO(65), {copies: false, noPicker: true, tellsBlocked: true}, true], ['Firefox 65, a site that may open windows', GECKO(65), {copies: false}, false], ['Firefox 65, Android', PHONE(65), {copies: false, noPicker: true, tellsBlocked: true}, true],
            ['Firefox 68, Android', PHONE(68), {copies: false}, false], ['Firefox 79, Android', PHONE(79), {copies: false}, true], ['Firefox 90, Android', PHONE(90), {copies: false}, true], ['Firefox 119, Android', PHONE(119), {copies: false}, true], ['Firefox 128, Android', PHONE(128), {navigator: INACTIVE, copies: false}, true], ['Firefox 128, Android, after a click', PHONE(128), {navigator: active(), copies: true}, false],
            ['Firefox 66', GECKO(66), {copies: false}, false], ['Firefox 73', GECKO(73), {copies: false}, false], ['Firefox 74', GECKO(74), {copies: false}, LATER], ['Firefox 74, macOS', MACFOX(74), {copies: false}, LATER], ['Firefox 74, 2 s after a click', GECKO(74), {copies: true}, false], ['Firefox 84', GECKO(84), {copies: false}, LATER], ['Firefox 85', GECKO(85), {copies: false}, LATER],
            ['Firefox 90', GECKO(90), {copies: false}, LATER], ['Firefox 90, macOS', MACFOX(90), {copies: false}, LATER], ['Firefox 90, no commands', GECKO(90), {copies: 'unknown'}, false], ['Firefox 119', GECKO(119), {copies: false}, LATER], ['Firefox 119, Linux', GECKO(119).replace('Windows NT 10.0', 'X11; Linux x86_64'), {copies: false}, LATER], ['Firefox 120, no commands', GECKO(120), {navigator: INACTIVE, copies: 'unknown'}, LATER], ['Firefox 128', GECKO(128), {navigator: INACTIVE, copies: false}, LATER], ['Firefox 128, macOS', MACFOX(128), {navigator: INACTIVE, copies: false}, LATER],
            ['Firefox 129', GECKO(129), {navigator: INACTIVE}, true], ['Firefox 162', GECKO(162), {navigator: INACTIVE}, true], ['Firefox 162, no userActivation', GECKO(162), {}, false],
            ['Safari 9', SAFARI('9.1'), {copies: 'unknown'}, false], ['Safari 15.6', SAFARI('15.6'), {copies: false}, true], ['Safari 16.4', SAFARI('16.4'), {navigator: INACTIVE, copies: false}, true], ['Safari 27', SAFARI('27.0'), {navigator: INACTIVE, copies: false}, true],
            ['Safari 27, no commands', SAFARI('27.0'), {navigator: INACTIVE}, false], ['iOS 15.5', IPHONE('15.5'), {copies: false}, true], ['iOS 27', IPHONE('27.0'), {navigator: INACTIVE, copies: false}, true], ['iOS web view', IOS('18.0', 'Mobile/15E148'), {navigator: INACTIVE, copies: false}, true],
            ['Internet Explorer 11', 'Mozilla/5.0 (Windows NT 6.1; Trident/7.0; rv:11.0) like Gecko', {copies: false}, false],
        ]) {
            for (const picker of [{}, {directory: true}]) {
                const env = load(ua, options);
                const picked = env.kit.filepicker(picker);
                const outcome = await settle(picked, 15);
                report('no gesture, ' + name + ', ' + JSON.stringify(picker), refused === true ? [outcome, env.inputs[0].open, env.heard()] : [outcome, env.inputs[0].open], refused === true ? REFUSED : OPEN);
            }
        }

        // The state of `navigator.userActivation` is not what WebKit asks: behind a `fetch()` the picker opens without it, and 2 s after a click only `showPicker()` opens one.
        for (const [name, ua, options, expected] of [
            ['Safari 27, 7 s behind a fetch', SAFARI('27.0'), {navigator: INACTIVE, copies: true, showsPicker: true}, [...OPEN, false]],
            ['Safari 16.4, 2 s after the click', SAFARI('16.4'), {navigator: active(), copies: false, showsPicker: true}, ['pending', false, true]],
            ['Safari 16.4, in the click', SAFARI('16.4'), {navigator: active(), copies: true, showsPicker: true}, [...OPEN, false]],
            ['Safari 15.6, in the click', SAFARI('15.6'), {copies: true}, [...OPEN, false]],
            ['iOS 17.5, 2 s after the click', UA.ios, {navigator: active(), copies: false, showsPicker: true}, ['pending', false, true]],
            ['Chrome 150, 2 s after the click', CHROME(150), {navigator: active(), showsPicker: true}, [...OPEN, false]],
            ['Chrome 71, in the click', CHROME(71), {copies: true}, [...OPEN, false]],
        ]) {
            const env = load(ua, options);
            const heard = [];
            env.listen('beforecopy', () => { heard.push('beforecopy'); });
            const before = env.heard();
            const picked = env.kit.filepicker();
            const outcome = [await settle(picked, 15), env.inputs[0].open, env.inputs[0].shown === true];
            choose(env.inputs[0], 'a.txt');
            report('the gesture, ' + name, [outcome, await settle(picked, 15), env.heard(), heard.length === 0 || options.copies === true], [expected, file('a.txt'), before, true]);
        }

        // In a password field the copy command is forbidden with a gesture too, and a page can stop `beforecopy`: a blank frame has neither. It is asked only then, and taken out again.
        for (const [name, ua, options, expected, frames] of [
            ['Safari 15.6, in the click', SAFARI('15.6'), {copies: true}, OPEN, ['in', 'out']], ['Safari 27, 7 s behind a fetch', SAFARI('27.0'), {navigator: INACTIVE, copies: true}, OPEN, ['in', 'out']], ['Safari 27, in the click', SAFARI('27.0'), {navigator: active(), copies: true, showsPicker: true}, OPEN, ['in', 'out']],
            ['Chrome 71, in the click', CHROME(71), {copies: true}, OPEN, ['in', 'out']], ['Chrome 71, no gesture', CHROME(71), {copies: false}, ['rejected SecurityError', false], ['in', 'out']], ['Safari 27, no gesture', SAFARI('27.0'), {navigator: INACTIVE, copies: false}, ['rejected SecurityError', false], ['in', 'out']],
            ['Safari 15.6, a frame without a window', SAFARI('15.6'), {copies: false, frameless: true}, OPEN, ['in', 'out']], ['Chrome 47', CHROME(47), {copies: true}, OPEN, []], ['Chrome 47, no gesture', CHROME(47), {copies: 'unknown'}, ['rejected SecurityError', false], []], ['Chrome 150, no gesture', CHROME(150), {navigator: INACTIVE}, ['rejected SecurityError', false], []],
        ]) {
            const env = load(ua, options);
            env.focusOn({tagName: 'INPUT', type: 'password'});
            report('a password field, ' + name, [await settle(env.kit.filepicker(), 15), env.inputs[0].open, env.blanks], [...expected, frames]);
        }
        {
            const env = load(SAFARI('15.6'), {copies: true});
            env.listen('beforecopy', (event) => { event.stopImmediatePropagation(); });
            const plain = load(SAFARI('15.6'), {copies: true});
            report('a page that stops `beforecopy`, Safari 15.6', [await settle(env.kit.filepicker(), 15), env.inputs[0].open, env.blanks, await settle(plain.kit.filepicker(), 15), plain.blanks], [...OPEN, ['in', 'out'], 'pending', []]);
        }

        // Safari 10.0 has a `DOMException` that cannot be constructed.
        {
            const env = load(SAFARI('10.0'), {copies: false, globals: {DOMException: function () { throw new TypeError('Illegal constructor'); }}});
            const error = await env.kit.filepicker().catch((reason) => reason);
            report('no gesture, Safari 10.0', [error.name, error.message], ['SecurityError', 'Must be handling a user gesture to show a file picker.']);
        }

        // Where nothing tells that the picker was blocked, the page that stays in front does: 5 s, which are 0.5 s here. Firefox 74 to 84 does not tell for 5 s after a gesture, 85 to 119 without the copy command.
        const QUIET = [
            ['Firefox 73, Linux', GECKO(73).replace('Windows NT 10.0', 'X11; Linux x86_64'), {copies: false, linked: true}, false], ['Firefox 75', GECKO(75), {copies: true}, false], ['Firefox 84', GECKO(84), {copies: true}, false], ['Firefox 90', GECKO(90), {copies: 'unknown'}, false], ['Firefox 91', GECKO(91), {copies: 'unknown'}, true], ['Firefox 119', GECKO(119), {copies: 'unknown'}, true],
            ['Firefox 119, Linux', GECKO(119).replace('Windows NT 10.0', 'X11; Linux x86_64'), {copies: 'unknown'}, true], ['Chrome 40, Windows', WINDOWS(40), {copies: 'unknown'}, false], ['Safari 9.1', SAFARI('9.1').replace('605.1.15', '601.7.8').replace('605.1.15', '601.7.8'), {copies: 'unknown'}, false],
        ];
        await Promise.all(QUIET.map(async ([name, ua, options, tells]) => {
            const blocked = load(ua, {...options, noPicker: true});
            const first = blocked.kit.filepicker();
            const second = blocked.kit.filepicker({accept: 'image/*'});
            const early = await settle(first, 420);
            report('nothing tells, ' + name, [early, await settle(first, 200), await settle(second, 15), blocked.heard()], ['pending', 'rejected SecurityError', 'rejected SecurityError', []]);

            // The picker opens all the same: the page is left, however long, and the file arrives.
            const open = {...options};
            const allowed = load(ua, open);
            const picked = allowed.kit.filepicker();
            await sleep(150);
            open.focused = false;
            const waiting = await settle(picked, 1500);
            open.focused = true;
            choose(allowed.inputs[0], 'a.txt');
            report('nothing tells but the picker opens, ' + name, [waiting, await settle(picked, 15), allowed.heard()], ['pending', file('a.txt'), []]);

            // The user looks at another window and comes back. A browser without `cancel` takes that for the end of a picker.
            const away = {...options, noPicker: true};
            const left = load(ua, away);
            const call = left.kit.filepicker();
            await sleep(250);
            away.focused = false;
            const gone = await settle(call, 1200);
            away.focused = true;
            left.wait(5000);
            left.emit('focus');
            if (!tells) left.emit('mousemove');
            report('nothing tells, the user goes and comes back, ' + name, [gone, await settle(call, 350), await settle(call, 300)], ['pending', tells ? 'pending' : 'resolved []', tells ? 'rejected SecurityError' : 'resolved []']);

            // The next click opens a picker. Without `cancel` the call that waits is over then; with it the 5 s go on.
            const again = load(ua, {...options, noPicker: true});
            const dead = again.kit.filepicker();
            let next;
            again.wait(3000);
            again.listen('click', () => { next = again.kit.filepicker(); });
            again.emit('click');
            const over = await settle(dead, 15);
            choose(again.inputs[1], 'b.txt');
            report('nothing tells, then a click, ' + name, [over, await settle(next, 15), again.heard()], [tells ? 'pending' : 'resolved []', file('b.txt'), ['click 1']]);
            report('nothing tells, long after the click, ' + name, await settle(dead, 700), tells ? 'rejected SecurityError' : 'resolved []');
        }));

        // Firefox 74 to 128 on a desktop opens the picker without a gesture where the user allowed the site to open pop-ups. On Windows and Linux a picker takes the focus soon, so 1 s in front tells a block.
        // Past PICKER_OPENING. On a busy computer Node may run the timer of 110 ms before that of 100, so one more is waited for.
        const pastOpening = async () => { await sleep(110); await sleep(1); };

        const LINUX = (version) => GECKO(version).replace('Windows NT 10.0', 'X11; Linux x86_64');
        await Promise.all([
            ['Firefox 75', GECKO(75), 1, false], ['Firefox 84', GECKO(84), 1, false], ['Firefox 85', GECKO(85), 1, false], ['Firefox 90', GECKO(90), 1, false], ['Firefox 91', GECKO(91), 1, true], ['Firefox 119', GECKO(119), 1, true], ['Firefox 120', GECKO(120), 1, true], ['Firefox 128', GECKO(128), 1, true],
            ['Firefox 75, Linux', LINUX(75), 1, false], ['Firefox 128, Linux', LINUX(128), 1, true],
        ].map(async ([name, ua, seconds, tells]) => {
            const make = (more) => ({copies: false, ...(/12[08]/.test(name) ? {navigator: {userActivation: {isActive: false, hasBeenActive: false}}} : {}), ...more});

            for (const picker of [{}, {directory: true}]) {
                const blocked = load(ua, make({noPicker: true}));
                const calls = [blocked.kit.filepicker(picker), blocked.kit.filepicker(picker)];
                blocked.wait(300);
                calls.push(blocked.kit.filepicker(picker));
                const outcomes = [await settle(calls[0], seconds * 100 - 40)];
                for (const call of calls) outcomes.push(await settle(call, 80));
                report('no gesture, blocked, ' + name + ', ' + JSON.stringify(picker), [outcomes, blocked.heard()], [['pending', 'rejected SecurityError', 'rejected SecurityError', 'rejected SecurityError'], []]);
            }

            // The picker opens, is held for long, and brings a file a while after the page has its focus back. Another call without a gesture ends with it.
            const own = make();
            const allowed = load(ua, own);
            const picked = allowed.kit.filepicker();
            allowed.wait(60);
            const other = allowed.kit.filepicker();
            await sleep(11);
            own.focused = false;
            allowed.emit('blur');
            allowed.wait(20000);
            const held = await settle(picked, 700);
            own.focused = true;
            if (tells) allowed.emit('focus');
            const back = await settle(picked, 250);
            choose(allowed.inputs[0], 'a.txt');
            report('no gesture, a site that may open pop-ups, ' + name, [held, back, await settle(picked, 15), await settle(other, 15), allowed.inputs.map((input) => input.open), allowed.heard()], ['pending', 'pending', file('a.txt'), 'resolved []', [true, false], []]);

            // The same with a cancel.
            const some = make();
            const closed = load(ua, some);
            const cancelled = closed.kit.filepicker();
            await sleep(11);
            some.focused = false;
            closed.emit('blur');
            closed.wait(6000);
            await sleep(200);
            some.focused = true;
            closed.emit('focus');
            if (tells) closed.inputs[0].emit('cancel');
            report('no gesture, a site that may open pop-ups, a cancel, ' + name, [await settle(cancelled, 150), closed.heard()], ['resolved []', []]);

            // The browser is behind another app at the call: the time runs once the page is in front.
            const behind = make({noPicker: true, focused: false});
            const hidden = load(ua, behind);
            const later = hidden.kit.filepicker();
            hidden.wait(9000);
            const away = await settle(later, 400);
            behind.focused = true;
            hidden.emit('focus');
            report('no gesture, blocked behind another app, ' + name, [away, await settle(later, 330), hidden.heard()], ['pending', 'rejected SecurityError', []]);

            // A gesture after the call proves that it got no picker.
            const block = make({noPicker: true});
            const again = load(ua, block);
            const dead = again.kit.filepicker();
            let next;
            again.wait(300);
            again.listen('click', () => { next = again.kit.filepicker(); });
            block.copies = true;
            if (block.navigator) block.navigator.userActivation.isActive = true;
            again.emit('click');
            report('no gesture, then a click, ' + name, [await settle(dead, 5), await settle(next, 5), again.inputs.length], ['rejected SecurityError', 'pending', 2]);

            // The user picks a folder and refuses to upload it: only the focus tells.
            const whole = make();
            const folder = load(ua, whole);
            const refused = folder.kit.filepicker({directory: true});
            await sleep(11);
            whole.focused = false;
            folder.emit('blur');
            folder.wait(5000);
            await sleep(30);
            whole.focused = true;
            folder.emit('focus');
            report('no gesture, a site that may open pop-ups, a refused folder, ' + name, [await settle(refused, 150), folder.heard()], ['resolved []', []]);
        }));

        // On macOS the page may keep its focus, so a block is told by an event of the user once 5 s have passed.
        await Promise.all([74, 84, 85, 90, 91, 118, 119, 120, 128].map(async (version) => {
            const name = 'Firefox ' + version + ', macOS';
            // A picker that opens without a gesture does so on a site that may open pop-ups.
            const make = (more) => ({copies: false, popups: !(more && more.noPicker), ...(version >= 120 ? {navigator: {userActivation: {isActive: false, hasBeenActive: false}}} : {}), ...more});

            for (const picker of [{}, {directory: true}]) {
                const env = load(MACFOX(version), make({noPicker: true, linked: true}));
                const calls = [env.kit.filepicker(picker), env.kit.filepicker(picker)];
                await pastOpening();
                env.wait(3000);
                env.emit('mousemove');
                const early = await settle(calls[0], 150);
                env.wait(6000);
                const still = await settle(calls[0], 700);
                env.emit('mousemove');
                report('no gesture, blocked, ' + JSON.stringify(picker) + ', ' + name, [early, still, await settle(calls[0], 150), await settle(calls[1], 5), env.heard()], ['pending', 'pending', 'rejected SecurityError', 'rejected SecurityError', []]);
            }

            // Whether the page keeps its focus or not, and whether the mouse is on the picker or not, the file arrives.
            for (const [how, left, mouse] of [['keeps the focus', false, false], ['keeps the focus, the mouse on the picker', false, true], ['gives up the focus after 2 s', true, false]]) {
                for (const end of ['file', 'cancel']) {
                    const state = make();
                    const env = load(MACFOX(version), state);
                    const picked = env.kit.filepicker();
                    await pastOpening();
                    env.wait(2000);
                    if (mouse) env.emit('mouseleave', {clientX: 5, clientY: 5});
                    if (left) { state.focused = false; env.emit('blur'); }
                    await sleep(30);
                    env.wait(20000);
                    const held = await settle(picked, 100);
                    if (left) { state.focused = true; env.emit('focus'); }
                    if (end === 'file') choose(env.inputs[0], 'a.txt');
                    else if (version >= 91) env.inputs[0].emit('cancel');
                    else if (mouse || left) env.emit('mousemove');
                    else env.emit('keyup', {keyCode: 27});
                    report('no gesture, a site that may open pop-ups, ' + end + ', the page ' + how + ', ' + name, [held, await settle(picked, 150), env.heard()], ['pending', end === 'file' ? file('a.txt') : 'resolved []', []]);
                }
            }

            // The user's own call proves that the one before it got no picker.
            const block = make({noPicker: true});
            const again = load(MACFOX(version), block);
            const dead = again.kit.filepicker();
            let next;
            again.wait(300);
            again.listen('click', () => { next = again.kit.filepicker(); });
            block.copies = true;
            if (block.navigator) block.navigator.userActivation.isActive = true;
            again.emit('click');
            report('no gesture, then a click, ' + name, [await settle(dead, 5), await settle(next, 5), again.inputs.length], ['rejected SecurityError', 'pending', 2]);
        }));

        // What a call without a gesture must not do in Firefox 74 to 128: end as a cancel though no picker was there, or take the file of an earlier call.
        await Promise.all([
            ['Firefox 74', GECKO(74), 5, false], ['Firefox 74, Linux', LINUX(74), 5, false], ['Firefox 75', GECKO(75), 1, false], ['Firefox 90', GECKO(90), 1, false], ['Firefox 91', GECKO(91), 1, true], ['Firefox 119', GECKO(119), 1, true],
            ['Firefox 74, macOS', MACFOX(74), 5, false], ['Firefox 84, macOS', MACFOX(84), 5, false], ['Firefox 85, macOS', MACFOX(85), 5, false], ['Firefox 90, macOS', MACFOX(90), 5, false], ['Firefox 91, macOS', MACFOX(91), 5, true], ['Firefox 128, macOS', MACFOX(128), 5, true],
        ].map(async ([name, ua, seconds, tells]) => {
            const silent = /macOS|Firefox 74$/.test(name);
            const quick = seconds < 5;

            // A frame of another origin cannot tell whether the page around it has the focus.
            const framed = load(ua, {copies: false, globals: {top: {get document() { throw new Error('SecurityError'); }, get location() { throw new Error('SecurityError'); }}}});
            report('no gesture, a frame of another origin, ' + name, [await settle(framed.kit.filepicker(), 5), framed.inputs[0].open], ['rejected SecurityError', false]);

            // The user comes back from another app with a click on the page, or clicks while the call waits.
            for (const [how, picker, focused] of [['back with the focus', {}, false], ['back with the focus', {directory: true}, false], ['back with a click', {}, false], ['a click', {}, true]]) {
                const options = {copies: false, noPicker: true, focused};
                const env = load(ua, options);
                const picked = env.kit.filepicker(picker);
                await pastOpening();
                env.wait(6000);
                options.focused = true;
                if (!focused) env.emit('focus');
                if (/click/.test(how)) for (const type of ['mousedown', 'mouseup', 'click']) env.emit(type);
                else if (silent && !quick) env.emit('mousemove');
                report('no gesture, blocked, ' + how + ', ' + JSON.stringify(picker) + ', ' + name, [await settle(picked, 720), env.heard()], ['rejected SecurityError', []]);
            }

            // The focus goes to a frame of the page: the window fires `blur`, but is still in front.
            const inside = load(ua, {copies: false, noPicker: true});
            const beside = inside.kit.filepicker();
            await sleep(20);
            inside.emit('blur');
            if (!quick && silent) { await pastOpening(); inside.wait(5000); inside.emit('mousemove'); }
            report('no gesture, the focus goes to a frame of the page, ' + name, await settle(beside, seconds * 100 + 80), 'rejected SecurityError');

            // The files of the user's own call are on their way when a script calls.
            const options = {copies: true};
            const env = load(ua, options);
            let own;
            env.listen('click', () => { own = env.kit.filepicker(); });
            env.emit('click');
            options.focused = false;
            env.emit('blur');
            env.wait(9000);
            await sleep(30);
            options.focused = true;
            env.emit('focus');
            Object.assign(options, {copies: false, noPicker: true});
            const script = env.kit.filepicker();
            const between = await settle(own, 5);
            choose(env.inputs[0], 'a.txt');
            report('a script calls while the files are on their way, ' + name, [between, await settle(own, 5)], ['pending', file('a.txt')]);
            script.catch(() => {});

            // The user acts after the call, and the page calls again a while later: that call opens a picker of its own.
            const state = {copies: false, noPicker: true};
            const twice = load(ua, state);
            const dead = twice.kit.filepicker();
            twice.wait(700);
            twice.emit('click');
            Object.assign(state, {copies: true, noPicker: false});
            twice.wait(400);
            const live = twice.kit.filepicker();
            report('a call without a gesture, then one after a click, ' + name, [await settle(dead, 5), await settle(live, 5), twice.inputs[1].open], ['rejected SecurityError', 'pending', true]);

            // Firefox opens a picker also while it reads a folder.
            const busy = {copies: true};
            const reads = load(ua, busy);
            let folder;
            reads.listen('click', () => { folder = reads.kit.filepicker({directory: true}); });
            reads.emit('click');
            reads.wait(6000);
            await pastOpening();
            reads.inputs[0].value = 'folder';
            reads.emit('mousedown');
            Object.assign(busy, {copies: false, noPicker: true});
            const late = reads.kit.filepicker();
            if (!quick && silent) { await pastOpening(); reads.wait(5000); reads.emit('mousemove'); }
            report('no gesture, blocked while a folder is read, ' + name, [await settle(late, seconds * 100 + 80), await settle(folder, 5)], ['rejected SecurityError', 'pending']);

            // The file is on its way when the user clicks and the page calls again: from 91 on the input tells its end, so the first call waits for it.
            if (tells) {
                const slow = {copies: false, popups: true};
                const chosen = load(ua, slow);
                const one = chosen.kit.filepicker();
                let two;
                chosen.listen('click', () => { two = chosen.kit.filepicker(); });
                await sleep(11);
                if (silent) chosen.emit('mouseleave', {clientX: 5, clientY: 5});
                else { slow.focused = false; chosen.emit('blur'); }
                chosen.wait(9000);
                await sleep(130);
                Object.assign(slow, {focused: true, copies: true});
                if (!silent) chosen.emit('focus');
                chosen.emit('click');
                const waits = await settle(one, 5);
                choose(chosen.inputs[0], 'a.txt');
                report('no gesture, a file, then a click before it arrives, ' + name, [waits, await settle(one, 5), await settle(two, 5)], ['pending', file('a.txt'), 'pending']);
            }

            if (tells || silent) return;

            // The window fires `focus` before the picker opens: that is not the end of the picker.
            const early = {copies: false};
            const comes = load(ua, early);
            const opens = comes.kit.filepicker();
            comes.emit('focus');
            await sleep(11);
            early.focused = false;
            comes.emit('blur');
            comes.wait(4000);
            await sleep(130);
            early.focused = true;
            comes.emit('focus');
            report('no gesture, a focus before the picker opens, a cancel, ' + name, await settle(opens, 150), 'resolved []');

            // The same without a picker, while a folder is read.
            const still = {copies: true};
            const holds = load(ua, still);
            holds.listen('click', () => { holds.kit.filepicker({directory: true}); });
            holds.emit('click');
            holds.wait(6000);
            await pastOpening();
            holds.inputs[0].value = 'folder';
            Object.assign(still, {copies: false, noPicker: true});
            const shut = holds.kit.filepicker();
            holds.emit('focus');
            report('no gesture, blocked, a focus while a folder is read, ' + name, await settle(shut, seconds * 100 + 220), 'rejected SecurityError');

            // A cancel that the page is about to hear, and the next click: the first call was cancelled, not refused.
            const seen = {copies: false};
            const next = load(ua, seen);
            const first = next.kit.filepicker();
            let second;
            next.listen('click', () => { second = next.kit.filepicker(); });
            await sleep(11);
            seen.focused = false;
            next.emit('blur');
            next.wait(4000);
            await sleep(130);
            Object.assign(seen, {focused: true, copies: true});
            next.emit('focus');
            next.emit('click');
            report('no gesture, a cancel, then a click at once, ' + name, [await settle(first, 5), await settle(second, 5)], ['resolved []', 'pending']);
        }));

        // Escape closes the picker: that gets the `keydown`, the page only the `keyup`. Any other `keyup`, an Escape of the page itself or one that closes a menu tells nothing.
        await Promise.all([
            ['Firefox 24', GECKO(24), false], ['Firefox 66', GECKO(66), false], ['Firefox 73', GECKO(73), false], ['Firefox 74', GECKO(74), true], ['Firefox 24, macOS', MACFOX(24), false], ['Firefox 66, macOS', MACFOX(66), false], ['Firefox 74, macOS', MACFOX(74), true], ['Firefox 84, macOS', MACFOX(84), true], ['Firefox 90, macOS', MACFOX(90), 'unknown'],
        ].map(async ([name, ua, copies]) => Promise.all([
            ['a picker', true, ['keyup 27'], 9000, 'resolved []'], ['after a second', true, ['keyup 27'], 1100, 'resolved []'], ['at once', true, ['keyup 27'], 500, 'pending'], ['another key', true, ['keyup 13'], 1100, 'pending'],
            ['of the page, blocked', false, ['keydown 27', 'keyup 27'], 9000, 'rejected SecurityError'], ['of a menu, blocked', false, ['contextmenu', 'keyup 27'], 2000, name.indexOf('Firefox 24') === 0 ? 'rejected SecurityError' : 'pending'], ['a file on its way', true, ['value', 'keyup 27'], 9000, 'pending'],
        ].map(async ([what, open, keys, before, expected]) => {
            const env = load(ua, {copies, noPicker: !open, linked: true});
            const picked = env.kit.filepicker();
            await pastOpening();
            env.wait(before);
            for (const key of keys) {
                if (key === 'value') env.inputs[0].value = 'a.txt';
                else env.emit(key.split(' ')[0], {keyCode: Number(key.split(' ')[1])});
            }
            report('Escape, ' + what + ', ' + name, await settle(picked, 300), expected);
        }))));

        // What became of a call is known at once: to 24 from `DOMPopupBlocked`, from 67 on from an app link in two frames. 66 has neither.
        await Promise.all([
            ['Firefox 24, Windows', GECKO(24), 'event'], ['Firefox 66, Windows', GECKO(66), 'nothing'], ['Firefox 67, Windows', GECKO(67), 'frames'], ['Firefox 73, Windows', GECKO(73), 'frames'], ['Firefox 74, Windows', GECKO(74), 'frames'], ['Firefox 75, Windows', GECKO(75), 'focus'],
            ['Firefox 66, Linux', LINUX(66), 'nothing'], ['Firefox 67, Linux', LINUX(67), 'frames'], ['Firefox 74, Linux', LINUX(74), 'frames'], ['Firefox 75, Linux', LINUX(75), 'focus'],
            ['Firefox 21, macOS', MACFOX(21), 'event'], ['Firefox 24, macOS', MACFOX(24), 'event'], ['Firefox 66, macOS', MACFOX(66), 'nothing'], ['Firefox 67, macOS', MACFOX(67), 'frames'], ['Firefox 84, macOS', MACFOX(84), 'frames'], ['Firefox 85, macOS', MACFOX(85), 'frames'], ['Firefox 90, macOS', MACFOX(90), 'frames'], ['Firefox 91, macOS', MACFOX(91), 'frames'], ['Firefox 128, macOS', MACFOX(128), 'frames'], ['Firefox 129, macOS', MACFOX(129), 'input'],
        ].map(async ([name, ua, by]) => {
            const links = by === 'frames' ? ['web-launch-kit-probe:0', 'web-launch-kit-probe:1'] : [];
            const early = {event: 'rejected SecurityError', frames: 'rejected SecurityError', nothing: 'pending', focus: 'pending', input: 'rejected SecurityError'}[by];

            // Blocked, also before the browser's window is in front.
            for (const focused of [true, false]) {
                const env = load(ua, {copies: false, noPicker: true, focused});
                const picked = env.kit.filepicker();
                report('told at once, blocked, ' + (focused ? '' : 'the window behind, ') + name, [await settle(picked, 80), env.links, early === 'pending' ? [] : env.heard()], [early, links, []]);
            }

            // A site that may open pop-ups gets its picker, and a cancel by a key other than Escape counts as one.
            // On Linux the focus tells it, as ever.
            if (by === 'focus' || by === 'input' || /Linux/.test(name)) return;
            const env = load(ua, {copies: false, popups: true});
            const picked = env.kit.filepicker();
            await pastOpening();
            env.wait(9000);
            const waiting = await settle(picked, 60);
            const untold = !/Firefox (91|128)/.test(name);
            env.emit('keyup', {keyCode: 13});
            env.emit('mousemove');
            report('told at once, a site that may open pop-ups, cancelled by Return, ' + name, [waiting, await settle(picked, 150), env.links], ['pending', by === 'nothing' ? 'rejected SecurityError' : 'resolved []', links]);

            // Return on Open: the file wins, however late the page hears of it within a second.
            const other = load(ua, {copies: false, popups: true});
            const chosen = other.kit.filepicker();
            await pastOpening();
            other.wait(9000);
            other.emit('keyup', {keyCode: 13});
            await sleep(20);
            choose(other.inputs[0], 'a.txt');
            report('told at once, a site that may open pop-ups, a file by Return, ' + name, [await settle(chosen, 15), other.heard()], [file('a.txt'), []]);

            // The panel of macOS closes under a mouse that lies still: only `mouseenter` comes.
            if (/macOS/.test(name) && by !== 'nothing' && untold) {
                const still = load(ua, {copies: false, popups: true});
                const cancelled = still.kit.filepicker();
                await pastOpening();
                still.wait(4000);
                still.emit('mouseleave', {clientX: 300, clientY: 300});
                still.emit('mouseenter', {clientX: 300, clientY: 300});
                report('told at once, a cancel under a still mouse, ' + name, [await settle(cancelled, 60), await settle(cancelled, 100), still.heard()], ['pending', 'resolved []', []]);
            }
        }));

        // The frames answer once in 10 s, so a second call without a gesture is refused with the first. Later they are asked again.
        for (const [name, ua] of [['Firefox 74', GECKO(74)], ['Firefox 128, macOS', MACFOX(128)]]) {
            const env = load(ua, {copies: false, noPicker: true});
            const outcomes = [await settle(env.kit.filepicker(), 80)];
            env.wait(9000);
            outcomes.push(await settle(env.kit.filepicker(), 1), env.links.length);
            env.wait(1000);
            outcomes.push(await settle(env.kit.filepicker(), 80), env.links.length);
            report('told at once, one call after another, ' + name, outcomes, ['rejected SecurityError', 'rejected SecurityError', 2, 'rejected SecurityError', 4]);
        }

        // To 24 a page's own pop-up tells nothing about the picker, once the click has returned.
        {
            const env = load(GECKO(24), {copies: false});
            const picked = env.kit.filepicker();
            await sleep(5);
            env.emit('DOMPopupBlocked', {popupWindowURI: {spec: 'https://example.com/'}});
            const waiting = await settle(picked, 30);
            env.emit('DOMPopupBlocked', {popupWindowURI: null});
            report('told at once, a pop-up of the page, Firefox 24', [waiting, await settle(picked, 15)], ['pending', 'rejected SecurityError']);
        }

        // Without an answer of the frames it goes on as in 66: an event of the user tells, on Linux the time.
        await Promise.all([
            ['Firefox 73, Windows', GECKO(73), {}], ['Firefox 74, Linux', LINUX(74), {}], ['Firefox 74, macOS', MACFOX(74), {}], ['Firefox 128, macOS', MACFOX(128), {}],
        ].flatMap(([name, ua]) => [['the page took the frames out', {}, true], ['a sandboxed page', {sandboxed: true}, false]].map(async ([what, more, out]) => {
            const env = load(ua, {copies: false, noPicker: true, ...more});
            const picked = env.kit.filepicker();
            if (out) env.takeOut();
            const early = await settle(picked, 80);
            await pastOpening();
            env.wait(6000);
            if (!/Linux/.test(name)) env.emit('mousemove');
            report('told at once, ' + what + ', ' + name, [early, await settle(picked, /Linux/.test(name) ? 600 : 150), env.heard()], ['pending', 'rejected SecurityError', []]);
        })));

        // From 85 the first frame passes by time alone, so without the copy command, which would have told of the gesture, the frames are not asked.
        for (const [version, asked] of [[84, 2], [85, 0], [119, 0]]) {
            const env = load(MACFOX(version), {copies: 'unknown'});
            const picked = env.kit.filepicker();
            const waiting = await settle(picked, 80);
            choose(env.inputs[0], 'a.txt');
            report('told at once, an open picker without the copy command, Firefox ' + version + ', macOS', [waiting, env.links.length, await settle(picked, 15)], ['pending', asked, file('a.txt')]);
        }

        // To 24 the event names no input: a later call that is blocked does not refuse the one whose picker is open.
        for (const [name, ua] of [['Firefox 21, macOS', MACFOX(21)], ['Firefox 24, Windows', GECKO(24)]]) {
            const options = {copies: false};
            const env = load(ua, options);
            const open = env.kit.filepicker();
            await sleep(10);
            env.wait(100);
            options.noPicker = true;
            const blocked = env.kit.filepicker();
            const outcomes = [await settle(blocked, 30), await settle(open, 30)];
            choose(env.inputs[0], 'a.txt');
            report('told at once, a blocked call behind an open picker, ' + name, [...outcomes, await settle(open, 15)], ['rejected SecurityError', 'pending', file('a.txt')]);
        }

        // On macOS the mouse can come back onto the page with the panel still open: `mouseenter` alone, later and elsewhere.
        for (const [name, version, picker] of [['Firefox 66, macOS', 66, {}], ['Firefox 90, macOS', 90, {}], ['Firefox 115, macOS, a folder', 115, {directory: true}]]) {
            const env = load(MACFOX(version), {copies: true});
            const picked = env.kit.filepicker(picker);
            await pastOpening();
            env.wait(4000);
            env.emit('mouseleave', {clientX: 890, clientY: 303});
            env.wait(2000);
            env.emit('mouseenter', {clientX: 411, clientY: 768});
            const waiting = await settle(picked, 150);
            choose(env.inputs[0], 'a.txt');
            report('the mouse on the page with the panel open, ' + name, [waiting, await settle(picked, 15)], ['pending', file('a.txt')]);
        }

        // To 21 only `click()` opens a picker.
        for (const [version, by] of [[21, ['click']], [22, ['event']]]) {
            const env = load(MACFOX(version), {});
            const used = [];
            const make = env.document.createElement;
            env.document.createElement = (tag) => { const element = make(tag); if (tag === 'input') { element.click = () => used.push('click'); element.dispatchEvent = () => used.push('event'); } return element; };
            env.kit.filepicker();
            report('how the picker is asked for, Firefox ' + version, used, by);
        }

        // Escape is told after its event: a page that calls again at once does not do so in a gesture.
        for (const [name, ua] of [['Firefox 74', GECKO(74)], ['Firefox 84, macOS', MACFOX(84)]]) {
            const env = load(ua, {copies: true});
            const picked = env.kit.filepicker();
            let told = false;
            picked.then(() => { told = true; });
            await pastOpening();
            env.wait(6000);
            env.emit('keyup', {keyCode: 27});
            for (let i = 0; i < 9; i++) await null;
            report('Escape is told after its event, ' + name, [told, await settle(picked, 60)], [false, 'resolved []']);
        }

        // Without a gesture only a page that the picker took the mouse or the focus from takes it for a cancel. From 91 on the input tells.
        for (const [name, ua, seen, expected] of [
            ['Firefox 74', GECKO(74), true, 'resolved []'], ['Firefox 74', GECKO(74), false, 'rejected SecurityError'], ['Firefox 84, macOS', MACFOX(84), true, 'resolved []'], ['Firefox 84, macOS', MACFOX(84), false, 'rejected SecurityError'],
            ['Firefox 91, macOS', MACFOX(91), true, 'pending'], ['Firefox 128, macOS', MACFOX(128), true, 'pending'],
        ]) {
            const env = load(ua, {copies: false, popups: seen});
            const picked = env.kit.filepicker();
            if (seen) env.emit('mouseleave', {clientX: 5, clientY: 5});
            env.wait(1500);
            env.emit('keyup', {keyCode: 27});
            report('Escape without a gesture, the mouse ' + (seen ? 'on the picker' : 'elsewhere') + ', ' + name, await settle(picked, 60), expected);
        }

        // Firefox may keep the page in front with its picker open: up to 74 on Windows, and up to 128 on macOS 10.15 and older. No event of the user reaches the page before the picker has closed, so the next one tells.
        {
            const OVER = {clientX: 158, clientY: 26};
            const PAST = {clientX: 659, clientY: -21};
            await Promise.all([
                ['Firefox 66, Windows', GECKO(66), false, false], ['Firefox 73, Windows', GECKO(73), false, false], ['Firefox 74, Windows', GECKO(74), false, true],
                ['Firefox 66, macOS', MACFOX(66), false, false], ['Firefox 74, macOS', MACFOX(74), false, true], ['Firefox 84, macOS', MACFOX(84), false, true], ['Firefox 90, macOS', MACFOX(90), false, 'unknown'], ['Firefox 91, macOS', MACFOX(91), true, 'unknown'], ['Firefox 115, macOS', MACFOX(115), true, 'unknown'], ['Firefox 128, macOS', MACFOX(128), true, 'unknown'],
            ].map(async ([name, ua, tells, copies]) => {
                const blocked = load(ua, {copies, noPicker: true, linked: true});
                const calls = [blocked.kit.filepicker(), blocked.kit.filepicker()];
                const outcomes = [await settle(calls[0], 1300)];
                blocked.emit('mousemove');
                outcomes.push(await settle(calls[0], 150));
                blocked.emit('mouseleave', PAST);
                blocked.emit('mousemove');
                outcomes.push(await settle(calls[0], 150));
                blocked.wait(5000);
                blocked.emit('mousemove', {isTrusted: false});
                outcomes.push(await settle(calls[0], 150));
                blocked.emit('keydown');
                outcomes.push(await settle(calls[0], 60), await settle(calls[0], 100), await settle(calls[1], 15), blocked.heard());
                report('keeps the page in front, blocked, ' + name, outcomes, ['pending', 'pending', 'pending', 'pending', 'pending', 'rejected SecurityError', 'rejected SecurityError', []]);

                // The picker is open, however long and wherever the mouse was at the call.
                for (const [where, leave] of [['on the page', OVER], ['elsewhere', null]]) {
                    const env = load(ua, {copies});
                    const picked = env.kit.filepicker();
                    if (leave) env.emit('mouseleave', leave);
                    env.wait(30000);
                    const waiting = await settle(picked, 1500);
                    choose(env.inputs[0], 'a.txt');
                    report('keeps the page in front, a file, the mouse ' + where + ', ' + name, [waiting, await settle(picked, 15), env.heard()], ['pending', file('a.txt'), []]);
                }

                // A cancel: the input tells it from 91 on.
                const left = load(ua, {copies});
                const cancelled = left.kit.filepicker();
                await sleep(110);
                left.emit('mouseleave', OVER);
                left.wait(3000);
                if (tells) left.inputs[0].emit('cancel');
                else left.emit('mousemove');
                report('keeps the page in front, a cancel, ' + name, [await settle(cancelled, 60), await settle(cancelled, 100), left.heard()], [tells ? 'resolved []' : 'pending', 'resolved []', []]);

                // The picker comes up right after the last event of the user, or its file does.
                const slow = load(ua, {copies});
                const late = slow.kit.filepicker();
                await sleep(110);
                slow.wait(5000);
                slow.emit('mousemove');
                await sleep(30);
                slow.emit('mouseleave', OVER);
                const opening = await settle(late, 200);
                slow.inputs[0].value = 'b.txt';
                slow.emit('mousemove');
                const reading = await settle(late, 200);
                choose(slow.inputs[0], 'b.txt');
                report('keeps the page in front, slow, ' + name, [opening, reading, await settle(late, 15)], ['pending', 'pending', file('b.txt')]);

                // In the click of the user the picker is sure, so nothing is refused, and the call of a script joins it.
                const options = {copies: true};
                const sure = load(ua, options);
                let first;
                sure.listen('click', () => { first = sure.kit.filepicker(); });
                sure.emit('click');
                options.copies = false;
                await sleep(110);
                sure.wait(3000);
                const script = sure.kit.filepicker();
                sure.emit('mousemove');
                const soon = [await settle(first, 150), await settle(script, 15), sure.heard()];
                choose(sure.inputs[0], 'c.txt');
                report('keeps the page in front, a script while it is open, ' + name, [soon, await settle(first, 15), await settle(script, 15)], [['pending', 'pending', tells ? ['click 1'] : [...(/Windows/.test(name) ? [] : ['blur 1']), 'click 2', 'contextmenu 1', 'keydown 2', 'keyup 1', 'mousedown 1', 'mouseenter 1', 'mouseleave 1', 'mousemove 1', 'touchstart 1']], file('c.txt'), 'resolved []']);

                options.copies = true;
                sure.emit('click');
                options.copies = false;
                await sleep(110);
                sure.wait(5000);
                sure.emit('mousemove');
                report('keeps the page in front, a cancel by key, ' + name, [await settle(first, 60), await settle(first, 100)], tells ? ['pending', 'pending'] : ['pending', 'resolved []']);

                // A folder that the user refuses to upload is told by no event of the input.
                options.copies = true;
                const folder = load(ua, options);
                folder.listen('click', () => { first = folder.kit.filepicker({directory: true}); });
                folder.emit('click');
                await sleep(110);
                folder.emit('mouseleave', OVER);
                const asked = await settle(first, 200);
                folder.wait(3000);
                folder.emit('mousemove');
                report('keeps the page in front, a refused folder, ' + name, [asked, await settle(first, 150), folder.heard()], ['pending', 'resolved []', ['click 1']]);

                // The user goes to another app and comes back while the picker is open: the page may get its focus then, and be seen again.
                const other = load(ua, {copies});
                const kept = [other.kit.filepicker(), other.kit.filepicker({directory: true})];
                await sleep(110);
                other.wait(5000);
                for (const type of ['blur', 'focus']) other.emit(type);
                other.hide(true);
                other.hide(false);
                const away = await settle(kept[0], 200);
                choose(other.inputs[0], 'd.txt');
                report('keeps the page in front, another app while it is open, ' + name, [away, await settle(kept[0], 15), other.heard()], ['pending', file('d.txt'), []]);

                // The same for a call that got no picker: it is refused, not taken for a cancel.
                const gone = load(ua, {copies, noPicker: true});
                const refused = gone.kit.filepicker();
                await sleep(110);
                gone.wait(6000);
                for (const type of ['blur', 'focus', 'mousemove']) gone.emit(type);
                report('keeps the page in front, blocked, then another app, ' + name, await settle(refused, 150), 'rejected SecurityError');

                // The picker is slow: a mouse event comes just before it, or a menu has lain over the page for a moment.
                const close = load(ua, {copies});
                const slowest = close.kit.filepicker();
                await sleep(110);
                close.wait(4300);
                close.emit('mousemove');
                close.wait(1000);
                report('keeps the page in front, slow after a mouse event, ' + name, await settle(slowest, 150), 'pending');
                const menu = load(ua, {copies});
                const below = menu.kit.filepicker();
                await sleep(110);
                menu.emit('mouseleave', OVER);
                menu.wait(1200);
                menu.emit('mousemove');
                report('keeps the page in front, a menu over the page, ' + name, await settle(below, 150), 'pending');

                // A script calls again while the picker is open and the mouse is on the page, and neither call was made in an event of the user.
                const twice = load(ua, {copies});
                const unsure = [twice.kit.filepicker()];
                await sleep(110);
                twice.wait(5000);
                unsure.push(twice.kit.filepicker());
                const shown = twice.inputs.map((input) => input.open);
                choose(twice.inputs[0], 'e.txt');
                report('keeps the page in front, unsure calls, ' + name, [await settle(unsure[0], 15), await settle(unsure[1], 15), shown], [file('e.txt'), 'resolved []', [true, false]]);

                // From macOS 11 on the page loses its focus.
                if (!/macOS/.test(name)) return;
                const own = {copies};
                const blurred = load(ua, own);
                const seen = blurred.kit.filepicker();
                await sleep(80);
                blurred.emit('mouseleave', OVER);
                own.focused = false;
                blurred.emit('blur');
                blurred.wait(20000);
                const held = await settle(seen, 1200);
                own.focused = true;
                blurred.emit('focus');
                if (tells) blurred.inputs[0].emit('cancel');
                else blurred.emit('mousemove');
                report('gives the focus back, ' + name, [held, await settle(seen, 150), blurred.heard()], ['pending', 'resolved []', []]);
            }));
        }

        // The cancel was not told yet, and the user clicks again: that press proves the picker closed. Firefox to 65 has no `window.event`, and an event inside a frame is not heard outside of it.
        for (const [name, ua, copies] of [
            ['Firefox 60, macOS', GECKO(60).replace('Windows NT 10.0', 'Macintosh; Intel Mac OS X 10.12'), 'unknown'], ['Firefox 65, Windows', GECKO(65), 'unknown'], ['Firefox 66, Windows', GECKO(66), 'unknown'], ['Firefox 74, Windows', GECKO(74), true], ['Firefox 90, macOS', GECKO(90).replace('Windows NT 10.0', 'Macintosh; Intel Mac OS X 10.12'), true],
        ]) {
            for (const frame of [false, true]) {
                for (const late of [false, true]) {
                    const env = load(ua, {copies, frame});
                    const calls = [];
                    const call = () => { calls.push(env.kit.filepicker()); };
                    const press = (type, handler) => { if (frame) env.emitWithin(type, handler); else { env.emit(type); if (handler) handler(); } };
                    // Behind a timer there is no event of the user, and the page may have stopped the click.
                    const click = async () => { press('click', late ? undefined : call); if (late) { await sleep(5); call(); } };
                    await click();
                    await sleep(110);
                    env.wait(2000);
                    press('mousedown');
                    await click();
                    const over = await settle(calls[0], 15);
                    choose(env.inputs[1] || env.inputs[0], 'g.txt');
                    report('a click after a cancel that is not told, ' + name + (frame ? ', in a frame' : '') + (late ? ', behind a timer' : ''), [env.inputs.length, over, await settle(calls[1], 15), env.heard(), env.heardWithin()], [2, 'resolved []', file('g.txt'), [], []]);
                }
            }
        }

        // A call that got no picker is refused with an event inside the frame.
        for (const [name, ua, copies] of [['Firefox 66, Windows', GECKO(66), false], ['Firefox 74, Windows', GECKO(74), true], ['Firefox 115, macOS', MACFOX(115), 'unknown']]) {
            const env = load(ua, {copies, noPicker: true, frame: true});
            const call = env.kit.filepicker();
            await sleep(110);
            env.wait(6000);
            env.emitWithin('mousemove');
            report('blocked in a frame, ' + name, [await settle(call, 150), env.heard(), env.heardWithin()], ['rejected SecurityError', [], []]);
        }

        // Beyond the bounds the page loses its focus, and nothing waits for the user's events.
        for (const [name, ua, options] of [['Firefox 75, Windows', GECKO(75), {copies: true}], ['Firefox 128, Windows', GECKO(128), {copies: true}], ['Firefox 128, Linux', GECKO(128).replace('Windows NT 10.0', 'X11; Linux x86_64'), {copies: true}], ['Firefox 129, macOS', GECKO(129).replace('Windows NT 10.0', 'Macintosh; Intel Mac OS X 10.15'), {navigator: active()}], ['Chrome 40, macOS', WINDOWS(40).replace(/\(Windows[^)]*\)/, '(Macintosh; Intel Mac OS X 10_12_6)'), {copies: 'unknown'}]]) {
            const env = load(ua, options);
            const picked = env.kit.filepicker({directory: true});
            await sleep(110);
            env.emit('mouseleave', {clientX: 158, clientY: 26});
            env.wait(20000);
            env.emit('mousemove');
            report('gives the page\'s focus away, ' + name, [await settle(picked, 150), env.heard().filter((type) => /^mouse|^key|^touch/.test(type))], ['pending', []]);
        }

        // On a phone the picker may leave the page in front, so nothing is concluded from it.
        await Promise.all([['Firefox 68, Android', PHONE(68), {copies: false}], ['Chrome 40, Android', CHROME(40), {copies: 'unknown'}], ['iOS 9', IOS('9.3', 'Version/9.0 Mobile/13E188a Safari/601.1').replace(/605\.1\.15/g, '601.1.46'), {copies: 'unknown'}]].map(async ([name, ua, options]) => {
            const env = load(ua, options);
            const picked = env.kit.filepicker();
            const outcome = await settle(picked, 1300);
            choose(env.inputs[0], 'c.txt');
            report('nothing is concluded on a phone, ' + name, [outcome, await settle(picked, 15)], ['pending', file('c.txt')]);
        }));

        // A click of the user is never judged by the copy command below the versions that ask for the very same gesture.
        for (const [name, ua, options] of [['Chrome 47 without the command', CHROME(47), {copies: 'unknown'}], ['Firefox 84, Android', PHONE(84), {copies: false}]]) {
            const env = load(ua, options);
            let picked;
            env.listen('click', () => { picked = env.kit.filepicker(); });
            env.emit('click');
            report('a click of the user, ' + name, [await settle(picked, 15), env.inputs[0].open], OPEN);
        }

        // A call that got no picker takes no other one along: `touchstart` is no gesture yet in Firefox, the click after it is.
        for (const [name, ua, copies, told] of [
            ['Firefox 85, Android', PHONE(85), false, true], ['Firefox 90, Android', PHONE(90), false, true], ['Firefox 115, Android', PHONE(115), false, true], ['Firefox 128, Android', PHONE(128), false, true],
            ['Firefox 85', GECKO(85), false, LATER], ['Firefox 90', GECKO(90), false, LATER], ['Firefox 115', GECKO(115), false, LATER], ['iOS 15.5', IPHONE('15.5'), false, true], ['Chrome 71', CHROME(71), false, true],
        ]) {
            const options = {copies, onePicker: true};
            const env = load(ua, options);
            const calls = [];
            env.listen('touchstart', () => { options.noPicker = true; calls.push(env.kit.filepicker()); options.noPicker = false; });
            env.listen('click', () => { calls.push(env.kit.filepicker()); });
            env.emit('touchstart');
            const first = await settle(calls[0], 15);
            env.wait(100);
            options.copies = true;
            env.emit('click');
            const input = env.inputs[env.inputs.length - 1];
            const open = [env.inputs.length, input.open];
            choose(input, 't.txt');
            // Where a no is not final the click proves that the first call got no picker.
            report('touchstart, then the click, ' + name, [first, await settle(calls[0], 5), open, await settle(calls[1], 15)], [told === true ? 'rejected SecurityError' : 'pending', 'rejected SecurityError', [2, true], file('t.txt')]);
        }

        // Nor does one on load, when a click 0.3 s later calls behind an `await`.
        for (const [name, ua, copies, told] of [['Firefox 66', GECKO(66), false, false], ['Firefox 74', GECKO(74), false, true], ['Firefox 115', GECKO(115), false, true], ['Firefox 68, Android', PHONE(68), false, false], ['Safari 9.1', SAFARI('9.1'), 'unknown', false]]) {
            const options = {copies};
            const env = load(ua, options);
            const first = env.kit.filepicker();
            env.wait(300);
            if (copies === false) options.copies = true;
            const second = env.kit.filepicker();
            const open = env.inputs[1].open;
            const input = env.inputs[1];
            choose(input, 'u.txt');
            report('a call without a gesture, then one with it, ' + name, [open, await settle(second, 15), await settle(first, 5)], [true, file('u.txt'), told ? 'rejected SecurityError' : 'pending']);
        }

        // The two clicks of a double click, the first of which calls only after an `await`.
        for (const [name, ua, options] of [['Safari 18.5', SAFARI('18.5'), {navigator: active(), copies: true}], ['iOS 17.5', UA.ios, {navigator: active(), copies: true}], ['Firefox 115', GECKO(115), {copies: true}], ['Chrome 150', CHROME(150), {navigator: active()}]]) {
            const env = load(ua, {...options, onePicker: true});
            const first = env.kit.filepicker();
            let second;
            env.wait(200);
            env.listen('click', () => { second = env.kit.filepicker(); });
            env.emit('click');
            const between = await settle(second, 15);
            choose(env.inputs[0], 'v.txt');
            report('a call behind an await, then a click, ' + name, [between, await settle(first, 15), await settle(second, 15)], ['pending', file('v.txt'), 'resolved []']);
        }

        // Up to 84 Firefox goes by the event alone, while `copy` says yes for 5 s.
        await Promise.all([['Firefox 75', GECKO(75), 'rejected SecurityError'], ['Firefox 84', GECKO(84), 'rejected SecurityError'], ['Firefox 84, Android', PHONE(84), 'pending']].map(async ([name, ua, expected]) => {
            const env = load(ua, {copies: true, noPicker: true});
            const picked = env.kit.filepicker();
            report('2 s after the click, ' + name, [await settle(picked, 420), await settle(picked, 200)], ['pending', expected]);
        }));
        {
            const env = load(PHONE(82), {copies: false});
            let picked;
            env.listen('contextmenu', () => { picked = env.kit.filepicker(); });
            env.emit('contextmenu');
            report('a long press, Firefox 82, Android', [await settle(picked, 15), env.inputs[0].open], OPEN);
        }

        // A picker that opened is never given up, however long the page is in front afterwards.
        await Promise.all([['Chrome 40', WINDOWS(40), {copies: 'unknown'}], ['Safari 9.1', SAFARI('9.1'), {copies: 'unknown'}]].flatMap(([name, ua, options]) => ['left', 'blur'].map(async (sign) => {
            const own = {...options};
            const env = load(ua, own);
            const picked = env.kit.filepicker({directory: true});
            if (sign === 'left') {
                await sleep(50);
                own.focused = false;
                await sleep(150);
                own.focused = true;
            } else {
                env.emit('blur');
                env.emit('focus');
            }
            const listing = await settle(picked, 1300);
            choose(env.inputs[0], 'w.txt');
            report('a folder that takes 13 s to list, ' + name + ', ' + sign, [listing, await settle(picked, 15), env.heard()], ['pending', file('w.txt'), []]);
        })));

        // Firefox fills in the path at once and brings the files later. Neither a click on the page nor a new call ends that one.
        for (const other of ['a click', 'a new call']) {
            const env = load(GECKO(90), {copies: true});
            const picked = env.kit.filepicker({directory: true});
            env.wait(3000);
            await sleep(120);
            env.inputs[0].value = 'folder';
            let next;
            if (other === 'a new call') env.listen('click', () => { next = env.kit.filepicker(); });
            env.emit('click');
            const reading = await settle(picked, 150);
            choose(env.inputs[0], 'x.txt');
            report('a folder that is being read, Firefox 90, ' + other, [reading, await settle(picked, 15), !next || await settle(next, 5)], ['pending', file('x.txt'), !next || 'pending']);
        }

        // A script that clicks something on the page tells nothing of the picker.
        for (const [name, ua, options] of [['Firefox 90', GECKO(90), {copies: true}], ['Safari 15.6', SAFARI('15.6'), {copies: true}], ['Chrome 112', CHROME(112), {navigator: active()}]]) {
            const env = load(ua, options);
            const picked = env.kit.filepicker();
            env.wait(3000);
            await sleep(120);
            env.click();
            const open = await settle(picked, 15);
            choose(env.inputs[0], 'y.txt');
            const own = await settle(picked, 15);
            const again = env.kit.filepicker();
            await sleep(120);
            env.emit('click');
            report('a click of a script while the picker is open, ' + name, [open, own, await settle(again, 15)], ['pending', file('y.txt'), 'resolved []']);
        }

        // A call inside an event that is no gesture: `load`, `message`, and a click that a script makes, which has no `isTrusted` before Chrome 46 and Safari 10.
        await Promise.all([
            ['Firefox 100, Android', PHONE(100), {copies: false}, true], ['Firefox 82, Android', PHONE(82), {copies: false}, true], ['Chrome 47', CHROME(47), {copies: 'unknown'}, true], ['Chrome 71', CHROME(71), {copies: false}, true],
            ['Safari 15.6', SAFARI('15.6'), {copies: false}, true], ['Chrome 40, Windows', WINDOWS(40), {copies: 'unknown'}, false], ['Firefox 73, Linux', LINUX(73), {copies: false}, true], ['Firefox 74, Linux', LINUX(74), {copies: false}, true], ['Firefox 74, Linux, no answer from the frames', LINUX(74), {copies: false, linked: true}, false], ['Firefox 84', GECKO(84), {copies: false}, true], ['Firefox 115', GECKO(115), {copies: false}, true], ['Safari 9.1', SAFARI('9.1'), {copies: 'unknown'}, false],
        ].flatMap(([name, ua, options, tells]) => ['load', 'message', 'click'].map(async (type) => {
            const env = load(ua, {...options, noPicker: true});
            let picked;
            env.listen(type, () => { picked = env.kit.filepicker(); });
            if (type === 'click') env.click(); else env.emit(type);
            report('a call in `' + type + '` without a gesture, ' + name, [await settle(picked, 420), await settle(picked, 200)], [tells ? 'rejected SecurityError' : 'pending', 'rejected SecurityError']);
        })));
        await Promise.all([['Chrome 45, Windows', WINDOWS(45), {copies: 'unknown'}], ['Chrome 40, Windows', WINDOWS(40), {copies: 'unknown'}], ['Safari 9.1', SAFARI('9.1'), {copies: 'unknown'}]].map(async ([name, ua, options]) => {
            const env = load(ua, {...options, noPicker: true});
            let picked;
            env.listen('click', () => { picked = env.kit.filepicker(); });
            env.emit('click', {isTrusted: undefined});
            report('a click of a script that cannot be told from the user\'s, ' + name, [await settle(picked, 420), await settle(picked, 200)], ['pending', 'rejected SecurityError']);
        }));

        // A real click where the browser does not tell: the picker takes the focus, however long the folder is listed afterwards, and a cancel is a cancel.
        await Promise.all([['Chrome 40, Windows', WINDOWS(40), {copies: 'unknown'}, {directory: true}], ['Chrome 40, Windows, a file', WINDOWS(40), {copies: 'unknown'}, {}], ['Safari 9.1', SAFARI('9.1'), {copies: 'unknown'}, {}]].map(async ([name, ua, options, picker]) => {
            const env = load(ua, options);
            let picked;
            env.listen('click', () => { picked = env.kit.filepicker(picker); });
            env.emit('click');
            env.emit('blur');
            env.wait(3000);
            env.emit('focus');
            const mouse = await settle(picked, 1200);
            const file = picker.directory || /Windows/.test(name);
            if (picker.directory) choose(env.inputs[0], 'z.txt'); else env.emit('mousemove');
            report('a picker that opened in a click, ' + name, [mouse, await settle(picked, 150)], [file ? 'pending' : 'resolved []', picker.directory ? 'resolved [{"name":"z.txt"}]' : 'resolved []']);
        }));

        // Up to 84 a choice in a drop-down list opens the picker on a desktop, however long the list was open; `copy` says no after 5 s.
        for (const [name, ua, detail, expected] of [
            ['Firefox 84', GECKO(84), {}, OPEN], ['Firefox 74, macOS', MACFOX(74), {}, OPEN], ['Firefox 84, made by a script', GECKO(84), {isTrusted: false}, ['pending', 'rejected SecurityError']],
            ['Firefox 85', GECKO(85), {}, ['pending', 'rejected SecurityError']], ['Firefox 84, Android', PHONE(84), {}, ['rejected SecurityError', false]],
        ]) {
            for (const type of ['input', 'change']) {
                const env = load(ua, {copies: false});
                let picked;
                env.listen(type, () => { picked = env.kit.filepicker(); });
                env.emit(type, detail);
                report('a choice in a list, `' + type + '`, ' + name, [await settle(picked, 15), typeof expected[1] === 'boolean' ? env.inputs[0].open : await settle(picked, 150)], expected);
            }
        }

        // A form that is sent in a click counts like the click, however long ago. In 74 the `change` of a file input opens the next picker too. `pointerdown` opens nothing.
        for (const [name, ua, type, detail, expected] of [
            ['Firefox 84', GECKO(84), 'submit', {}, OPEN], ['Firefox 74, macOS', MACFOX(74), 'reset', {}, OPEN], ['Firefox 85', GECKO(85), 'submit', {}, ['pending', 'rejected SecurityError']],
            ['Firefox 74, a file input', GECKO(74), 'change', {target: {nodeType: 1, tagName: 'INPUT', type: 'file'}}, OPEN],
            ['Firefox 73', GECKO(73), 'pointerup', {}, OPEN], ['Firefox 84', GECKO(84), 'pointerup', {}, OPEN],
        ]) {
            const env = load(ua, {copies: false});
            let picked;
            env.listen(type, () => { picked = env.kit.filepicker(); });
            env.emit(type, detail);
            report('a call in `' + type + '`, ' + name, [await settle(picked, 15), typeof expected[1] === 'boolean' ? env.inputs[0].open : await settle(picked, 150)], expected);
        }
        for (const [version, copies] of [[73, true], [84, true]]) {
            const env = load(LINUX(version), {copies, noPicker: true, linked: true});
            let picked;
            env.listen('pointerdown', () => { picked = env.kit.filepicker(); });
            env.emit('pointerdown');
            report('a call in `pointerdown`, Firefox ' + version + ', no picker', [await settle(picked, 400), await settle(picked, 400)], ['pending', 'rejected SecurityError']);
        }

        // Pale Moon and SeaMonkey name a recent Firefox, but have the rules of Firefox before 66: a timer opens a picker, and a block is told.
        for (const [name, tail] of [['Pale Moon', 'Goanna/6.9 Firefox/140.0 PaleMoon/34.0.0'], ['SeaMonkey', 'Firefox/140.0 SeaMonkey/2.53.25']]) {
            const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 ' + tail;
            const env = load(ua, {copies: false});
            const picked = env.kit.filepicker();
            const outcome = [await settle(picked, 700), env.inputs[0].open];
            choose(env.inputs[0], 'a.txt');
            report('a timer after a click, ' + name, [outcome, await settle(picked, 15)], [OPEN, file('a.txt')]);
            const blocked = load(ua, {copies: false, noPicker: true, tellsBlocked: true});
            report('no gesture, ' + name, [await settle(blocked.kit.filepicker(), 15), blocked.heard()], ['rejected SecurityError', []]);
        }

        // A script calls while the picker of an earlier timer is open, and `copy` has turned to no meanwhile.
        for (const [name, ua] of [['Firefox 84', GECKO(84)], ['Firefox 74, macOS', MACFOX(74)]]) {
            const options = {copies: true};
            const env = load(ua, options);
            const first = env.kit.filepicker();
            options.focused = /Mac/.test(ua);
            env.emit(options.focused ? 'mouseleave' : 'blur', {clientX: 5, clientY: 5});
            env.wait(6000);
            options.copies = false;
            const second = env.kit.filepicker();
            const before = await settle(second, 15);
            choose(env.inputs[0], 'a.txt');
            report('a second call while the picker is open, ' + name, [before, await settle(first, 15), await settle(second, 15)], ['pending', file('a.txt'), 'resolved []']);
        }

        // Chrome opens the second folder picker only when it has read the first folder, however long that takes with the page in front.
        {
            const options = {copies: 'unknown'};
            const env = load(WINDOWS(40), options);
            let first;
            env.listen('click', () => { first = first || env.kit.filepicker({directory: true}); });
            env.emit('click');
            options.focused = false;
            env.emit('blur');
            const second = env.kit.filepicker({directory: true});
            env.wait(3000);
            options.focused = true;
            env.emit('focus');
            const reading = await settle(second, 700);
            choose(env.inputs[0], 'a.txt');
            options.focused = false;
            env.emit('blur');
            const listed = await settle(first, 15);
            choose(env.inputs[1], 'b.txt');
            report('two folders, the first read for 7 s, Chrome 40', [reading, listed, await settle(second, 15)], ['pending', file('a.txt'), file('b.txt')]);
        }

        // Up to 84 a click in the page around a frame counts for the frame too, though `copy` says no there. From 85 on it goes by the frame alone.
        for (const [name, ua, around, expected] of [['Firefox 74', GECKO(74), true, OPEN], ['Firefox 84, macOS', MACFOX(84), true, OPEN], ['Firefox 84, no click', GECKO(84), false, ['pending', 'rejected SecurityError']], ['Firefox 85', GECKO(85), true, ['pending', 'rejected SecurityError']]]) {
            const env = load(ua, {copies: false, copiesAround: around, frame: true});
            const picked = env.kit.filepicker();
            report('a click in the page around the frame, ' + name, [await settle(picked, 15), typeof expected[1] === 'boolean' ? env.inputs[0].open : await settle(picked, 150)], expected);
        }

        // `touchend` is a gesture, also in a browser that was built without the copy command.
        {
            const env = load(CHROME(47), {copies: 'unknown'});
            let picked;
            env.listen('touchend', () => { picked = env.kit.filepicker(); });
            env.emit('touchend');
            report('a call in `touchend`, Chrome 47 without the copy command', [await settle(picked, 15), env.inputs[0].open], OPEN);
        }

        // A refusal leaves nothing behind that the next call could wait for, and a click ends every call that waits.
        {
            const env = load(GECKO(65), {copies: false, noPicker: true, tellsBlocked: true});
            report('two refused calls, Firefox 65', [await settle(env.kit.filepicker(), 15), await settle(env.kit.filepicker(), 15), env.heard()], ['rejected SecurityError', 'rejected SecurityError', []]);
            const queue = load(CHROME(112), {navigator: active()});
            const calls = [queue.kit.filepicker(), queue.kit.filepicker(), queue.kit.filepicker()];
            let next;
            queue.wait(3000);
            queue.listen('click', () => { next = queue.kit.filepicker(); });
            queue.emit('click');
            report('a click ends three calls, Chrome 112', [await settle(calls[0], 15), await settle(calls[1], 15), await settle(calls[2], 15), await settle(next, 5)], ['resolved []', 'resolved []', 'resolved []', 'pending']);
        }

        // Opera 12 has no `document.hasFocus`, so only the focus itself tells of a cancel.
        {
            const env = load('Opera/9.80 (Windows NT 6.1; WOW64) Presto/2.12.388 Version/12.16', {hasNoFocus: true});
            const picked = env.kit.filepicker();
            env.wait(3000);
            env.emit('focus');
            report('a cancel, Opera 12', await settle(picked, 150), 'resolved []');
        }

        // Internet Explorer on Windows Phone 8.1 names WebKit 537.
        {
            const env = load('Mozilla/5.0 (Mobile; Windows Phone 8.1; Android 4.0; ARM; Trident/7.0; Touch; rv:11.0; IEMobile/11.0; NOKIA; Lumia 520) like iPhone OS 7_0_3 Mac OS X AppleWebKit/537 (KHTML, like Gecko) Mobile Safari/537', {copies: false});
            let picked;
            env.listen('click', () => { picked = env.kit.filepicker(); });
            env.emit('click');
            report('a click, Internet Explorer on Windows Phone 8.1', [await settle(picked, 15), env.inputs[0].open], OPEN);
        }

        // In a sandboxed frame the blank frame cannot be asked.
        {
            const env = load(SAFARI('26.3'), {navigator: INACTIVE, copies: false, sandboxed: true, noPicker: true});
            const picked = env.kit.filepicker();
            const late = load(SAFARI('26.3'), {navigator: active(), copies: false, sandboxed: true, showsPicker: true});
            const timer = late.kit.filepicker();
            report('a sandboxed frame, Safari 26.3', [await settle(picked, 420), await settle(picked, 200), await settle(timer, 5), late.inputs[0].shown === true], ['pending', 'rejected SecurityError', 'pending', true]);
        }

        // A refused call leaves the ones before and after it alone.
        {
            const navigator = active();
            const env = load(CHROME(112), {navigator});
            const first = env.kit.filepicker();
            await sleep(5);
            navigator.userActivation.isActive = false;
            const refused = [await settle(env.kit.filepicker(), 15), await settle(env.kit.filepicker(), 15)];
            const waiting = await settle(first, 15);
            choose(env.inputs[0], 'b.txt');
            const outcome = await settle(first, 15);
            navigator.userActivation.isActive = true;
            const next = env.kit.filepicker();
            choose(env.inputs[3], 'c.txt');
            report('a refused call between two others, Chrome 112', [refused, waiting, outcome, await settle(next, 15), env.heard()], [['rejected SecurityError', 'rejected SecurityError'], 'pending', file('b.txt'), file('c.txt'), []]);
        }

        // The first call spends the gesture: the second one, on the same click, is not refused but ends with it.
        for (const [name, ua, options] of [['Chrome 150', CHROME(150), {}], ['Firefox 162', GECKO(162), {noOpen: true}], ['Safari 27', SAFARI('27.0'), {copies: true, noOpen: true}]]) {
            const navigator = active();
            const env = load(ua, {...options, navigator});
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker()); navigator.userActivation.isActive = false; calls.push(env.kit.filepicker()); });
            env.emit('click');
            await sleep(5);
            const waiting = [await settle(calls[0], 10), await settle(calls[1], 10), env.inputs[1].open];
            choose(env.inputs[0], 'd.txt');
            report('a spent gesture, ' + name, [waiting, await settle(calls[0], 10), await settle(calls[1], 10)], [['pending', 'pending', false], file('d.txt'), 'resolved []']);
        }

        // A tap on a label makes two clicks, one on the label's text and one on its control. Firefox gives them two times.
        for (const [name, ua, options, second] of [
            ['Firefox 65', GECKO(65), {}, 'resolved []'], ['Firefox 90', GECKO(90), {}, 'resolved []'], ['Firefox 91', GECKO(91), {noOpen: true}, 'resolved []'], ['Firefox 119', GECKO(119), {noOpen: true}, 'resolved []'], ['Safari 15.6', SAFARI('15.6'), {copies: true}, 'resolved []'],
            ['Chrome 112', CHROME(112), {navigator: active()}, file('f.txt')], ['Chrome 113', CHROME(113), {navigator: active()}, file('f.txt')],
        ]) {
            const env = load(ua, options);
            const control = {tagName: 'INPUT', parentNode: null};
            const label = {tagName: 'LABEL', parentNode: null, control};
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker()); });
            env.emit('click', {target: {tagName: 'SPAN', parentNode: label}, timeStamp: 5});
            await null;
            env.emit('click', {target: control, timeStamp: 9});
            await sleep(5);
            choose(env.inputs[0], 'e.txt');
            const first = await settle(calls[0], 15);
            if (second !== 'resolved []') choose(env.inputs[1], 'f.txt');
            report('a tap on a label, ' + name, [first, await settle(calls[1], 15), calls.length], [file('e.txt'), second, 2]);
        }
        // One picker at a time: a call that comes while the first one's picker is on its way or open waits for it, also from a timer. Chromium to 149 queues the pickers, so there each call has its own.
        for (const [name, ua, options, own] of [
            ['Firefox 65', GECKO(65), {}, false], ['Firefox 90', GECKO(90), {}, false], ['Firefox 115', GECKO(115), {noOpen: true}, false], ['Firefox 162', GECKO(162), {navigator: active()}, false], ['Safari 15.6', SAFARI('15.6'), {copies: true}, false],
            ['Safari 16.4', SAFARI('16.4'), {copies: true, navigator: active(), noOpen: true}, false], ['iOS 17.5', UA.ios, {copies: true, navigator: active(), noOpen: true}, false], ['Chrome 150', CHROME(150), {navigator: active()}, false],
            ['Chrome 71', CHROME(71), {copies: true}, true], ['Chrome 112', CHROME(112), {navigator: active()}, true], ['Chrome 113', CHROME(113), {navigator: active()}, true],
        ]) {
            for (const [kind, second] of [
                ['a double click', (env, call) => { env.wait(200); env.emit('click'); }],
                ['a timer of 100 ms', (env, call) => { env.wait(100); call(); }],
                ['a timer of 3 s, the picker is open', (env, call) => { env.wait(3000); options.focused = false; call(); }],
            ]) {
                const env = load(ua, options);
                const calls = [];
                const call = () => { calls.push(env.kit.filepicker()); };
                env.listen('click', () => { if (calls.length === 0 || /click/.test(kind)) call(); });
                env.emit('click');
                await sleep(5);
                second(env, call);
                await sleep(5);
                choose(env.inputs[0], 'm.txt');
                const first = await settle(calls[0], 15);
                const waiting = own ? await settle(calls[1], 15) : '';
                if (own) choose(env.inputs[1], 'n.txt');
                delete options.focused;
                report('the second call by ' + kind + ', ' + name, [first, waiting, await settle(calls[1], 15), calls.length], [file('m.txt'), own ? 'pending' : '', own ? file('n.txt') : 'resolved []', 2]);
            }
        }

        // A call that was made on no event of the user may have no picker, so it does not keep the user's first click from one.
        for (const [name, ua, options] of [['Firefox 115', GECKO(115), {noOpen: true}], ['Firefox 128', GECKO(128), {navigator: {userActivation: {isActive: false, hasBeenActive: false}}, noOpen: true}], ['Safari 9', SAFARI('9.1'), {copies: 'unknown'}]]) {
            const env = load(ua, options);
            const calls = [env.kit.filepicker()];
            env.listen('click', () => { calls.push(env.kit.filepicker()); });
            env.wait(300);
            if (options.navigator) options.navigator.userActivation.isActive = true;
            env.emit('click');
            await sleep(5);
            choose(env.inputs[1], 'o.txt');
            report('a click right after a call without one, ' + name, [await settle(calls[1], 15), env.inputs[1].open], [file('o.txt'), true]);
        }

        // Where the inputs tell of no cancel, a call on a later click still ends the one before.
        for (const [name, ua, options] of [['Firefox 90', GECKO(90), {}], ['Safari 15.6', SAFARI('15.6'), {copies: true}], ['Chrome 112', CHROME(112), {navigator: active()}]]) {
            const env = load(ua, {...options, noOpen: true});
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker()); });
            env.emit('click');
            env.wait(1000);
            env.emit('click');
            const waiting = [await settle(calls[0], 10), await settle(calls[1], 10)];
            choose(env.inputs[1], 'h.txt');
            report('a call on a later click, ' + name, [waiting, await settle(calls[1], 10)], [['resolved []', 'pending'], file('h.txt')]);
        }

        // `await filepicker(); await filepicker()`: WebKit is done with the first picker only when `change` or `cancel` is over.
        for (const [name, ua, options, during] of [['Safari 16.4', SAFARI('16.4'), {copies: true, noOpen: true}, false], ['iOS 27', IPHONE('27.0'), {copies: true, noOpen: true}, false], ['Firefox 162', GECKO(162), {navigator: active()}, true]]) {
            for (const type of ['change', 'cancel']) {
                const env = load(ua, options);
                let handling = false;
                const seen = [];
                const picked = env.kit.filepicker().then(() => { seen.push(handling); return env.kit.filepicker(); });
                handling = true;
                if (type === 'change') choose(env.inputs[0], 'p.txt'); else env.inputs[0].emit('cancel');
                for (let i = 0; i < 5; i++) await null;
                handling = false;
                await sleep(5);
                if (env.inputs[1]) choose(env.inputs[1], 'q.txt');
                report('one after the other, ' + name + ', ' + type, [seen, await settle(picked, 15)], [[during], file('q.txt')]);
            }
        }

        // The focus of the first picker can come after its file, when the next picker is already on its way: it is no cancel of that one.
        for (const [name, ua, options, picker] of [['Firefox 90', GECKO(90), {}, {}], ['Safari 15.6', SAFARI('15.6'), {copies: true}, {}], ['Firefox 128, a folder', GECKO(128), {navigator: active(), noOpen: true}, {directory: true}], ['Chrome 112', CHROME(112), {navigator: active()}, {}]]) {
            const env = load(ua, options);
            const picked = env.kit.filepicker().then(() => env.kit.filepicker(picker));
            env.wait(3000);
            choose(env.inputs[0], 'r.txt');
            await sleep(5);
            env.emit('focus');
            options.focused = false;
            const open = await settle(picked, 150);
            env.wait(3000);
            options.focused = true;
            env.emit('focus');
            report('the focus of the picker before, ' + name, [open, await settle(picked, 150)], ['pending', 'resolved []']);
        }

        // Chromium to 112 opens the next picker only when the folder before it has been read, long after the focus.
        {
            const env = load(CHROME(112), {navigator: active()});
            const calls = [env.kit.filepicker({directory: true}), env.kit.filepicker()];
            env.wait(2000);
            env.emit('focus');
            const reading = [await settle(calls[0], 150), await settle(calls[1], 5)];
            choose(env.inputs[0], 's.txt');
            choose(env.inputs[1], 't.txt');
            report('a slow folder, then a file, Chrome 112', [reading, await settle(calls[0], 15), await settle(calls[1], 15), env.heard()], [['pending', 'pending'], file('s.txt'), file('t.txt'), []]);
        }

        // A call made in `then()` of the first one does not end the second one, which waits for its picker.
        {
            const env = load(CHROME(112), {navigator: active()});
            const calls = [];
            env.listen('click', () => { calls.push(env.kit.filepicker().then(() => env.kit.filepicker()), env.kit.filepicker()); });
            env.emit('click');
            env.wait(3000);
            choose(env.inputs[0], 'u.txt');
            const waiting = await settle(calls[1], 15);
            choose(env.inputs[1], 'v.txt');
            choose(env.inputs[2], 'w.txt');
            report('two calls on a click, a third one after the first, Chrome 112', [waiting, await settle(calls[1], 15), await settle(calls[0], 15)], ['pending', file('v.txt'), file('w.txt')]);
        }

        // Chrome to 112 opens the second picker when the first has closed: the focus between the two is no cancel of the second.
        for (const chosen of [true, false]) {
            const options = {};
            const env = load(CHROME(112), options);
            const calls = [env.kit.filepicker(), env.kit.filepicker()];
            await sleep(15);
            env.emit('focus');
            options.focused = false;
            const between = [await settle(calls[0], 150), await settle(calls[1], 5)];
            env.wait(3000);
            if (chosen) choose(env.inputs[1], 'i.txt');
            options.focused = true;
            env.emit('focus');
            report('the second picker, Chrome 112, ' + (chosen ? 'a file' : 'a cancel'), [between, await settle(calls[1], 150), await settle(calls[0], 150), env.heard()], [['pending', 'pending'], chosen ? file('i.txt') : 'resolved []', 'resolved []', []]);
        }
    }

    // On Android the second picker can lie over a page that stays in front: the chooser of the system, Chrome's own list of photos.
    {
        const choose = (input, name) => { input.files = {length: 1, 0: {name}}; input.value = name; input.onchange(); };
        const file = (name) => 'resolved [{"name":"' + name + '"}]';
        const PHONE = 'Mozilla/5.0 (Android 9; Mobile; rv:90.0) Gecko/90.0 Firefox/90.0';
        const comes = {
            'the focus, then the file': (env) => { env.emit('focus'); choose(env.inputs[0], 'a.txt'); },
            'the file, then the focus': (env) => { choose(env.inputs[0], 'a.txt'); env.emit('focus'); },
        };
        for (const [name, ua, options] of [['Chrome 43', CHROME(43), {copies: true}], ['Chrome 112', CHROME(112), {navigator: ACTIVE}]]) {
            for (const [order, close] of Object.entries(comes)) {
                const env = load(ua, options);
                const calls = [env.kit.filepicker(), env.kit.filepicker()];
                env.wait(3000);
                close(env);
                const between = [await settle(calls[0], 5), await settle(calls[1], 250)];
                env.wait(3000);
                choose(env.inputs[1], 'b.txt');
                report('a chooser over the page, two calls, ' + name + ', ' + order, [between, await settle(calls[1], 15), env.heard()], [[file('a.txt'), 'pending'], file('b.txt'), []]);
            }
            const env = load(ua, options);
            const calls = [env.kit.filepicker(), env.kit.filepicker()];
            env.wait(3000);
            env.emit('focus');
            const between = [await settle(calls[0], 150), await settle(calls[1], 100)];
            env.wait(3000);
            env.emit('focus');
            report('a chooser over the page, both cancelled, ' + name, [between, await settle(calls[1], 150), env.heard()], [['resolved []', 'pending'], 'resolved []', []]);
        }
        for (const [name, ua, options] of [['Firefox 90', PHONE, {copies: true}], ['Chrome 112', CHROME(112), {navigator: ACTIVE}]]) {
            const env = load(ua, options);
            const picked = env.kit.filepicker().then(() => env.kit.filepicker());
            env.wait(3000);
            choose(env.inputs[0], 'a.txt');
            await sleep(5);
            env.emit('focus');
            const open = await settle(picked, 250);
            env.wait(3000);
            choose(env.inputs[1], 'b.txt');
            report('a chooser over the page, one after the other, ' + name, [open, await settle(picked, 15), env.heard()], ['pending', file('b.txt'), []]);
        }
    }

    // Windows has no map app any more: the web map opens at once. Google Maps' search URL has no zoom.
    {
        const {kit} = load(UA.windows);
        const {attempts} = await run((onAttempt) => kit.map({query: 'Seoul', zoom: 15, onAttempt}));
        const {attempts: route} = await run((onAttempt) => kit.map({directions: {origin: 'A & B', destination: [37.5, 127]}, onAttempt}));
        const {attempts: arrival} = await run((onAttempt) => kit.map({directions: {destination: 'Seoul Station'}, onAttempt}));
        const urls = (list) => list.map((attempt) => attempt.by + ' ' + attempt.url);
        report('map route, Windows', [urls(route), urls(arrival)], [['fallback https://www.google.com/maps/dir/?api=1&destination=37.5,127&origin=A%20%26%20B'], ['fallback https://www.google.com/maps/dir/?api=1&destination=Seoul%20Station']]);
        report('map, Windows', urls(attempts), ['fallback https://www.google.com/maps/search/?api=1&query=Seoul']);
    }

    // The body keeps no tabindex after the focus was asked back.
    {
        const {kit, attributes} = load(UA.windows, {focused: false});
        await run(() => kit.telephone({to: '1'}));
        report('no tabindex left', attributes, {});
    }

    // A failed lookup is asked again after 30 seconds, a missing app after an hour; utils.* ask a failed one again at once.
    {
        let status = 0;
        const log = [];
        function XMLHttpRequest() {
            const xhr = this;
            xhr.withCredentials = false;
            xhr.open = (method, url, async) => { xhr.async = async; log.push(async ? 'async' : 'sync'); };
            xhr.send = () => { xhr.readyState = 4; xhr.status = status; xhr.responseText = status === 200 ? '{"resultCount":0,"results":[]}' : 'busy'; if (xhr.async) setTimeout(xhr.onreadystatechange, 1); };
        }
        const env = load(UA.ios, {globals: {XMLHttpRequest}});
        const app = () => run(() => env.kit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.none', allowWebStore: true, timeout: 5}}));
        const count = async (call) => { const before = log.length; await call(); return log.length - before; };
        const seen = [await count(app), await count(app)];
        env.wait(30001); status = 503; seen.push(await count(app));
        status = 200; seen.push(await count(() => env.kit.utils.getTrackId('com.example.none')), await count(() => env.kit.utils.getTrackId('com.example.none')));
        env.wait(30001); seen.push(await count(app));
        env.wait(1000 * 60 * 60); seen.push(await count(app));
        report('failed and empty lookups', seen, [1, 0, 1, 1, 0, 0, 1]);
    }

    console.log(checks + ' checks' + (failures ? ', ' + failures + ' failed' : ''));
    if (failures === 0) process.exitCode = 0;
})();
