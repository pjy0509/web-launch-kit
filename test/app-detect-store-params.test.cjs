// storeParams + detectInstalled, against the built UMD inside a vm-mocked
// Android Chrome. Run: npm test (builds are a prerequisite).
// The UMD global is a namespace; the instance rides `.default`.
const fs = require('fs');
const vm = require('vm');

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36';

function makeContext({relatedApps, manifest}) {
    const listeners = {};
    const doc = {
        title: 't', hidden: false, visibilityState: 'visible', referrer: '',
        addEventListener: (t, f) => {(listeners[t] = listeners[t] || []).push(f);},
        removeEventListener: () => {},
        createElement: () => ({style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, removeEventListener() {}, remove() {}, click() {}, contentWindow: {}}),
        createEvent: () => ({initMouseEvent() {}}),
        querySelector: (sel) => (manifest && sel.indexOf('manifest') !== -1) ? {rel: 'manifest'} : null,
        body: {appendChild() {}, removeChild() {}},
        documentElement: {appendChild() {}, removeChild() {}},
        head: {appendChild() {}, removeChild() {}},
    };
    const nav = {userAgent: UA, platform: 'Linux armv8l'};
    if (relatedApps !== undefined) nav.getInstalledRelatedApps = () => Promise.resolve(relatedApps);
    const ctx = {
        console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Date, Math, JSON, Error, TypeError, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, decodeURIComponent,
        navigator: nav, document: doc, location: {href: 'https://appatlas.dev/aB3kM9p', assign() {}, replace() {}},
        history: {replaceState() {}},
        open: () => null,
    };
    ctx.window = ctx; ctx.top = ctx; ctx.self = ctx; ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(process.argv[2] || 'dist/launch-kit.umd.js', 'utf8'), ctx);
    return ctx;
}

async function run(name, env, options, expect) {
    const ctx = makeContext(env);
    const attempts = [];
    options.onAttempt = (a) => attempts.push({by: a.by, url: a.url, detected: a.detected});
    try { await  (ctx.LaunchKit.default||ctx.LaunchKit).app(options); } catch (e) { /* all-failed is fine: nothing real opens */ }
    // allow queued microtasks/timeouts of the sequence to run
    await new Promise((r) => setTimeout(r, 2500));
    const summary = attempts.map((a) => a.by + (a.detected ? ':' + a.detected : '')).join(' > ');
    const urls = attempts.map((a) => a.url);
    const ok = expect(attempts, urls);
    console.log((ok ? 'PASS' : 'FAIL'), name, '|', summary);
    if (!ok) { console.log(JSON.stringify(attempts, null, 1)); process.exitCode = 1; }
}

const base = {
    android: {scheme: 'spotify://', packageName: 'com.spotify.music', allowAppStore: true, allowWebStore: true,
              timeout: 300, storeParams: {referrer: 'atlas=ab12cd34.sig'}},
};

(async () => {
    // 1) storeParams reach market://, play.google.com and the Play page in the intent's fallback; package= stays clean.
    await run('storeParams attached', {manifest: false}, {...base}, (a, urls) => {
        const intent = urls.find((u) => u.indexOf('intent://') === 0) || '';
        const market = urls.find((u) => u.indexOf('market://') === 0) || '';
        const web = urls.find((u) => u.indexOf('https://play.google.com') === 0) || '';
        return intent.indexOf('package=com.spotify.music;') !== -1
            && intent.indexOf('referrer') !== -1 && intent.indexOf('package=com.spotify.music&') === -1
            && decodeURIComponent(intent).indexOf('S.browser_fallback_url=https://play.google.com/store/apps/details?id=com.spotify.music&referrer=atlas%3Dab12cd34.sig;') !== -1
            && market.indexOf('market://details?id=com.spotify.music&referrer=atlas%3Dab12cd34.sig') === 0
            && web.indexOf('referrer=atlas%3Dab12cd34.sig') !== -1
            && a.every((x) => x.detected === undefined);
    });

    // 2) installed via API: store candidates dropped, detected 'api'.
    await run('installed drops the store', {manifest: true, relatedApps: [{platform: 'play', id: 'com.spotify.music'}]},
        {...base}, (a) => a.length > 0 && a.every((x) => x.by !== 'store' && x.detected === 'api'));

    // 3) auto + empty answer: nothing changes, heuristic marked 'timeout'.
    await run('auto ignores emptiness', {manifest: true, relatedApps: []},
        {...base}, (a) => a.some((x) => x.by === 'store') && a.every((x) => x.detected === 'timeout'));

    // 4) strict + empty: scheme/intent skipped, straight to the store, 'api'.
    await run('strict trusts absence', {manifest: true, relatedApps: []},
        {...base, detectInstalled: 'strict'}, (a) => a.length > 0 && a[0].by === 'store'
            && a.every((x) => x.by !== 'scheme' && x.by !== 'intent' && x.detected === 'api'));

    // 5) no manifest: the API is never consulted even though it exists.
    let consulted = false;
    const env5 = {manifest: false, relatedApps: []};
    const ctx5 = makeContext(env5);
    ctx5.navigator.getInstalledRelatedApps = () => { consulted = true; return Promise.resolve([]); };
    try { await  (ctx5.LaunchKit.default||ctx5.LaunchKit).app({...base, onAttempt() {}}); } catch (e) {}
    await new Promise((r) => setTimeout(r, 1200));
    console.log((consulted ? 'FAIL' : 'PASS'), 'no manifest, no call');
    if (consulted) process.exitCode = 1;

    // 6) off: never consulted despite manifest.
    let consulted6 = false;
    const ctx6 = makeContext({manifest: true});
    ctx6.navigator.getInstalledRelatedApps = () => { consulted6 = true; return Promise.resolve([]); };
    try { await  (ctx6.LaunchKit.default||ctx6.LaunchKit).app({...base, detectInstalled: 'off', onAttempt() {}}); } catch (e) {}
    await new Promise((r) => setTimeout(r, 1200));
    console.log((consulted6 ? 'FAIL' : 'PASS'), 'off never asks');
    if (consulted6) process.exitCode = 1;

    // 7) a hanging API settles as unknown within the cap; the sequence proceeds unchanged.
    const ctx7 = makeContext({manifest: true});
    let asked7 = false;
    ctx7.navigator.getInstalledRelatedApps = () => { asked7 = true; return new Promise(() => {}); };
    const attempts7 = [];
    const t7 = Date.now();
    let first7 = -1;
    try {
        await (ctx7.LaunchKit.default || ctx7.LaunchKit).app({...base, onAttempt(a) {
            if (first7 === -1) first7 = Date.now() - t7;
            attempts7.push(a.by + ':' + a.detected);
        }});
    } catch (e) {}
    const ok7 = asked7 && first7 >= 150 && first7 < 1000 && attempts7.length === 4
        && attempts7.every((x) => /:timeout$/.test(x)) && attempts7.some((x) => /^store/.test(x));
    console.log((ok7 ? 'PASS' : 'FAIL'), 'hanging API is capped |', first7 + 'ms to the first attempt |', attempts7.join(' > '));
    if (!ok7) process.exitCode = 1;
})();
