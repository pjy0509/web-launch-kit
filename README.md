![npm](https://img.shields.io/npm/v/web-launch-kit)
![bundle size](https://img.shields.io/bundlephobia/minzip/web-launch-kit)
![types](https://img.shields.io/npm/types/web-launch-kit)

*English · [한국어](./README.ko.md)*

# web-launch-kit

A TypeScript library that opens apps and system screens from a web page, in every browser down to IE 9.

- Opens an installed app by custom scheme, Android `intent://` or iOS universal link. Where none opens, it opens a fallback page or the app's store page.
- Opens the dialer, the SMS and mail composers, a map, a file or folder picker and system settings panes.
- Reopens a page from an in-app browser in the external browser.

```bash
npm install web-launch-kit
```

## API at a glance

| Member | Type | Description |
| --- | --- | --- |
| `LaunchKit.version` | `string` | Installed package version |
| `LaunchKit.debug` | `boolean` | Pause on `debugger` before each attempt judged by app-switch detection (default `false`) |
| `LaunchKit.SettingType` | `typeof SettingType` | Settings panes, also a named export |
| `LaunchKit.app(options?)` | `Promise<AppOpenedBy>` | Open an app and resolve with the route that opened it |
| `LaunchKit.telephone(options?)` | `Promise<void>` | Open the dialer (`tel:`) |
| `LaunchKit.message(options?)` | `Promise<void>` | Open the SMS composer (`sms:`) |
| `LaunchKit.mail(options?)` | `Promise<void>` | Open the mail composer (`mailto:`) |
| `LaunchKit.map(options?)` | `Promise<AppOpenedBy>` | Open a map by search query, coordinate or route |
| `LaunchKit.filepicker(options?)` | `Promise<File[]>` | Pick files or a folder |
| `LaunchKit.setting(type)` | `Promise<void>` | Open a system settings pane |
| `LaunchKit.escapeWebview(options?)` | `Promise<EscapeWebviewResult>` | Reopen a URL (default: the current page) in the external browser |
| `LaunchKit.utils.canOpenIntent` | `boolean` | Whether `intent://` can open an app here |
| `LaunchKit.utils.canOpenUniversal` | `boolean` | Whether a universal link can open an app here |
| `LaunchKit.utils.canOpenSetting(type)` | `boolean` | Whether `setting(type)` can open that pane here |
| `LaunchKit.utils.canEscapeWebview` | `boolean` | Whether `escapeWebview()` has a route here |
| `LaunchKit.utils.userActivation` | `UserActivationState` | User activation the engine reports: `'active'`, `'sticky'`, `'none'`, `'unknown'` |
| `LaunchKit.utils.getTrackId(bundleId)` | `Promise<string \| undefined>` | App Store `trackId` of a bundle id |
| `LaunchKit.utils.getProductId(packageFamilyName, language?, country?)` | `Promise<string \| undefined>` | Microsoft Store `ProductId` of a package family name |

The `utils` getters are evaluated on each access.

`AppOpenedBy`, the route, is `"scheme"`, `"universal"`, `"intent"`, `"fallback"` or `"store"`.

`app()`, `map()`, `telephone()`, `message()`, `mail()` and `escapeWebview()` reject with a `LaunchError`: an `Error` with these fields.

| Field | Type | Description |
| --- | --- | --- |
| `code` | `LaunchErrorCode` | Failure cause |
| `attempted` | `readonly LaunchAttempt[]` | `{by, url, index, total, detected?}` of each candidate tried, in order |

| `code` | Raised by | When |
| --- | --- | --- |
| `unsupported-os` | `app()` | OS not detected, or Linux |
| `no-candidates` | `app()` | No block for the current OS, or no candidate in it |
| `all-failed` | `app()`, `map()`, `telephone()`, `message()`, `mail()` | Every candidate failed |
| `not-in-webview` | `escapeWebview()` | Not in an in-app browser or WebView |
| `not-a-web-url` | `escapeWebview()` | URL not http(s) |
| `no-escape-route` | `escapeWebview()` | No route in this environment |
| `escape-cooldown` | `escapeWebview()` | The same URL escaped within `cooldown`, and the browser reports no active user gesture at the time of the call |
| `escape-failed` | `escapeWebview()` | The page did not leave |

`setting()` rejects with an `Error`. `filepicker()` rejects with the File System Access API's error, and with a `SecurityError` when called without a user gesture.

---

## Usage

```js
// ESM
import LaunchKit from 'web-launch-kit'

// CommonJS
const { default: LaunchKit } = require('web-launch-kit')
```

```html
<!-- UMD -->
<script src="https://unpkg.com/web-launch-kit/dist/launch-kit.umd.min.js"></script>
<script>
    document.querySelector('#call').addEventListener('click', function () {
        window.LaunchKit.default.telephone({to: '+821012345678'})
    })
</script>
```

```ts
// TypeScript
import LaunchKit, {SettingType, type AppOpenOptions, type AppOpenedBy, type LaunchError} from 'web-launch-kit'

button.addEventListener('click', async () => {
  try {
    const openedBy: AppOpenedBy = await LaunchKit.app({
      ios: {universal: 'https://example.com/profile/42', bundleId: 'com.example.myapp', allowAppStore: true},
    } satisfies AppOpenOptions)
  } catch (error) {
    console.log((error as LaunchError).code)
  }
})
```

## Opening an app

`app()` uses only the block for the current OS. It tries the candidates in order and resolves with the route of the first that opens.

```js
const openedBy = await LaunchKit.app({
  android: {
    scheme: 'myapp://profile/42',
    packageName: 'com.example.myapp',
    allowAppStore: true,
    allowWebStore: true,
    language: 'ko',                  // web store language
    country: 'KR',                   // web store country
  },
  ios: {
    universal: 'https://example.com/profile/42',
    scheme: 'myapp://profile/42',
    bundleId: 'com.example.myapp',   // looked up as a trackId
    allowAppStore: true,
  },
})

console.log(openedBy) // "universal" | "scheme" | "intent" | "fallback" | "store"
```

### Candidates

| OS | Order |
| --- | --- |
| Android | `intent` → `scheme` → `fallback` → `market://` → Google Play page |
| iOS | `universal` → `scheme` → `fallback` → `itms-apps://` → App Store page |
| Windows | `scheme` → `fallback` → `ms-windows-store://` → Microsoft Store page |
| macOS | `scheme` → `fallback` → `macappstore://` → Mac App Store page |

- A candidate is tried only when given and when the environment can open it (`canOpenIntent`, `canOpenUniversal`, and the in-app browsers under [Browser support](#browser-support)).
- Firefox for Android skips some of them after an `intent`: see [Android intents](#android-intents).
- The native store needs `allowAppStore: true` and the store page `allowWebStore: true`; both are off by default. Both also need the store id: `packageName` (Android), `trackId` or `bundleId` (iOS, macOS), `productId` or `packageFamilyName` (Windows).
- An http(s) `fallback` replaces the page and resolves at once. The store candidates after it do not run: to reach the store, leave `fallback` out or pass a function.
- A function `fallback` is called, and a promise it returns is waited for. `app()` then resolves `'fallback'`; a throw or a rejection moves on to the store.
- The promise of a function `fallback` has to settle. While it does not, `app()` does not settle either, and on a page that takes over link clicks to call `app()` again no app may open from then on.
- `javascript:`, `vbscript:` and `data:` URLs are never opened. Such a candidate fails and the next one runs.
- A second call while one is pending returns the same promise, except while a function `fallback` runs: a call then starts anew, so a `fallback` can open another app with `app()`. A call from the click handler of a link that the `fallback` clicks by script still returns the pending promise, except in Firefox to 65, Chrome to 45 and Safari to 9, where it starts anew.
- A call made before there is a `<body>`, such as from a script in `<head>`, opens every URL by `top.location.href`.

| Option | OS | Description |
| --- | --- | --- |
| `scheme` | all | Custom scheme URL (`myapp://path`) |
| `intent` | Android | `intent://` URL |
| `universal` | iOS | Universal link |
| `fallback` | all | URL or function tried after the app candidates |
| `packageName` | Android | Package name |
| `bundleId` | iOS, macOS | Bundle id, looked up as `trackId` when a store is allowed |
| `trackId` | iOS, macOS | App Store id |
| `packageFamilyName` | Windows | Package family name, looked up as `productId` when a store is allowed |
| `productId` | Windows | Microsoft Store id |
| `allowAppStore` | all | Try the native store (default `false`) |
| `allowWebStore` | all | Try the store page (default `false`) |
| `allowIntent` | Android | `false` drops the `intent://` candidate (default `true`) |
| `assumeAllowedInApp` | Android, iOS | `true` keeps the scheme, universal link and native store in Weibo · for Weibo's partner apps |
| `timeout` | all | Wait per candidate in ms · default Android 1000 (Firefox from 111: 2000), iOS 2000, Windows and macOS 750 |
| `language` | all | Store page language |
| `country` | all | Store page country (ISO 3166 alpha-2) |
| `storeParams` | all | Query parameters added to every store URL |

`onAttempt` and `detectInstalled` are passed beside the OS blocks.

### Android intents

- An `intent` fills a missing `scheme`, `packageName` and `fallback` from its `scheme=`, `package=` and an http(s) `S.browser_fallback_url`.
- A `scheme` without an `intent` gets one built from it:

  | `fallback` | Store | `package=` | `S.browser_fallback_url` |
  | --- | --- | --- | --- |
  | http(s) URL | any | `packageName` | the `fallback` |
  | none | allowed | `packageName` | the Google Play page |
  | none | not allowed | none | none |
  | function, other URL | any | none | none |

- When the app is missing, the browser opens `S.browser_fallback_url` itself during the first candidate, and the later candidates never run. With `package=` alone it opens Google Play. A WebView does not open the fallback by itself, so the later candidates run there.
- Without `package=`, any app that handles the same scheme can open. Where other apps share the scheme, pass an http(s) `fallback`: the intent then opens only the app of `packageName` (not in Firefox from 79). Where `intent://` does not work, and in a WebView, the bare `scheme` is still tried.
- Incognito tabs of Chrome for Android 44–116 show a question before an app opens. If the intent has an http(s) `S.browser_fallback_url`, the next candidates are not tried: they would cover or close that question.
  - Allowing it opens the app. Declining it opens `S.browser_fallback_url`.
  - `app()` rejects with `all-failed` after `timeout`, even while the question is up.
  - With only the stores allowed, a missing app can end with nothing open: in 57–84 and 92–116 without the Google Play app, and in 57–84 also when the question for Google Play is declined. With an http(s) `fallback`, a missing app opens the `fallback` at once.
  - In an iframe whose top page is of another origin this holds from 111, but nothing opens when the question is declined. Up to 110 the next candidates are tried too.
- Firefox for Android differs:
  - **`fallback`**: from 79 an http(s) `fallback` is not put into an intent for an app address. The app is tried first and the `fallback` after it, so another app with the same scheme can open. A web address as `scheme` still carries it in its intent, and up to 134 the `fallback` then opens by default although the app is installed.
  - **Google Play**: where the app is missing, Firefox opens the Google Play app by itself for `package=` (except 133), without `storeParams`. So the built intent carries the Google Play page only up to 43, and with `storeParams` up to 68. From 79 an intent with `storeParams` has no `package=`, and `market://` and the store page carry them. A web address as `scheme` keeps its `package=`, so they can get lost there.
  - **`allowAppStore` alone** can open nothing: from 44 where the app and the Google Play app are both missing, and in 82–116 where the installed app does not take the address. Add `allowWebStore` for these.
  - **Private tabs of 44–110** show a question before an app opens. A `market://` tried after an app address turns that question from the app to Google Play. So the store options decide what is tried:
    - With `allowWebStore`, `market://` is not tried. A missing app can then open the web page of Google Play instead of the Google Play app.
    - With `allowAppStore` alone, `package=` in the intent opens Google Play. With `storeParams` too, that can be its web page up to 68, and from 79 the `storeParams` are not passed.
    - With `allowAppStore` alone, `market://` is tried where the intent has no `package=` or an app `scheme` is tried too. Google Play can then open although the app is installed. 80, 81 and `allowIntent: false` are such cases.
    - With all cookies blocked, a private tab cannot be told from a normal one. The candidates then run as in a normal tab.
    - While "Open links in apps" is on, the Google Play page of `allowWebStore` turns the question to Google Play in 79–110 too.
  - **A given `intent`**: from 79 one with an http(s) `S.browser_fallback_url` loses it together with its `package=`, and that page runs as the `fallback` unless one is given. `package=` stays where the page is just that app's Google Play page. A web address is not changed.
  - **`intent` beside a `scheme`**: if both are the same app address, the `scheme` is not tried after the intent. If they differ, in the address or by an `action` of the intent, 59–68 try the app `scheme` without the intent. From 79 the same holds for an intent for a web address with an http(s) `S.browser_fallback_url`.
  - **A given `intent` without data** (`intent:#Intent;action=…;end`) opens no app from 79. To 60 it is not tried unless it has a `package=` or an http(s) fallback: Firefox crashes where no app takes it.
- With `allowIntent: false` the candidates run in order: `scheme`, `fallback`, the store. A given `intent` is dropped too; the scheme, package and fallback parsed from it are still used.

### How a candidate is judged

A candidate counts as opened when the page is hidden or loses focus and later returns, or when `pagehide` fires. Without either within `timeout`, the next candidate runs. Once the page leaves, its return has no time limit.

- An http(s) `fallback` or store page resolves as soon as it is opened.
- A universal link that opens its web page, or an intent that opens its `S.browser_fallback_url`, fires `pagehide` and resolves with its own route.
- Safari asks before it opens an app. `timeout` does not run while it asks:
  - **macOS** (Safari 10+): a scheme is opened from a hidden iframe only, so Safari asks once, and without the app the page stays as it is. Pressing Cancel counts as opened. If the page's CSP keeps the scheme out of iframes, the page opens it itself: in Safari newer than 14.1 (seen from 15.6) `timeout` then runs on while Safari asks. Allow the scheme in `frame-src` to avoid this.
  - **iOS** (12.2+): `timeout` starts anew once the user has answered. The same goes for the alert "Safari cannot open the page because the address is invalid.", so without the app the next candidate runs after the user has tapped OK. An app takes about 1.5 seconds to cover the page after the user has tapped Open, so keep `timeout` longer than that.

```mermaid
flowchart TD
    start(["app() called"]) --> pending{"Another app() call pending, and not in its function fallback?"}
    pending -->|yes| same["Return that call's promise"]
    pending -->|no| os{"Android, iOS, Windows or macOS?"}
    os -->|no| unsupported["Reject: unsupported-os"]
    os -->|yes| lookupQ{"Store allowed and its id missing?"}
    lookupQ -->|yes| lookup["GET store id lookup, blocking"]
    lookupQ -->|no| build
    lookup --> build["Build the current OS's candidates"]
    build --> any{"Any candidate?"}
    any -->|no| none["Reject: no-candidates"]
    any -->|yes| detectQ{"detectInstalled can ask?"}
    detectQ -->|yes| ask["getInstalledRelatedApps, 200 ms at most"]
    detectQ -->|no| next
    ask --> installed{"Installed?"}
    installed -->|yes| dropStore["Drop the store candidates"]
    installed -->|no| strict{"Empty answer and 'strict'?"}
    strict -->|yes| dropApp["Drop scheme and intent"]
    strict -->|no| next
    dropStore --> next
    dropApp --> next
    next["onAttempt(attempt), next candidate"] --> fn{"Function fallback?"}
    fn -->|yes| invoke["Call it, wait for its promise"]
    invoke --> threw{"Threw or rejected?"}
    threw -->|no| resolved
    threw -->|yes| more
    fn -->|no| cordova{"Cordova?"}
    cordova -->|yes| system["cordova.InAppBrowser.open(url, '_system')"]
    cordova -->|no| universal{"Universal link?"}
    universal -->|yes| anchor["Click a hidden link"]
    universal -->|no| safari{"Safari 10+ on macOS, and not a web address?"}
    safari -->|yes| only["Hidden iframe with the URL, removed at the end"]
    safari -->|no| activation{"userActivation 'active' or 'sticky', or the first candidate?"}
    only --> left
    activation -->|yes| assign["top.location.href = url"]
    activation -->|no| anchor
    system --> web
    anchor --> web
    assign --> web{"http(s) fallback or store page?"}
    web -->|yes| resolved
    web -->|no| plain{"Cordova, web address, or Chromium or Firefox on Android?"}
    plain -->|no| iframe["Hidden iframe with the URL, removed after 500 ms"]
    plain -->|yes| left
    iframe --> left{"Page hidden, blurred or pagehide within timeout, paused while Safari asks?"}
    left -->|no| more{"More candidates?"}
    left -->|yes| hide{"pagehide?"}
    hide -->|yes| resolved
    hide -->|no| back["Wait for focus or visible, no time limit"]
    back --> resolved["Resolve with the route"]
    more -->|yes| next
    more -->|no| failed["Reject: all-failed"]
    same --> finish
    unsupported --> finish
    none --> finish
    resolved --> finish
    failed --> finish
    finish(["End"])

    classDef step stroke-dasharray: 5 4
    classDef request fill:#61affe1a,stroke:#61affe
    class build,ask,dropStore,dropApp,next,invoke,system,anchor,assign,only,iframe,back step
    class lookup request
```

### Store ids

- A missing `trackId` or `productId` is looked up inside `app()` with a blocking request, only when a store is allowed. To skip it, call `utils.getTrackId` / `utils.getProductId` when the page loads, or pass `trackId` / `productId`.
- `utils.getTrackId` and `utils.getProductId` look up the same ids without blocking. They never reject; a failure resolves `undefined`.
- A found id is kept for one hour in `localStorage`, in memory where storage is unusable. An app the store does not have is kept in memory for one hour, a failed request for 30 seconds. Within that time `app()` does not look it up again; `utils.*` repeat a failed request at once.
- A `ProductId` is kept per market. Pass `getProductId` the same `language` / `country` as `app()`.

| | trackId | ProductId |
| --- | --- | --- |
| Request | iTunes Lookup API (`itunes.apple.com/lookup`) | Microsoft display catalog (`displaycatalog.md.mp.microsoft.com`) |
| Market | none | `country`, else the region of `language` (the detected language when omitted), else `US` |

### Store URLs

| OS | Native store | Store page |
| --- | --- | --- |
| Android | `market://details?id=<packageName>` | `https://play.google.com/store/apps/details?id=<packageName>&hl=<language>&gl=<COUNTRY>` |
| iOS | `itms-apps://itunes.apple.com/app/id<trackId>?mt=8` | `https://itunes.apple.com/<country>/app/id<trackId>?mt=8&l=<language>` |
| Windows | `ms-windows-store://pdp/?ProductId=<productId>` | `https://apps.microsoft.com/detail/<productId>?hl=<language>&gl=<COUNTRY>` |
| macOS | `macappstore://itunes.apple.com/app/id<trackId>?mt=12` | `https://apps.apple.com/<country>/app/id<trackId>?mt=12&l=<language>` |

- `language` and `country` apply to the store page only.
- The country is `country` when it is an alpha-2 code, else the region of `language` (`ko-KR` → `KR`) or its likely region (`ko` → `KR`, from web-locale-kit's `maximize`). Without either, the country is left out. `KOR` and `419` are not used.
- `storeParams` are URL-encoded and added to the native store URL, the store page and the Google Play page inside a built intent.
- `storeParams` names are sent as given. Each store has its own: Google Play `referrer`, App Store `ct` and `pt`, Microsoft Store `cid`.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://', packageName: 'com.example.myapp', allowWebStore: true,
             storeParams: { referrer: 'mysrc=campaign-7' } },
  windows: { productId: '9NCB4Z0TZ6RR', allowAppStore: true,
             storeParams: { cid: 'campaign-7' } },
})
```

### Installed apps (Android)

`detectInstalled` asks `navigator.getInstalledRelatedApps()` before the candidates. It asks only on Android, where all of these hold:

- the engine has the API;
- the page has a `<link rel="manifest">`;
- a package name is given: `packageName`, or `package=` in `intent`.

An answer later than 200 ms is ignored. The API reports the app only when the page and the app name each other:

- the page: `related_applications` in the manifest names the app. Chrome reads the first three entries;
- the app: `asset_statements` in its `AndroidManifest.xml` names the page's origin. The site's `assetlinks.json` is not read.

```json
{
  "related_applications": [{ "platform": "play", "id": "com.example.myapp" }]
}
```

```xml
<!-- AndroidManifest.xml, inside <application> -->
<meta-data android:name="asset_statements" android:resource="@string/asset_statements" />

<!-- res/values/strings.xml -->
<string name="asset_statements" translatable="false">
  [{ \"relation\": [\"delegate_permission/common.handle_all_urls\"], \"target\": { \"namespace\": \"web\", \"site\": \"https://example.com\" } }]
</string>
```

| Value | Behaviour |
| --- | --- |
| `'auto'` (default) | Only a positive answer counts. An installed app drops the store candidates; an empty answer changes nothing |
| `'strict'` | An empty answer counts as not installed. The scheme and intent are dropped and the next candidate (the fallback or the store) opens without waiting |
| `'off'` | Never asks |

- An installed app also gets an empty answer in the cases below. `'strict'` opens the fallback or the store there too.
  - incognito mode
  - the app's `asset_statements` does not name the page's origin
  - the manifest fails to load, or names the app after the third entry
- Use `'strict'` only when the page and the app name each other.
- Nothing is dropped where it would leave no candidate.

### onAttempt

`onAttempt` is called synchronously before each candidate. Show the waiting state here. An exception thrown in `onAttempt` is ignored.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://profile/42', packageName: 'com.example.myapp', allowWebStore: true },
  onAttempt({ by, index, total }) {
    setStatus(by === 'store' ? 'Go to the store' : 'Opening the app… (' + (index + 1) + '/' + total + ')')
  },
})
```

`detected` on each attempt:

| Value | When |
| --- | --- |
| `'api'` | `detectInstalled` got an answer and applied it, even if there was no candidate to leave out |
| `'timeout'` | `detectInstalled` asked and applied no answer |
| absent | `detectInstalled` did not ask |

## Communication intents

```js
await LaunchKit.telephone({ to: '+82 10-1234-5678' })

await LaunchKit.message({ to: ['+821012345678', '+821087654321'], body: 'hello' })

await LaunchKit.mail({
  to: ['a@example.com', 'b@example.com'],
  cc: 'c@example.com',
  bcc: 'd@example.com',
  subject: 'Hi',
  body: 'from web-launch-kit',
})
```

| Method | URL |
| --- | --- |
| `telephone` | `tel:` with digits, `+`, `*`, `#` (as `%23`) and `,` (a pause) of `to` · an extension (`ext. 12`, `x12`, `;ext=12`) as `,12` |
| `message` | `sms:` with each `to` reduced to digits, `+`, `-` and `.`, joined by `,` (for several, after `sms:/open?addresses=` on iOS 8+ and `sms://open?addresses=` on macOS) · `body` after `&body=` on iOS 8+ and for several on macOS, `;body=` below iOS 8, `?body=` elsewhere |
| `mail` | `mailto:` with `to`, `cc`, `bcc`, `subject` and `body` encoded by RFC 6068 · `body` line breaks as CRLF |

Each resolves when the page is judged to have left. Where it does not leave within the OS's default timeout, it rejects with `all-failed`.

iOS tells the page nothing while the call prompt is open, nor when the user presses Cancel. So on an iPhone `telephone()` rejects after 2 s even with the prompt still open, unless the user has pressed Call by then.

## Maps

```js
// Search for a place
await LaunchKit.map({ query: 'Seoul City Hall' })

// A coordinate with a labelled pin
await LaunchKit.map({ coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15 })

// A route (origin omitted: the current location)
await LaunchKit.map({ directions: { destination: 'Seoul Station', origin: [37.5665, 126.9780] } })
```

`map()` tries the OS's map URL, then the fallback, and resolves with `'scheme'` or `'fallback'`.

| OS | Map URL |
| --- | --- |
| iOS, macOS | `maps://` |
| Android | `geo:` (none for a route) |
| Windows, Linux, undetected | none |

- The fallback is the `fallback` option (URL or function), else a Google Maps URL.
- With several of `directions`, `coordinate` and `query`, `directions` wins, then `coordinate`.
- `label` names the pin of a `coordinate` on iOS and macOS. The other systems leave it out.
- `zoom` applies to the OS's map URL. Apple Maps takes it with a `coordinate` only, and on iOS not together with a `label`. The Google Maps URL has no zoom.
- On Android a route opens the fallback alone.
- The Windows Maps app has been retired. On Windows the fallback alone opens.
- `onAttempt` works as in `app()`.

## File picker

```js
// Files
const files = await LaunchKit.filepicker({ accept: ['image/*', '.pdf'], multiple: true })

// A folder and every file under it
const tree = await LaunchKit.filepicker({ directory: true })
```

| Option | Description |
| --- | --- |
| `accept` | MIME types and extensions, as an array or a comma-separated string |
| `multiple` | Allow several files |
| `directory` | Pick a folder; resolves every file under it |
| `id` | File System Access API picker id |
| `startIn` | Starting folder: `'desktop'`, `'documents'`, `'downloads'`, `'music'`, `'pictures'`, `'videos'` |

- Uses `showOpenFilePicker` / `showDirectoryPicker`, else a hidden `<input type="file">` (`webkitdirectory` for a folder). `id` and `startIn` apply to the former only.
- The input is also used in a cross-origin frame, and for files where `accept` holds a value `showOpenFilePicker` refuses, such as an extension longer than 16 characters with its dot or a MIME type with parameters.
- `showDirectoryPicker` does not filter by `accept`.
- A folder's files carry `webkitRelativePath` as `<folder>/<path>`. It is an empty string in Firefox for Android 141.
- A cancel resolves `[]`. On engines without the input's `cancel` event:
  - the page regaining focus with no file chosen counts as a cancel after 1 s. On Windows, Chrome and Edge can hand the focus back while the picker is still open, so there the 1 s starts with the next mouse move, click or key press on the page. So it does in Firefox to 74 on Windows and to 90 on macOS, where the page may keep its focus while the picker is open: there the event counts from 3 s after the call, or from 5 s if nothing showed that the picker had been open, and a picker closed with Escape counts at once. On macOS one closed with the mouse 3 s or more after the call mostly counts without a mouse move. Files that Firefox to 90 hands over later than that 1 s, as it may with many files on a slow drive, are lost;
  - a click on the page counts as a cancel;
  - a `filepicker()` call on a click 1 s or more later cancels the pending one.
- Several calls end differently from browser to browser.
  - Firefox, Safari, Chrome to 27 and, where the hidden input is used, Chrome and Edge (150+): one picker at a time. Of several `filepicker()` calls on one click, of calls less than 1 s apart, as on a double click, and of calls a script makes while the picker is open, only the first gets one. The others resolve `[]` when it closes.
  - Chrome (28–149) and Edge (to 149), where the hidden input is used: of several calls on one click, the pickers open one after the other, and each call gets its own result. A call that a script makes once the user gesture is over rejects with a `SecurityError`, also while a picker is open. Chrome to 40 resolves it `[]` when that picker closes.
- Without a user gesture no picker opens and the call rejects with a `SecurityError`. The call rejects at once, except in these browsers, which do not tell that they blocked it:
  - Firefox 75–128 on Windows and Linux: the call rejects once the page has kept its focus for 1 s;
  - Firefox 67–74 on Windows and Linux and 67–128 on macOS: the kit finds out with a hidden `<iframe>` and rejects, mostly within 1 s;
    - for 10 s after that it cannot find out again. In Firefox 74 and later a call in these 10 s rejects at once;
    - in these 10 s too, a call in 67–73, and in 74–84 one up to 5 s after a click, from a form event or from `pointerdown`, is treated as in Firefox 66;
    - in these 10 s an app link that the page opens in a hidden `<iframe>` without a user gesture is blocked too;
    - it cannot find out either if the page opened an app link in a hidden `<iframe>` without a user gesture (`app()` included) in the 10 s before the call. The call is then treated as in Firefox 66, but in 74 and later a click rejects it too;
  - Firefox 66, Chrome to 40 and Safari to 9 on a desktop: the call rejects once the page has kept its focus for 5 s. Firefox 66 on Windows and macOS waits for the next mouse move or key press after that. A click on the page before the rejection resolves `[]` instead;
  - Firefox 66–73, Chrome to 40 and Safari to 9 on a phone or tablet: the call may never settle;
  - Firefox 75–84 on Windows and Linux, for a call up to 5 s after a click whose handler has ended, or from a form event such as `change` or `submit`, or from `pointerdown`: the call rejects once the page has kept its focus for 5 s;
  - Chrome 41–45, for a call from a click that a script made: the same as Chrome to 40;
  - Internet Explorer and Edge to 18: the kit does not check for a gesture and never rejects for want of one.
- On a site that is allowed to open pop-ups, Firefox to 128 on a desktop opens the picker without a user gesture. In a frame of another origin, Firefox 74–128 rejects at once.
- Without that event, these cancels are seen only at the next click on the page:
  - a folder, except in Firefox on a desktop: it can arrive long after the focus is back;
  - in Safari on macOS, an `accept` that names an image type, such as `image/jpeg`: Safari converts HEIC photos before handing them over. `image/*` is not affected;
  - on iOS, a menu or a Files sheet that is closed: the page's focus does not change.

## System settings

```js
if (LaunchKit.utils.canOpenSetting(LaunchKit.SettingType.Network)) {
  await LaunchKit.setting(LaunchKit.SettingType.Network)
}
```

| `SettingType` | Android `android.settings.` | Windows `ms-settings:` | macOS 13+ `x-apple.systempreferences:` | macOS 10.10–12, or reported as 10.15 `x-apple.systempreferences:` |
| --- | --- | --- | --- | --- |
| `General` | `SETTINGS` | (nothing after the colon) | `com.apple.systempreferences.GeneralSettings` | `com.apple.systempreferences.GeneralSettings` |
| `Network` | `WIFI_SETTINGS` | `network` | `com.apple.Network-Settings.extension` | `com.apple.preference.network` (10.10–12) |
| `Display` | `DISPLAY_SETTINGS` | `display` | `com.apple.Displays-Settings.extension` | `com.apple.preference.displays` |
| `Appearance` | `DISPLAY_SETTINGS` | `colors` | `com.apple.Appearance-Settings.extension` | `com.apple.preference.general` |
| `Accessibility` | `ACCESSIBILITY_SETTINGS` | `easeofaccess` | `com.apple.Accessibility-Settings.extension` | `com.apple.preference.universalaccess` |
| `Battery` | `BATTERY_SAVER_SETTINGS` | `powersleep` | `com.apple.Battery-Settings.extension` | `com.apple.preference.battery` · `com.apple.preference.energysaver` (10.10) |
| `Datetime` | `DATE_SETTINGS` | `dateandtime` | `com.apple.Date-Time-Settings.extension` | `com.apple.preference.datetime` |
| `Language` | `LOCALE_SETTINGS` | `regionlanguage` | `com.apple.Localization-Settings.extension` | `com.apple.Localization` |
| `Accounts` | `SYNC_SETTINGS` | `emailandaccounts` | `com.apple.Internet-Accounts-Settings.extension` | `com.apple.preferences.internetaccounts` |
| `Storage` | `INTERNAL_STORAGE_SETTINGS` | `storagesense` | `com.apple.settings.Storage` | `com.apple.settings.Storage` |

- Both functions need a `type`, and `canOpenSetting()` answers for that pane alone. Without one, or with a value outside `SettingType`, `canOpenSetting()` returns `false` and `setting()` rejects.
- Up to 0.0.15 `canOpenSetting` was a value without parentheses, and `setting()` without a `type` opened `General`. In JavaScript, `if (LaunchKit.utils.canOpenSetting)` without the call is now always true.
- Android opens settings from a browser from Android 14, and on Pixel phones from the March 2023 build of Android 13. `canOpenSetting()` is `false` below 13. On 13 it is `true` for Pixel phones only, and `false` for a Pixel 4, a Pixel 4 XL, and in Firefox, which does not tell the model. A Pixel on 13 with an older build opens nothing, though it is `true` there.
- Firefox for Android opens settings panes in 61–68 only.
- On Android, `canOpenSetting()` is `false` in Facebook below 593, Messenger below 560 (593 where its user agent says Facebook), Instagram below 461, Threads below 434, Baidu below 15.90, and in WeChat, QQ, Qzone, Weibo and TikTok.
- Facebook, Messenger, Instagram, Threads, UC Browser and QQ Browser ask the user before they open the settings. `setting()` resolves while the question is still open, whatever the user answers.
- Chrome from 110 and most browsers built on it tell the Android version and the phone's model a moment after the page loads. They never tell them on a plain http page, and in "Desktop site" only from Chrome 148 and Samsung Internet 31. Until they are told, `canOpenSetting()` is `true` for every pane, below Android 13 too.
- Call `canOpenSetting()` when the user taps, not while the page loads. On Windows and macOS its first call can take up to 0.4 s.
- `setting()` tries one URL and waits 750 ms. It rejects with an `Error` where `canOpenSetting()` is `false` for the same `type`, and when the URL does not open.
- `Storage` on OnePlus, Oppo and Realme (from Android 14) tries the storage screen first, then "About device". UC Browser tries the storage screen alone. Browsers built on Chromium 125 or later, except in-app browsers, ask "Continue to Settings?" before they open the second one. `setting()` resolves while the question is still open, whatever the user answers.
- `General` opens the first page of the settings on Windows and on macOS 10.10–12, and the page "General" from macOS 13.
- On macOS 11 and 12 `Battery` opens only on a Mac with a battery. A Mac without one opens the first page of the settings.

Older systems do not open every pane by URL:

| System | `canOpenSetting(type)` is `false` for |
| --- | --- |
| Windows 10 | `Accessibility`, on version 1507 `Network` too |
| macOS 10.10 | `Appearance`, `Storage` |
| macOS 10.11–10.15 | Every pane but `General` and `Accessibility` |
| macOS 11 | Every pane but `General`, `Accessibility` and `Battery` |
| macOS 12 | Every pane but `General`, `Accessibility`, `Battery` and `Language` |

Safari, Firefox and, on a plain http page, Chromium browsers report Windows 11 as 10 and every macOS from 10.15 as 10.15. The kit then tells the version by the system's fonts. Where that is not possible, `canOpenSetting()` is `true`. Version 1507 is known in Edge 12 and, on https pages, in Chromium browsers from 95.

Some makers close a pane to browsers. The kit knows the phone by its model name (`CPH…`, `LE2…`, `RMX…`, `V2…`, `2…`, `M2…`, `ELI-NX9` and others):

| Phone | Pane | `canOpenSetting(type)` | `setting(type)` |
| --- | --- | --- | --- |
| Honor (Android 14–16) | All | `false` | Rejects |
| Oppo, Realme (Android 14–17), OnePlus (14–16) | `General` | `false` | Rejects |
| Vivo (Android 14, 15) | `General` | `false` | Rejects |
| Vivo (Android 16) | `Storage`, `Language` | `false` | Rejects |
| Xiaomi, Redmi, POCO (Android 14–17) | `Accounts` | `false` | Rejects |
| OnePlus, Oppo, Realme (from Android 14) | `Storage` | `true` | Tries the storage screen, then "About device" |
| Oppo, Realme (Android 14) | `Battery` | `true` | Opens "Battery optimization" |

On Vivo with Android 16 and on Xiaomi with Android 14–17, `General` opens, and leads to the closed pane. In KakaoTalk and UC Browser, `canOpenSetting()` is `true` for the closed panes of the table too, except on Vivo with Android 16.

Firefox 61–68, "Desktop site" before Chrome 148 and Samsung Internet 31, and Chrome from 110 on a plain http page do not tell the model, and some phones of these makers have other names. There `canOpenSetting()` is `true` for a closed pane too, and `setting()` rejects. Two panes are the exception: `Battery` on Oppo and Realme (Android 14) and `Language` on Vivo (Android 16) open and close at once, and `setting()` resolves.

## Escaping in-app browsers

```js
if (LaunchKit.utils.canEscapeWebview) {
  await LaunchKit.escapeWebview()
}

// Another URL in place of the current page
await LaunchKit.escapeWebview({ url: 'https://example.com/checkout' })
```

`escapeWebview()` reopens a URL in the external browser. It resolves with `{route, url, verified}`.

| `route` | Where | URL opened | `verified` |
| --- | --- | --- | --- |
| `kakaotalk` | KakaoTalk (Android, iOS) | `kakaotalk://web/openExternal?url=<URL>` | `true` |
| `line` | LINE (Android, iOS) | the URL with `openExternalBrowser=1` | `false` |
| `weibo` | Weibo (Android) | the URL with `sinainternalbrowser=external` | `false` |
| `intent` | Other Android WebViews, not in WeChat, QQ, Qzone and Baidu | `intent://` for Chrome (`package=com.android.chrome`) | `true`, in Facebook, Messenger, Instagram and Threads `false` |
| `x-safari` | Other iOS WebViews on iOS 17.3+, not in Facebook, Messenger, Instagram, Threads, WeChat and Weibo; `https:` URLs only | `x-safari-<URL>` | `true` |

- `verified: false` means the escape was issued and its result could not be seen. The routes of LINE and Weibo load the URL in the same page. Facebook, Messenger, Instagram and Threads on Android ask before they open Chrome, and Cancel resolves too.
- `x-safari-` is an undocumented scheme. It always opens Safari, whatever the default browser. Safari knows it from iOS 17.3, and for `https:` URLs only.
- The `intent://` has no `S.browser_fallback_url`. Where it cannot open and the page stays, the promise rejects with `escape-failed`. On `escape-failed`, open the app in the current page.
- TikTok on Android opens Chrome from links in chats and search results. From links in profiles and stories nothing opens, and the promise rejects with `escape-failed`.
- UC Browser and QQ Browser on Android ask before they open Chrome. The promise rejects with `escape-failed` unless Chrome opens within 1 s.
- LINE opens nothing on LIFF pages, nor on Android in an iframe of another origin. The promise resolves with `verified: false` there too.
- Only http(s) URLs are reopened. Outside a WebView the promise rejects. Show the button only when `utils.canEscapeWebview` is `true`.
- Except in KakaoTalk and LINE, the promise also rejects in WebViews of these environments. KakaoTalk and LINE are not refused on a desktop either, but whether an external browser opens there is not confirmed.
  - WeChat, QQ, Qzone and Baidu on Android
  - Facebook and Messenger below 507, Instagram below 355 and Threads below 381 on Android
  - Weibo on Android, in an iframe of another origin
  - iOS below 17.3, and `http:` URLs on iOS
  - Facebook, Messenger, Instagram, Threads, WeChat and Weibo on iOS
  - Desktop

A page reopened in the same tab can escape again as soon as it loads, without end. `cooldown` refuses the repeated escape.

```js
await LaunchKit.escapeWebview({ cooldown: 5000 })  // ms, default 3000, 0 turns it off
```

`escape-cooldown` is raised only when all of these hold:

- the same tab escaped to the same URL less than `cooldown` ms ago;
- `navigator.userActivation.isActive` is `false`, or the engine has no `navigator.userActivation` and the route is `line` or `weibo`.

A user pressing the button again passes. An engine without `navigator.userActivation` refuses on the `line` and `weibo` routes only, a second press within `cooldown` included.

## Testing from the console

A call from the DevTools console has no focus, so app-switch detection does not work. With `debug` on, the kit pauses on `debugger` before the navigation. Pressing resume gives the focus back. Chrome counts a console command as a user action by default; where a browser does not, the call has no user activation either.

```js
LaunchKit.debug = true

await LaunchKit.app({ ios: { scheme: 'myapp://profile/42' } })
```

It pauses once per attempt judged by app-switch detection, in every method but `filepicker()`. An http(s) fallback, a store page and an escape with `verified: false` open without a pause. Turn it on only for testing.

---

## Notes

- Call the methods from a click or tap handler (a user gesture). Outside one, `app()` still tries every candidate, but `filepicker()` opens no picker.
- A resolved route means the page was judged to have left. It does not guarantee the app opened.
- A universal link to the current page's own domain opens in the browser, not in the app.
- In Android's "Desktop site" (Chrome 148+, Samsung Internet 31+, Firefox 33+), loading the kit starts a `SharedWorker` from a `blob:` URL. A page with a CSP needs `worker-src blob:`; without it the browser logs a violation, the Android version and the phone's model are not told, and every method still works.

## Browser support

Runs down to **IE 9**. Every method returns a `Promise`. IE 9–11 need a `Promise` polyfill.

| Environment | What happens |
| --- | --- |
| OS not detected, or Linux (ChromeOS, Tizen, webOS, …) | `app()` rejects `unsupported-os` · `map()` tries the fallback only · `setting()` rejects · `tel:`, `sms:`, `mailto:` still open |
| iOS below 9 | No universal links |
| iOS | No settings panes |
| Android Firefox below 41, 80, 81 · Opera below 14 | No `intent://` |
| Android Firefox | It asks before it opens an app: in private tabs from 44, and from 111 in every tab unless "Open links in apps" is set to "Always". The page is not told, so after `timeout` the fallback or the Play page loads behind the question, and an installed app still opens from it. `app()` has settled by then, with `all-failed` where there is neither · Settings panes in 61–68 only |
| Android WeChat, QQ, Qzone, Baidu | No `intent://`, scheme or `market://` |
| Android Facebook, Messenger, Instagram, TikTok, and user agents with `ultralite app_version/` | No `intent://` but in `escapeWebview()` |
| iOS WeChat | No scheme or `itms-apps://` · universal links from WeChat 7.0.5 |
| iOS QQ, QQBrowser, UC Browser, Qzone | No universal links |
| Weibo | No `intent://` · no scheme, universal link or native store without `assumeAllowedInApp: true` |
| Windows below 10, macOS below 10.10 | No settings panes |
| Android below 13, and 13 on a Pixel 4, a Pixel 4 XL and phones other than Pixel | No settings panes |

| Feature | Available in | Without it |
| --- | --- | --- |
| `Promise` | Chrome 32+, Edge 12+, Firefox 29+, Safari 8+ · no IE | Needs a polyfill |
| `fetch` | Chrome 42+, Edge 14+, Firefox 39+, Safari 10.1+ · no IE | `utils.getTrackId` / `getProductId` use `XMLHttpRequest` |
| Cross-origin `XMLHttpRequest` | IE 10+, Chrome 4+, Firefox 3.5+, Safari 4+ | `utils.getTrackId` / `getProductId` use `XDomainRequest`, from https pages only · `app()` looks up no id: pass `trackId` / `productId` or call `utils.*` first |
| `navigator.userActivation` | Chrome 72+, Firefox 120+, Safari 16.4+ | `userActivation` is `'unknown'` · the escape cooldown refuses on the `line` and `weibo` routes only |
| `navigator.getInstalledRelatedApps` | Chrome for Android 80+ | `detectInstalled` does not ask |
| `showOpenFilePicker` / `showDirectoryPicker` | Chrome and Edge 86+, Chrome for Android 132+ · no Firefox, Safari | Hidden `<input type="file">` |
| The input's `cancel` event | Chrome 113+, Firefox 91+, Safari 16.4+ | A cancel resolves 1 s after the page regains focus (Chrome and Edge on Windows, Firefox to 74 on Windows and to 90 on macOS: after the next mouse move, click or key press; on macOS also after the picker was closed with the mouse), or at the next click on the page |
| `Intl.Locale` | Chrome 74+, Firefox 75+, Safari 14+ · no IE | The likely region comes from web-locale-kit's built-in table |

Versions are from MDN's browser-compat-data.
