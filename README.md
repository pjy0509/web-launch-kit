![npm](https://img.shields.io/npm/v/web-launch-kit)
![bundle size](https://img.shields.io/bundlephobia/minzip/web-launch-kit)
![types](https://img.shields.io/npm/types/web-launch-kit)

*English · [한국어](./README.ko.md)*

# web-launch-kit

A TypeScript library for launching **external apps** and **communication intents**
from the web. Handles deep links / custom schemes, Android `intent://` URLs, iOS
universal links, and App Store / web-store fallbacks — trying each candidate in
order until one succeeds. Also covers `tel`, `sms`, `mailto`, a file picker, and
system-settings deep links.

```bash
npm install web-launch-kit
```

The bundle is self-contained (OS/locale detection is inlined) — no peer scripts required.

## API at a glance

`LaunchKit` is a singleton.

| Member | Signature | Description |
| --- | --- | --- |
| `LaunchKit.version` | `string` | The installed package version |
| `LaunchKit.debug` | `boolean` (get/set) | Pause on a `debugger` before each launch attempt; defaults to `false` |
| `LaunchKit.SettingType` | `enum` | Setting panes: `General`, `Network`, `Display`, `Appearance`, `Accessibility`, `Battery`, `Datetime`, `Language`, `Accounts`, `Storage` |
| `LaunchKit.app(options?)` | `Promise<AppOpenedBy>` | Launch an app via the best available route; resolves with which route opened it |
| `LaunchKit.telephone(options?)` | `Promise<void>` | Open the dialer (`tel:`) |
| `LaunchKit.message(options?)` | `Promise<void>` | Open the SMS composer (`sms:`) |
| `LaunchKit.mail(options?)` | `Promise<void>` | Open the mail composer (`mailto:`) |
| `LaunchKit.map(options?)` | `Promise<AppOpenedBy>` | Open a map by query, coordinate, or directions; native app per-OS with a Google Maps web fallback |
| `LaunchKit.filepicker(options?)` | `Promise<File[]>` | Pick files or a directory (File System Access API, with input fallback) |
| `LaunchKit.setting(type?)` | `Promise<void>` | Open a system-settings pane where supported |
| `LaunchKit.escapeWebview(options?)` | `Promise<void>` | Reopen a URL (the current page by default) in the external browser, escaping an in-app webview |
| `LaunchKit.utils` | object | `canOpenIntent` / `canOpenUniversal` / `canOpenSetting` / `canEscapeWebview` getters, plus async `getTrackId(bundleId)` / `getProductId(packageFamilyName, language?, country?)` |

`AppOpenedBy` is one of: `"scheme"`, `"universal"`, `"intent"`, `"fallback"`, `"store"`.

`app()` and `map()` reject with a `LaunchError` — a real `Error` carrying two extra fields:

| Field | Type | Description |
| --- | --- | --- |
| `code` | `"unsupported-os" \| "no-candidates" \| "all-failed"` | Why it failed |
| `attempted` | `readonly LaunchAttempt[]` | `{ by, url, index, total }` for every candidate tried |

---

## ESM

```js
import LaunchKit from 'web-launch-kit'

await LaunchKit.telephone({ to: '+821012345678' })
```

## CommonJS

The bundle is built with `exports: "named"`, so the singleton lives under `.default`:

```js
const { default: LaunchKit } = require('web-launch-kit')

LaunchKit.telephone({ to: '+821012345678' })
```

## UMD (browser `<script>`)

The global `LaunchKit` is a namespace object; the singleton is `LaunchKit.default`.
`SettingType` is also reachable as `LaunchKit.SettingType`.

```html
<script src="https://unpkg.com/web-launch-kit/dist/launch-kit.umd.min.js"></script>
<script>
    document.querySelector('#call').addEventListener('click', function () {
        window.LaunchKit.default.telephone({to: '+821012345678'})
    })
</script>
```

## TypeScript

The singleton shape is exported as `LaunchKitInstance`, and every option object has a
named type: `AppOpenOptions`, `AndroidAppInfo`, `IOSAppInfo`, `WindowsAppInfo`,
`MacOSAppInfo`, `TelephoneOptions`, `MessageOptions`, `MailOptions`, `MapOptions`,
`FilepickerOptions`, `EscapeWebviewOptions`. `SettingType` is a value export;
`AppOpenedBy` is a type.

```ts
import LaunchKit, {
  SettingType,
  type AppOpenOptions,
  type AppOpenedBy,
} from 'web-launch-kit'

const options: AppOpenOptions = {
  ios: { universal: 'https://example.com/profile/42', bundleId: 'com.example.myapp' },
}

const openedBy: AppOpenedBy = await LaunchKit.app(options)

if (LaunchKit.utils.canOpenSetting) await LaunchKit.setting(SettingType.Network)
```

## Launching an app

`app()` takes per-platform options and only acts on the block matching the current
OS. It builds an ordered list of candidates and tries each until one launches the
app, resolving with the route that worked.
```mermaid
flowchart TD
    A([LaunchKit.app called]) --> B{Detect OS via PlatformKit}
    B -->|unknown| E1([Reject: unsupported OS])
    B -->|android| AND
    B -->|ios| IOS
    B -->|windows| WIN
    B -->|macos| MAC

    subgraph AND["android · resolveOptions"]
        A1{"intent given, but scheme /<br/>packageName / fallback missing?"}
        A1 -->|yes| A2["parseIntentURL:<br/>derive scheme · packageName · fallback"]
        A1 -->|no| A3
        A2 --> A3{"allowIntent, and scheme given<br/>but intent missing?"}
        A3 -->|yes| A4["createIntentURL:<br/>scheme + packageName + fallback"]
        A3 -->|no| A5
        A4 --> A5["Priority list:<br/>intent (if allowIntent and canOpenIntent) ⭢ scheme (if canOpenScheme)<br/>⭢ fallback ⭢ app store (if canOpenScheme) ⭢ web store"]
    end

    subgraph IOS["ios · resolveOptions"]
        I1{"bundleId given, but trackId missing?"}
        I1 -->|yes| I2["getTrackId:<br/>iTunes lookup API (bundleId ⭢ trackId)"]
        I1 -->|no| I3
        I2 --> I3["Priority list:<br/>universal (if canOpenUniversal) ⭢ scheme (if canOpenScheme)<br/>⭢ fallback ⭢ app store (if canOpenScheme) ⭢ web store"]
    end

    subgraph WIN["windows · resolveOptions"]
        W1{"packageFamilyName given,<br/>but productId missing?"}
        W1 -->|yes| W2["getProductId:<br/>packageFamilyName ⭢ productId"]
        W1 -->|no| W3
        W2 --> W3["Priority list:<br/>scheme ⭢ fallback<br/>⭢ app store ⭢ web store (by productId)"]
    end

    subgraph MAC["macos · resolveOptions"]
        M1{"bundleId given, but trackId missing?"}
        M1 -->|yes| M2["getTrackId:<br/>iTunes lookup API (bundleId ⭢ trackId)"]
        M1 -->|no| M3
        M2 --> M3["Priority list:<br/>scheme ⭢ fallback<br/>⭢ app store ⭢ web store (by trackId)"]
    end

    subgraph LOC["web store · createWebStoreURL"]
        L1{"country given?"}
        L1 -->|yes| L3["Play · MS Store: hl / gl parameters<br/>App Store: /country/ path + l parameter"]
        L1 -->|no| L2["Derive from language:<br/>region subtag ⭢ Intl.Locale.maximize()<br/>⭢ omit (store geolocation)"]
        L2 --> L3
    end

    A5 -.->|"web store"| L1
    I3 -.->|"web store"| L1
    W3 -.->|"web store"| L1
    M3 -.->|"web store"| L1

    AND --> P
    IOS --> P
    WIN --> P
    MAC --> P

    P{"Any URL candidates?"} -->|no| E2([Reject: no openable URL candidates])
    P -->|yes| Q{"Next candidate type?"}
    Q -->|"function fallback"| R["Invoke fallback function"] --> G
    Q -->|"URL string"| O["openURL(index, url, timeout)"]
    O --> F{Opened?}
    F -->|yes| G(["Resolve AppOpenedBy:<br/>'intent' · 'universal' · 'scheme' · 'fallback' · 'store'"])
    F -->|no| H{"Candidates remaining?"}
    H -->|yes| Q
    H -->|no| E3(["Reject: all attempted URLs failed<br/>(error lists every tried URL)"])

    subgraph openURL["openURL · app-switch detection"]
        T0["Register blur + visibilitychange listeners"] --> T1{"Document focused?"}
        T1 -->|no| T2["restoreFocus:<br/>window ⭢ body ⭢ hidden input"]
        T1 -->|yes| T3
        T2 --> T3{"Environment?"}
        T3 -->|cordova| T4["InAppBrowser.open / window.open ('_system')"]
        T3 -->|browser| T5{"userActivation active<br/>or first attempt?"}
        T5 -->|yes| T6["top.location.href = url"]
        T5 -->|no| T7["Hidden anchor + synthetic click"]
        T6 --> T8["+ hidden iframe (removed after 500ms)"]
        T7 --> T8
        T4 --> T9
        T8 --> T9{"blur / hidden fired?"}
        T9 -->|"yes ⭢ wait focus"| T10([resolve: app opened])
        T9 -->|"no, until timeout"| T11([reject: app not detected])
    end

    O -.->|delegates to| T0
```

```js
import LaunchKit from 'web-launch-kit'

const openedBy = await LaunchKit.app({
  android: {
    scheme: 'myapp://profile/42',
    packageName: 'com.example.myapp',
    allowAppStore: true,
    allowWebStore: true,
    language: 'ko', // web-store UI language
    country: 'KR',  // omit to derive from language (region subtag → Intl.Locale.maximize())
  },
  ios: {
    universal: 'https://example.com/profile/42',
    scheme: 'myapp://profile/42',
    bundleId: 'com.example.myapp', // resolved to a trackId for the store fallback
    allowAppStore: true,
  },
})

console.log(openedBy) // "universal" | "scheme" | "intent" | "fallback" | "store"
```

Per-platform fields: Android accepts `intent` / `scheme` / `packageName` / `fallback` /
`allowIntent` (scheme ⇄ intent are derived from each other); iOS accepts `universal` / `scheme` /
`bundleId` / `trackId`; Windows accepts `scheme` / `packageFamilyName` / `productId`;
macOS accepts `scheme` / `bundleId` / `trackId`. All accept `fallback`, `timeout`,
`allowAppStore`, `allowWebStore`, `language`, `country`.

`language` / `country` localize the **web-store** candidate only — `hl` / `gl` on
Google Play and the Microsoft Store, a country path segment plus `l` on the App
Store. When `country` is omitted it is derived from `language`: a region subtag
wins (`ko-KR` → `KR`), then `Intl.Locale.maximize()` where the runtime supports
it. When neither yields a region, the country is simply dropped and the store
falls back to its own geolocation — a wrong country can land on an
"not available in your region" page, so omission is the safe default. Native
app-store schemes (`market://`, `itms-apps://`, …) are untouched; the OS renders
those in the device locale.

`onAttempt` fires synchronously before each candidate, which is where you drive the waiting
UI — there is otherwise nothing on screen for the length of the timeout.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://profile/42', packageName: 'com.example.myapp', allowWebStore: true },
  onAttempt({ by, index, total }) {
    setStatus(by === 'store' ? 'Go to the store' : 'Opening the app… (' + (index + 1) + '/' + total + ')')
  },
})
```

A second call while one is still running returns the same promise, so a double tap cannot
start a second chain that navigates over the first.

Android and iOS additionally accept
`assumeAllowedInApp` — declare it `true` only when your app is whitelisted by a
partner-gated in-app browser (e.g. Weibo) so scheme / universal-link candidates are
kept there; it never bypasses hard-blocked webviews or OS version requirements.

## Communication intents

```js
import LaunchKit from 'web-launch-kit'

await LaunchKit.telephone({ to: '+821012345678' })

await LaunchKit.message({ to: '+821012345678', body: 'hello' })

await LaunchKit.mail({
  to: ['a@example.com', 'b@example.com'],
  cc: 'c@example.com',
  subject: 'Hi',
  body: 'from web-launch-kit',
})
```

## File picker

```js
import LaunchKit from 'web-launch-kit'

// Files (uses showOpenFilePicker where available, falls back to <input type=file>)
const files = await LaunchKit.filepicker({ accept: ['image/*', '.pdf'], multiple: true })

// A directory (recursive; webkitRelativePath is populated)
const tree = await LaunchKit.filepicker({ directory: true })
```

Cancelling resolves with `[]`. Engines with a `cancel` event report it immediately; the rest
are detected by regaining focus with an empty value, which takes a moment longer.

## Maps

`map()` takes an intent — a search query, a coordinate, or a route — and builds the
right URL for the current OS (`maps://` on iOS/macOS, `geo:` on Android, `bingmaps:`
on Windows), falling back to Google Maps on the web.

```js
import LaunchKit from 'web-launch-kit'

// Search for a place
await LaunchKit.map({ query: 'Seoul City Hall' })

// Show a coordinate with a labelled pin
await LaunchKit.map({ coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15 })

// Directions (origin defaults to current location when omitted)
await LaunchKit.map({ directions: { destination: 'Seoul Station', origin: [37.5665, 126.9780] } })
```

Provide exactly one of `query` / `coordinate` / `directions`; when several are set,
`directions` wins, then `coordinate`, then `query`. A `label` with `coordinate`
renders a named pin on iOS/macOS/Windows and is ignored on Android, where `geo:`
handlers other than Google Maps misread the labelled form as a search. Android's
`geo:` scheme also has no standard directions support, so routes use the Google Maps
fallback there, and on Windows the discontinued Maps app means `bingmaps:` usually
defers to the web fallback too.

## Testing from the console

Calling a launch method from the DevTools console leaves the page without focus and without
user activation. Neither can be restored programmatically, so the attempt fails and
app-switch detection has nothing to observe — the same call from a click handler works fine.

Set `debug` to pause before the navigation. Pressing resume hands focus and activation back,
so the console behaves like a real tap.

```js
LaunchKit.debug = true

await LaunchKit.app({ ios: { scheme: 'myapp://profile/42' } })
```

Leave it off otherwise — every launch method routes through the same place, so it would
pause on `telephone`, `message`, `mail`, and `map` too, once per candidate.

## System settings

```js
import LaunchKit from 'web-launch-kit'

if (LaunchKit.utils.canOpenSetting) {
  await LaunchKit.setting(LaunchKit.SettingType.Network)
}
```

## Escaping in-app browsers

`escapeWebview()` reopens a URL — the current page by default — in the external
default browser, escaping the in-app webview the page is trapped in.

```js
import LaunchKit from 'web-launch-kit'

if (LaunchKit.utils.canEscapeWebview) {
  await LaunchKit.escapeWebview()
}

// Or send a specific URL out instead of the current page
await LaunchKit.escapeWebview({ url: 'https://example.com/checkout' })
```

The route depends on the environment. KakaoTalk exposes a dedicated
`kakaotalk://web/openExternal` scheme and LINE honors the documented
`openExternalBrowser=1` query parameter — both work on Android and iOS. Other
webviews fall back to the OS route: a Chrome-pinned `intent://` URL on Android
(the original URL rides along as `S.browser_fallback_url`, so a Chrome-less
device stays in place), and the undocumented `x-safari-` scheme on iOS — which
works on iOS 15 and 17+ but not 16, always opens Safari regardless of the
default browser, and is blocked inside Meta's webviews (Facebook, Instagram).
Only http(s) URLs can be reopened. Outside a webview, or where no route is
available (hard-blocked webviews, iOS 16, desktop), the promise rejects — gate
the button on `utils.canEscapeWebview`.

---

## Notes

- **Deep links need a real user gesture.** Universal links and custom schemes are
  unreliable when triggered programmatically or from a same-origin context — they
  fall back to the web instead of opening the app. Call `app()` from a click/tap handler.
- **`app()` resolves with the route, not a guarantee of launch.** Detection relies on
  focus/visibility heuristics with per-OS timeouts; a resolved `AppOpenedBy` means that
  candidate was attempted and the page appeared to background, not a hard confirmation.
- **`utils.getTrackId` / `getProductId` are async** and cached for an hour, so calling one
  during page setup keeps `app()` from resolving the id inline. `app()` must run inside a
  user gesture, so when the id is missing it looks it up synchronously rather than awaiting
  and losing user activation. Passing `trackId` / `productId` directly skips it entirely.
  `getProductId` also takes optional `language` / `country` to pin the Microsoft catalog
  language and market — pass the same values you will give `app()`, since whether a lookup
  succeeds can depend on the market and the pre-warmed cache should cover the same one.
  When omitted, the market is derived the same way as the web-store country: explicit region
  subtag first, then `Intl.Locale.maximize()` where the runtime supports it, then `en-US` / `US`.
  `getTrackId` needs no locale — iTunes lookup is market-independent.
- **Store-id lookups depend on remote APIs** (iTunes Lookup, Microsoft display catalog)
  and are cached for one hour; failures resolve to `undefined` rather than throwing.
- **In-app browsers are gated per candidate.** Inside webviews that block launches
  (WeChat, QQ, Qzone, Baidu; Weibo unless partnered), dead candidates — custom schemes,
  `intent://`, and store schemes like `market://` — are skipped up front instead of
  burning their timeouts, so the chain falls straight through to `fallback` / web store
  (the only routes that work there). Whitelisted partner apps opt back in with
  `assumeAllowedInApp: true`.
- **`allowIntent: false` drops the Android `intent://` route.** A derived `intent://` carries
  `S.browser_fallback_url` — your `fallback` when you gave a URL, otherwise the store when a
  `packageName` is present — so the browser handles that hop itself during the first attempt.
  That is the fastest route to the store for a user without the app, but it also means the
  first attempt always lands somewhere, and the plain scheme behind it never runs. Set
  `allowIntent: false` to skip the route entirely and let the chain decide the order: scheme,
  then `fallback`, then the store you allowed. An explicit `intent` is gated too, though the
  scheme, `packageName` and `fallback` parsed out of it are still used.
- **`map()` uses the per-OS timeout** for each candidate, and resolves with the route that
  worked just like `app()`.
- **Web fallbacks resolve on navigation.** A `fallback` or web-store candidate replaces the
  document, so there is no app switch to wait for — those resolve as soon as the navigation
  is issued instead of risking a rejection after the move already succeeded.
- **Unplanned navigations settle too.** A candidate that turns into a real navigation — a
  universal link whose app is not installed, an intent whose browser fallback fires — used to
  unload the document before the timeout, losing the result. `pagehide` now resolves the
  candidate, and since an app switch fires `hidden` without `pagehide`, the two cases stay
  distinguishable. The resolve runs during unload, where `sendBeacon` still delivers.

## Browser support

Runs down to **IE 9**.
