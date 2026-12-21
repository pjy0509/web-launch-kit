// Store-id lookups, web-store countries and the URLs the kit builds, against the
// built UMD inside a vm with mocked globals. Run: npm test (build first).
const fs = require('fs');
const vm = require('vm');

const UA = {
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
    androidWebview: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36',
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
};

const BUNDLE = fs.readFileSync(process.argv[2] || 'dist/launch-kit.umd.js', 'utf8');

// `globals` is applied before the bundle runs, as a page's own globals would be.
function load(ua, globals) {
    const doc = {
        title: 't', hidden: false, visibilityState: 'visible', referrer: '',
        addEventListener() {}, removeEventListener() {},
        createElement: () => ({style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, removeEventListener() {}, click() {}}),
        createEvent: () => ({initMouseEvent() {}}),
        querySelector: () => null,
        body: {appendChild() {}, removeChild() {}},
    };
    const ctx = {
        console, setTimeout, clearTimeout, Promise, Date, Math, JSON, Error, TypeError, Object, Array, String, Number, Boolean, RegExp, encodeURIComponent, decodeURIComponent,
        navigator: {userAgent: ua, platform: ''},
        document: doc,
        location: {href: 'https://example.com/page'},
    };
    ctx.window = ctx; ctx.top = ctx; ctx.self = ctx; ctx.globalThis = ctx;
    Object.assign(ctx, globals || {});
    vm.createContext(ctx);
    vm.runInContext(BUNDLE, ctx);
    return {ctx, kit: ctx.LaunchKit.default};
}

// XMLHttpRequest stand-in: answers by URL, counts requests, and has `withCredentials` (CORS) unless told otherwise.
function xhrClass(answer, log, cors = true) {
    return function XHR() {
        const xhr = this;
        if (cors) xhr.withCredentials = false;
        xhr.readyState = 0;
        xhr.open = (method, url, async) => { xhr.url = url; xhr.async = async; log.push((async ? 'async ' : 'sync ') + url); };
        xhr.send = () => {
            const body = answer(xhr.url);
            const finish = () => {
                xhr.readyState = 4;
                xhr.status = body === null ? 0 : 200;
                xhr.responseText = body === null ? '' : JSON.stringify(body);
                if (typeof xhr.onreadystatechange === 'function') xhr.onreadystatechange();
            };
            if (xhr.async) setTimeout(finish, 5); else finish();
        };
    };
}

function trackAnswer(url) {
    return /bundleId=com\.example\.app/.test(url) ? {resultCount: 1, results: [{trackId: 123456}]} : {resultCount: 0, results: []};
}

async function attempts(call) {
    const seen = [];
    try { await call((a) => seen.push(a)); } catch (e) { seen.error = e; }
    return seen;
}

function report(name, ok, detail) {
    console.log((ok ? 'PASS' : 'FAIL'), name, detail === undefined ? '' : '| ' + detail);
    if (!ok) process.exitCode = 1;
}

(async () => {
    // A store id is looked up only where a store candidate is allowed.
    {
        const log = [];
        const {kit} = load(UA.ios, {XMLHttpRequest: xhrClass(trackAnswer, log)});
        await attempts((onAttempt) => kit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.app', timeout: 30}, onAttempt}));
        const before = log.length;
        const seen = await attempts((onAttempt) => kit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.app', allowWebStore: true, timeout: 30}, onAttempt}));
        const web = seen.filter((a) => a.by === 'store').map((a) => a.url);
        report('no store allowed, no lookup', before === 0 && log.length === 1 && /^sync /.test(log[0])
            && web.length === 1 && web[0] === 'https://itunes.apple.com/app/id123456?mt=8', log.join(', ') + ' | ' + web.join(', '));
    }

    // A lookup that found nothing is not asked again.
    {
        const log = [];
        const {kit} = load(UA.ios, {XMLHttpRequest: xhrClass(trackAnswer, log)});
        for (let i = 0; i < 3; i++) await attempts((onAttempt) => kit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.none', allowWebStore: true, timeout: 30}, onAttempt}));
        const async = await kit.utils.getTrackId('com.example.none');
        report('a miss is remembered', log.length === 1 && async === undefined, log.length + ' request(s)');
    }

    // ProductId is kept per market; the market comes from country, else language.
    {
        const urls = [];
        const fetch = (url) => {
            urls.push(url);
            const market = /market=([A-Z]{2})/.exec(url)[1];
            return Promise.resolve({ok: true, json: () => Promise.resolve({Products: [{ProductId: 'ID-' + market}]})});
        };
        const {kit} = load(UA.windows, {fetch});
        const pfn = 'Example.App_8wekyb3d8bbwe';
        const us = await kit.utils.getProductId(pfn, 'en-US', 'US');
        const kr = await kit.utils.getProductId(pfn, 'ko');
        const usAgain = await kit.utils.getProductId(pfn, 'en', 'us');
        const krAgain = await kit.utils.getProductId(pfn, 'ko-KR');
        report('ProductId kept per market', us === 'ID-US' && kr === 'ID-KR' && usAgain === 'ID-US' && krAgain === 'ID-KR' && urls.length === 2
            && /market=KR&languages=ko&/.test(urls[1]), urls.length + ' request(s) | ' + [us, kr, usAgain, krAgain].join(' '));
    }

    // Without fetch: a cross-origin XMLHttpRequest, else XDomainRequest.
    {
        const log = [];
        const {kit} = load(UA.ios, {XMLHttpRequest: xhrClass(trackAnswer, log)});
        const id = await kit.utils.getTrackId('com.example.app');
        report('no fetch: XMLHttpRequest', id === '123456' && log.length === 1 && /^async /.test(log[0]), id + ' | ' + log.join(', '));
    }
    {
        const log = [];
        const sent = [];
        function XDomainRequest() {
            const xdr = this;
            xdr.open = (method, url) => { xdr.url = url; sent.push(method + ' ' + url); };
            xdr.send = () => setTimeout(() => { xdr.responseText = JSON.stringify(trackAnswer(xdr.url)); xdr.onload(); }, 5);
        }
        const {kit} = load(UA.ios, {XMLHttpRequest: xhrClass(trackAnswer, log, false), XDomainRequest});
        const id = await kit.utils.getTrackId('com.example.app');
        report('no fetch, no CORS XHR: XDomainRequest', id === '123456' && log.length === 0 && sent.length === 1, id + ' | ' + sent.join(', '));
    }

    // IE 9: app() makes no blocking request and keeps no miss, so utils.getTrackId still finds the id for the next tap.
    {
        const log = [];
        const sent = [];
        function XDomainRequest() {
            const xdr = this;
            xdr.open = (method, url) => { xdr.url = url; sent.push(url); };
            xdr.send = () => setTimeout(() => { xdr.responseText = JSON.stringify(trackAnswer(xdr.url)); xdr.onload(); }, 5);
        }
        const {kit} = load(UA.ios, {XMLHttpRequest: xhrClass(trackAnswer, log, false), XDomainRequest});
        const options = (onAttempt) => kit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.app', allowWebStore: true, timeout: 30}, onAttempt});
        const first = await attempts(options);
        const id = await kit.utils.getTrackId('com.example.app');
        const second = await attempts(options);
        report('IE 9: lookup by utils, then app()', log.length === 0 && sent.length === 1 && id === '123456'
            && first.every((a) => a.by !== 'store') && second.some((a) => a.url === 'https://itunes.apple.com/app/id123456?mt=8'),
            first.map((a) => a.by).join(' > ') + ' | ' + second.map((a) => a.by).join(' > '));
    }

    // Web-store country: country, else the language's region or likely region; omitted for a UN M49 area.
    {
        const {kit} = load(UA.android);
        const urls = [];
        for (const language of ['ko', 'zh-Hant', 'es-419', 'en-GB']) {
            const seen = await attempts((onAttempt) => kit.app({android: {packageName: 'com.example.app', allowWebStore: true, language}, onAttempt}));
            urls.push(seen.length === 1 ? seen[0].url : 'none');
        }
        const withCountry = await attempts((onAttempt) => kit.app({android: {packageName: 'com.example.app', allowWebStore: true, language: 'ko', country: 'jp'}, onAttempt}));
        const expected = [
            'https://play.google.com/store/apps/details?id=com.example.app&hl=ko&gl=KR',
            'https://play.google.com/store/apps/details?id=com.example.app&hl=zh-Hant&gl=TW',
            'https://play.google.com/store/apps/details?id=com.example.app&hl=es-419',
            'https://play.google.com/store/apps/details?id=com.example.app&hl=en-GB&gl=GB',
        ];
        report('web-store country from language', JSON.stringify(urls) === JSON.stringify(expected)
            && withCountry[0].url === 'https://play.google.com/store/apps/details?id=com.example.app&hl=ko&gl=JP', urls.join(' , '));

        // Without Intl.Locale (IE 9–11) the likely region comes from web-locale-kit's table, as the catalog market does.
        const {kit: old} = load(UA.android, {Intl: {DateTimeFormat: Intl.DateTimeFormat}});
        const seen = await attempts((onAttempt) => old.app({android: {packageName: 'com.example.app', allowWebStore: true, language: 'ko'}, onAttempt}));
        report('web-store country without Intl.Locale', seen.length === 1 && seen[0].url === expected[0], seen.length === 1 ? seen[0].url : 'none');
    }

    // detectInstalled asks about a package named only in an explicit intent.
    {
        const {ctx, kit} = load(UA.android);
        let asked = null;
        ctx.navigator.getInstalledRelatedApps = () => { asked = true; return Promise.resolve([{platform: 'play', id: 'com.example.app'}]); };
        ctx.document.querySelector = (selector) => selector.indexOf('manifest') !== -1 ? {} : null;
        const seen = await attempts((onAttempt) => kit.app({android: {intent: 'intent://open#Intent;scheme=myapp;package=com.example.app;end', allowAppStore: true, timeout: 30}, onAttempt}));
        report('detectInstalled reads the intent\'s package', asked === true && seen.length > 0
            && seen.every((a) => a.by !== 'store' && a.detected === 'api'), seen.map((a) => a.by + ':' + a.detected).join(' > '));
    }

    // map(): a route on Android goes to Google Maps alone; a search still tries geo: first.
    {
        const {kit} = load(UA.android);
        const route = await attempts((onAttempt) => kit.map({directions: {destination: 'Seoul Station', origin: [37.5665, 126.978]}, onAttempt}));
        const search = await attempts((onAttempt) => kit.map({query: 'Seoul City Hall', onAttempt}));
        report('map route on Android', route.length === 1 && route[0].by === 'fallback'
            && route[0].url === 'https://www.google.com/maps/dir/?api=1&destination=Seoul%20Station&origin=37.5665,126.978'
            && search[0].url === 'geo:0,0?q=Seoul%20City%20Hall', route.map((a) => a.url).concat(search.map((a) => a.url)).join(' , '));
    }

    // The intent keeps everything after the first ://, in app() and in the webview escape.
    {
        const {kit} = load(UA.android);
        const seen = await attempts((onAttempt) => kit.app({android: {scheme: 'myapp://open?u=https://x.com/a', timeout: 30}, onAttempt}));
        const intent = seen[0].url;
        const {kit: inWebview} = load(UA.androidWebview);
        let message = '';
        try { await inWebview.escapeWebview({url: 'https://a.com/?next=https://b.com/c'}); } catch (e) { message = e.code + ' ' + e.message; }
        report('intent keeps a second ://', intent.indexOf('intent://open?u=https://x.com/a#Intent;scheme=myapp;') === 0
            && message.indexOf('url: "intent://a.com/?next=https://b.com/c#Intent;scheme=https;') !== -1
            && message.indexOf('package=com.android.chrome;end"') !== -1, intent + ' | ' + message);
    }

    // Samsung Internet 17.0.1.69 ≤ v < 17.0.7.34 gets no intent:// (edges of the range).
    {
        const results = [];
        for (const version of ['17.0.1.68', '17.0.1.69', '17.0.7.33', '17.0.7.34']) {
            const ua = 'Mozilla/5.0 (Linux; Android 12; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/' + version + ' Chrome/96.0.4664.104 Mobile Safari/537.36';
            const {kit} = load(ua);
            const seen = await attempts((onAttempt) => kit.app({android: {scheme: 'myapp://open', packageName: 'com.example.app', timeout: 30}, onAttempt}));
            results.push(version + ':' + kit.utils.canOpenIntent + ':' + seen[0].by);
        }
        report('Samsung Internet intent range', JSON.stringify(results) === JSON.stringify(['17.0.1.68:true:intent', '17.0.1.69:false:scheme', '17.0.7.33:false:scheme', '17.0.7.34:true:intent']), results.join(' '));
    }

    // telephone(), message() and mail() reject with a LaunchError, as app() does.
    {
        const {kit} = load(UA.android);
        const seen = [];
        for (const [call, url] of [[() => kit.telephone({to: '+82 10-1234-5678'}), 'tel:+821012345678'], [() => kit.message({to: '+821012345678', body: 'hi'}), 'sms:+821012345678?body=hi'], [() => kit.mail({to: 'a@example.com'}), 'mailto:a@example.com']]) {
            let error = null;
            try { await call(); } catch (e) { error = e; }
            seen.push(error instanceof Error && error.code === 'all-failed' && error.attempted.length === 1
                && error.attempted[0].by === 'scheme' && error.attempted[0].url === url ? 'ok' : String(error && (error.code || error)));
        }
        report('communication intents reject with LaunchError', seen.every((v) => v === 'ok'), seen.join(' '));
    }

    // The file picker builds its accept map without ES2015 string methods.
    {
        let options = null;
        const {kit} = load(UA.windows, {showOpenFilePicker: (o) => { options = o; return Promise.resolve([]); }});
        const files = await kit.filepicker({accept: 'image/*, .pdf', multiple: true});
        report('file picker accept map', files.length === 0 && JSON.stringify(options.types[0].accept) === JSON.stringify({'image/*': [], 'application/octet-stream': ['.pdf']}),
            JSON.stringify(options.types[0].accept));
    }
})();
