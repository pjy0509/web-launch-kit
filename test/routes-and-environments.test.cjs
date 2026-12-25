// The URL each method fires, and how it settles, per OS, browser and version, against the
// built UMD inside a vm with mocked globals. Run: npm test (build first).
const fs = require('fs');
const vm = require('vm');

const IOS = (version, rest) => 'Mozilla/5.0 (iPhone; CPU iPhone OS ' + version.replace(/\./g, '_') + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' + rest;
const CHROME = (version) => 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + version + '.0.0.0 Mobile Safari/537.36';
const MACOS = (version) => 'Mozilla/5.0 (Macintosh; Intel Mac OS X ' + version.replace(/\./g, '_') + ') AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Safari/605.1.15';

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

// Timers run ten times as fast. Every navigation, frame source and clicked link is recorded in `fired`; `inputs` holds the file inputs made.
function load(ua, options = {}) {
    const fired = [];
    const inputs = [];
    const listeners = {};
    const attributes = {};
    const store = {};
    const on = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
    const off = (type, fn) => { listeners[type] = (listeners[type] || []).filter((one) => one !== fn); };

    function createElement(tag) {
        const element = {tag, tagName: tag.toUpperCase(), nodeType: 1, style: {}, value: '', files: null, setAttribute() {}, addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, select() {}, appendChild() {}};
        const press = () => {
            if (tag === 'a') fired.push(element.href);
            if (tag === 'input' && typeof element.onclick === 'function') element.onclick();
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
            inputs.push(element);
        }
        return element;
    }

    const document = {
        title: 't', hidden: false, visibilityState: 'visible', referrer: '',
        addEventListener: on, removeEventListener: off, createElement,
        createEvent: () => ({initMouseEvent() {}, initEvent() {}}), querySelector: () => null, hasFocus: () => options.focused !== false,
        body: {
            appendChild(node) { if (node.tag === 'iframe') fired.push('iframe ' + node.src); }, removeChild() {}, focus() {},
            hasAttribute: (name) => name in attributes, setAttribute(name, value) { attributes[name] = value; }, removeAttribute(name) { delete attributes[name]; },
        },
    };
    let now = 1000000;
    class Clock extends Date { constructor(...args) { if (args.length) super(...args); else super(now); } static now() { return now; } }
    const page = {href: options.href || 'https://example.com/page'};
    const ctx = {
        console, setTimeout: (fn, ms) => setTimeout(fn, ms / 10), clearTimeout, Promise, Date: Clock, Math, JSON, Error, TypeError, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, decodeURIComponent,
        navigator: Object.assign({userAgent: ua, platform: '', maxTouchPoints: 0}, options.navigator),
        document, addEventListener: on, removeEventListener: off, focus() {},
        location: {get href() { return page.href; }, set href(value) { fired.push(String(value)); }},
        sessionStorage: {getItem: (key) => key in store ? store[key] : null, setItem(key, value) { store[key] = String(value); }, removeItem(key) { delete store[key]; }},
    };
    ctx.window = ctx; ctx.top = ctx; ctx.self = ctx; ctx.globalThis = ctx;
    Object.assign(ctx, options.globals);
    vm.createContext(ctx);
    vm.runInContext(BUNDLE, ctx);

    return {
        kit: ctx.LaunchKit.default, fired, inputs, attributes, page,
        emit: (type) => (listeners[type] || []).slice().forEach((fn) => fn({type})),
        wait: (ms) => { now += ms; },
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
    return Promise.race([promise.then((value) => 'resolved ' + JSON.stringify(value), (error) => 'rejected ' + (error && (error.code || error.name))), sleep(ms).then(() => 'pending')]);
}

let checks = 0;

function report(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    checks++;
    console.log(ok ? 'PASS' : 'FAIL', name);
    if (!ok) { console.log('  actual  ', JSON.stringify(actual), '\n  expected', JSON.stringify(expected)); process.exitCode = 1; }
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
            for (const name of Object.keys(calls)) {
                const {kit, fired} = load(ua);
                await run((onAttempt) => kit.app({android: {...calls[name], timeout: 20}, onAttempt}));
                report('Firefox for Android ' + version + ', ' + name, fired, expected[name]);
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

    // Threads has no way out by `x-safari-`; an iPad app's web view (no version in its UA) is taken for a current one.
    {
        report('Threads', await settle(load(UA.threads).kit.escapeWebview(), 100), 'rejected no-escape-route');
        const ipad = load(UA.ipadWebview, {navigator: {standalone: false, maxTouchPoints: 5}});
        const {attempts} = await run((onAttempt) => ipad.kit.app({ios: {universal: 'https://a.com/', timeout: 20}, onAttempt}));
        const sms = ipad.kit.message({to: '1', body: 'a'});
        report('iPad web view', [ipad.kit.utils.canOpenUniversal, ipad.kit.utils.canEscapeWebview, attempts[0].by, ipad.fired[ipad.fired.length - 2]], [true, true, 'universal', 'sms:1&body=a']);
        await settle(sms, 300);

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
        await sleep(15);
        env.emit('click');
        report('late files: ' + name, [waiting, await settle(chosen, 50), await settle(cancelled, 50)], ['pending', 'resolved [{"name":"b.txt"}]', 'resolved []']);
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
            ['13.2', 'general', PANE + 'com.apple.systempreferences.GeneralSettings'], ['10.15.7', 'general', PANE],
            ['13.2', 'battery', PANE + 'com.apple.Battery-Settings.extension'], ['10.15.7', 'battery', PANE + 'com.apple.preference.battery'], ['10.14.6', 'battery', PANE + 'com.apple.preference.energysaver'],
            ['10.14', 'appearance', PANE + 'com.apple.preference.general'], ['10.13', 'appearance', PANE], ['10.15.7', 'network', PANE + 'com.apple.preference.network'],
        ]) report('macOS ' + version + ' ' + type, first(MACOS(version), type), expected);
        report('Windows display', first(UA.windows, 'display'), 'ms-settings:display');
        report('Android battery', first(UA.android, 'battery'), 'intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end');
        const SETTINGS = (action) => 'intent:#Intent;action=android.settings.' + action + ';end';
        const all = async (ua, type) => { const {kit, fired} = load(ua); return [await settle(kit.setting(type), 600), fired]; };
        report('Android general', await all(UA.android, 'general'), ['rejected Error', [SETTINGS('SETTINGS')]]);
        report('Android accounts', await all(UA.android, 'accounts'), ['rejected Error', [SETTINGS('SYNC_SETTINGS'), SETTINGS('SETTINGS')]]);
        report('Android storage', await all(UA.android, 'storage'), ['rejected Error', [SETTINGS('INTERNAL_STORAGE_SETTINGS'), SETTINGS('SETTINGS'), SETTINGS('DEVICE_INFO_SETTINGS')]]);
        // As the user agent names version and model, then as the Client Hints do: Chrome writes "Android 10; K" on every phone.
        const phone = (os) => 'Mozilla/5.0 (Linux; Android ' + os + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36';
        const hints = (platformVersion, model) => ({navigator: {userAgentData: {getHighEntropyValues: () => Promise.resolve({platform: 'Android', platformVersion, mobile: true, brands: [], model})}}});
        const REDUCED = phone('10; K');
        // "Desktop site": the page's user agent is a desktop's, a shared worker still has the browser's own.
        const desktopSite = (original) => ({globals: {orientation: 0, Blob: function () {}, URL: {createObjectURL: () => 'blob:x', revokeObjectURL() {}}, SharedWorker: function () { const port = this.port = {}; setTimeout(() => port.onmessage({data: {userAgent: original}}), 1); }}});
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
            ['"Android 10; K" without hints', REDUCED, {}, [true, true]], ['"Android 10; K; wv" without hints', phone('10; K; wv'), {}, [true, true]],
            ['"Android 10; KFTRWI", a Fire tablet', phone('10; KFTRWI'), {}, [false, false]],
            ['hints: 10', REDUCED, hints('10.0.0', 'SM-G981B'), [true, false]], ['hints: 13, Galaxy', REDUCED, hints('13.0.0', 'SM-S911B'), [true, false]], ['hints: 13, no model', REDUCED, hints('13.0.0', ''), [true, false]],
            ['hints: 13, Pixel 7', REDUCED, hints('13.0.0', 'Pixel 7'), [true, true]], ['hints: 13, Pixel 4', REDUCED, hints('13.0.0', 'Pixel 4'), [true, false]], ['hints: 13, Pixel 4a', REDUCED, hints('13.0.0', 'Pixel 4a'), [true, true]],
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
        const PANES = 'INTERNAL_STORAGE_SETTINGS SETTINGS DEVICE_INFO_SETTINGS';
        for (const [version, model, type, expected] of [
            ['14.0.0', 'CPH2585', 'storage', 'DEVICE_INFO_SETTINGS'], ['16.0.0', 'CPH2767', 'storage', 'DEVICE_INFO_SETTINGS'], ['14.0.0', 'RMX3867', 'storage', 'DEVICE_INFO_SETTINGS'], ['17.0.0', 'CPH2999', 'storage', PANES],
            ['16.0.0', 'V2545', 'storage', ''], ['15.0.0', 'V2437', 'storage', PANES], ['17.0.0', 'V2700', 'storage', PANES], ['16.0.0', 'V20401', 'storage', PANES],
            ['14.0.0', '2312DRA50I', 'accounts', ''], ['16.0.0', '25098RA98I', 'accounts', ''], ['17.0.0', '27000RA00G', 'accounts', 'SYNC_SETTINGS SETTINGS'],
            ['14.0.0', '2211133G', 'accounts', ''], ['14.0.0', '22071212AG', 'accounts', ''], ['14.0.0', 'M2011K2G', 'accounts', ''], ['14.0.0', '2014', 'accounts', 'SYNC_SETTINGS SETTINGS'], ['14.0.0', 'm2467', 'accounts', 'SYNC_SETTINGS SETTINGS'],
             ['14.0.0', 'SM-S921B', 'accounts', 'SYNC_SETTINGS SETTINGS'],
            ['14.0.0', 'SM-S921B', 'storage', PANES], ['14.0.0', '', 'storage', PANES], ['14.0.0', 'CPH2585', 'general', ''], ['16.0.0', 'RMX5107', 'general', ''], ['17.0.0', 'CPH2999', 'general', 'SETTINGS'], ['15.0.0', 'V2437', 'general', ''], ['16.0.0', 'V2545', 'general', 'SETTINGS'],
            ['15.0.0', 'CPH2721', 'storage', 'DEVICE_INFO_SETTINGS'], ['16.0.0', 'RMX5107', 'storage', 'DEVICE_INFO_SETTINGS'], ['15.0.0', '24090RA29I', 'accounts', ''],
            // The battery screen closes at once on Oppo and Realme with 14, not on OnePlus, which has models in CPH too.
            ['14.0.0', 'CPH2505', 'battery', 'IGNORE_BATTERY_OPTIMIZATION_SETTINGS'], ['14.0.0', 'RMX3867', 'battery', 'IGNORE_BATTERY_OPTIMIZATION_SETTINGS'], ['14.0.0', 'CPH2585', 'battery', 'BATTERY_SAVER_SETTINGS SETTINGS'],
            ['14.0.0', 'CPH2807', 'battery', 'BATTERY_SAVER_SETTINGS SETTINGS'], ['15.0.0', 'CPH2721', 'battery', 'BATTERY_SAVER_SETTINGS SETTINGS'], ['14.0.0', '', 'battery', 'BATTERY_SAVER_SETTINGS SETTINGS'],
            ['16.0.0', 'V2545', 'language', ''], ['15.0.0', 'V2437', 'language', 'LOCALE_SETTINGS SETTINGS'], ['17.0.0', 'V2700', 'language', 'LOCALE_SETTINGS SETTINGS'], ['16.0.0', 'V2545', 'battery', 'BATTERY_SAVER_SETTINGS SETTINGS'],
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

        // canOpenSetting(type) for every pane, and setting(type) with it: where it is `false` nothing is fired.
        for (const [name, ua, options, expected] of [
            ['OnePlus 14', REDUCED, hints('14.0.0', 'CPH2585'), 'general'], ['OnePlus 16', REDUCED, hints('16.0.0', 'CPH2767'), 'general'], ['OnePlus 17', REDUCED, hints('17.0.0', 'CPH2767'), ''],
            ['Oppo 14', REDUCED, hints('14.0.0', 'CPH2505'), 'general'], ['Realme 16', REDUCED, hints('16.0.0', 'RMX5107'), 'general'], ['Realme 17', REDUCED, hints('17.0.0', 'RMX5107'), ''],
            ['Vivo 14', REDUCED, hints('14.0.0', 'V2318'), 'general'], ['Vivo 15', REDUCED, hints('15.0.0', 'V2437'), 'general'], ['Vivo 16', REDUCED, hints('16.0.0', 'V2545'), 'language storage'], ['Vivo 17', REDUCED, hints('17.0.0', 'V2545'), ''],
            ['Xiaomi 14', REDUCED, hints('14.0.0', '2312DRA50I'), 'accounts'], ['Xiaomi 16', REDUCED, hints('16.0.0', '25098RA98I'), 'accounts'], ['Xiaomi 17', REDUCED, hints('17.0.0', '25098RA98I'), ''],
            ['Pixel 14', REDUCED, hints('14.0.0', 'Pixel 8'), ''], ['Galaxy 17', REDUCED, hints('17.0.0', 'SM-S931B'), ''], ['moto 14', REDUCED, hints('14.0.0', 'motorola edge 50 fusion'), ''], ['no model, 14', REDUCED, hints('14.0.0', ''), ''],
            ['Android 13 Galaxy', phone('13; SM-S911B'), {}, 'all'], ['Firefox on Android 14', FIREFOX(14), {}, 'all'], ['iOS', UA.ios, {}, 'all'], ['Windows', UA.windows, {}, ''], ['macOS 13', MACOS('13.2'), {}, ''],
        ]) {
            const panes = await Promise.all(Object.values(load(ua, options).kit.SettingType).map(async (type) => {
                const {kit, fired} = load(ua, options);
                await new Promise((resolve) => setTimeout(resolve, 5));
                const open = kit.utils.canOpenSetting(type);
                const outcome = await settle(kit.setting(type), 600);
                return {type, open, wrong: open ? fired.length === 0 : fired.length !== 0 || outcome !== 'rejected Error'};
            }));
            const closed = panes.filter((pane) => !pane.open).map((pane) => pane.type);
            report('closed panes, ' + name, [closed.length === 10 ? 'all' : closed.join(' '), panes.filter((pane) => pane.wrong)], [expected, []]);
        }
        {
            const {kit} = load(REDUCED, hints('16.0.0', '25098RA98I'));
            report('accounts before the hints are in', kit.utils.canOpenSetting('accounts'), true);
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

    // Google Maps' search URL has no zoom.
    {
        const {kit} = load(UA.windows);
        const {attempts} = await run((onAttempt) => kit.map({query: 'Seoul', zoom: 15, onAttempt}));
        report('map zoom', attempts.map((attempt) => attempt.url), ['bingmaps:?where=Seoul&lvl=15', 'https://www.google.com/maps/search/?api=1&query=Seoul']);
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

    console.log(checks + ' checks');
})();
