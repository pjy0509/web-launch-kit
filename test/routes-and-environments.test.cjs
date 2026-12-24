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
        for (const type of ['wifi', 'toString']) {
            const {kit, fired} = load(MACOS('13.2'));
            report('unknown pane: ' + type, [await settle(kit.setting(type), 50), fired], ['rejected Error', []]);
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

    // The same URL in a hidden iframe: never in Blink on Android, where it closes the
    // "Leave Incognito mode?" prompt and opens the app twice from a WebView.
    {
        const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
        const cases = [
            ['Chrome 133', chrome, false],
            ['Chrome 28 (first with Blink)', 'Mozilla/5.0 (Linux; Android 4.2.2; Nexus 4 Build/JDQ39) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/28.0.1500.64 Mobile Safari/537.36', false],
            ['Chrome 27 (WebKit)', 'Mozilla/5.0 (Linux; Android 4.2.2; Nexus 4 Build/JDQ39) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/27.0.1453.90 Mobile Safari/537.36', true],
            ['Samsung Internet', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36', false],
            ['Android WebView', 'Mozilla/5.0 (Linux; Android 14; Pixel 2 Build/UE1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36', false],
            ['Firefox for Android', 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', true],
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
