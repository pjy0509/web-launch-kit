import packageJSON from "./package.json" with {type: 'json'};
import PlatformKit, {Browsers, type InAppBrowsers, type OS} from 'web-platform-kit';
import EventKit from 'web-event-kit';
import {getAndroidModel, isOnePlusModel, isOppoModel, isPixel4Model, isPixelModel, isRealmeModel, isVivoModel, isXiaomiModel, readAndroidModel} from "./utils/android-model";
import {createHiddenElement} from "./utils/create-hidden-element";
import {getProductId, getProductIdAsync, getTrackId, getTrackIdAsync} from "./utils/get-id";
import {getTopmostWindow} from "./utils/get-topmost-window";
import {DocumentLike, getGlobal, GlobalLike, NavigatorLike, RelatedApplicationLike} from "./utils/get-global";
import {resolveRegion} from "./utils/resolve-region";

/* ----------------------------------------------------------------------------
 * Types
 * ---------------------------------------------------------------------------- */

interface FileSystemDirectoryHandleLike extends FileSystemDirectoryHandle {
    values(): AsyncIterator<FileSystemHandle>;
}

interface OpenFilePickerOptions {
    excludeAcceptAllOption?: boolean;
    id?: string;
    multiple?: boolean;
    startIn?: OpenPickerStartIn;
    types?: {
        description?: string;
        accept: Record<string, string[]>;
    }[];
}

interface OpenDirectoryPickerOptions {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: OpenPickerStartIn;
}

interface IteratorYieldResult<TYield> {
    done?: false;
    value: TYield;
}

interface IteratorReturnResult<TReturn> {
    done: true;
    value: TReturn;
}

interface AsyncIterator<T, TReturn = any, TNext = any> {
    next(...[value]: [] | [TNext]): Promise<IteratorResult<T, TReturn>>;

    return?(value?: TReturn | PromiseLike<TReturn>): Promise<IteratorResult<T, TReturn>>;

    throw?(e?: any): Promise<IteratorResult<T, TReturn>>;
}

type IteratorResult<T, TReturn = any> = IteratorYieldResult<T> | IteratorReturnResult<TReturn>;

declare type URLCandidate = URL | string;

declare type URLCandidateOrFallback = URLCandidate | (() => any);

declare type URLStringOrFallback = string | (() => any);

export declare type OpenPickerStartIn = 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';

export declare type AppOpenedBy = 'scheme' | 'universal' | 'intent' | 'fallback' | 'store';

export declare type LaunchErrorCode =
    'unsupported-os'
    | 'no-candidates'
    | 'all-failed'
    | 'not-in-webview'
    | 'not-a-web-url'
    | 'no-escape-route'
    // This tab escaped to the same URL moments ago and no gesture is active (on
    // LINE's route also where the engine cannot tell): the reopened page landed
    // back here, and escaping again would loop.
    | 'escape-cooldown'
    // The escape was issued and the page never left.
    | 'escape-failed';

/**
 * Which door {@link LaunchKitInstance.escapeWebview} used.
 */
export declare type EscapeWebviewRoute = 'kakaotalk' | 'line' | 'intent' | 'x-safari';

/**
 * What the engine says about this document's user activation.
 *
 * - `active`  — a gesture is live right now; every route is open.
 * - `sticky`  — the reader has interacted at some point, but the transient
 *               window has passed. A page reached from another page of the same
 *               origin may report it before anyone touches it (Chrome from 142).
 * - `none`    — the engine reports neither. A launch is still tried, but the
 *               browser may refuse it or ask first.
 * - `unknown` — the engine does not report activation at all (Chrome below 72,
 *               Edge below 79, Firefox below 120, Safari below 16.4, IE).
 *               Nothing can be concluded, so nothing is refused but a LINE
 *               escape repeated within the cooldown.
 */
export declare type UserActivationState = 'active' | 'sticky' | 'none' | 'unknown';

export declare interface EscapeWebviewResult {
    readonly route: EscapeWebviewRoute;
    readonly url: string;
    /**
     * Whether leaving was actually observed. A route that navigates the current
     * page to an http(s) URL (LINE) cannot be told apart from staying put, so it
     * resolves `false`: the escape was issued, not confirmed.
     */
    readonly verified: boolean;
}

export declare interface LaunchAttempt {
    readonly by: AppOpenedBy;
    readonly url: string;
    readonly index: number;
    readonly total: number;
    /**
     * What decided this sequence: `'api'` when getInstalledRelatedApps gave a
     * trusted answer that reshaped the candidates, `'timeout'` when the
     * classic heuristic is doing the judging. Absent where detection never
     * applied (non-Android, `'off'`, no manifest).
     */
    readonly detected?: 'api' | 'timeout';
}

export declare interface LaunchError extends Error {
    readonly code: LaunchErrorCode;
    readonly attempted: readonly LaunchAttempt[];
}

interface EventConfig {
    target?: EventTarget;
    type?: string;
}

interface FocusEventConfig {
    focus: EventConfig;
    blur: EventConfig;
    visibilitychange: EventConfig;
}

interface IntentInfo {
    scheme?: string;
    packageName?: string;
    fallback?: string;
}

export declare interface AppInfo {
    scheme?: URLCandidate;
    /**
     * Tried after the app candidates and before the store. An http(s) URL
     * replaces the page and ends the sequence: the store candidates after it
     * never run. A function is called; returning resolves `'fallback'`,
     * throwing moves on to the store. A promise it returns is waited for, and
     * a rejection counts as a throw.
     */
    fallback?: URLCandidateOrFallback;
    timeout?: number;
    allowAppStore?: boolean;
    allowWebStore?: boolean;
    language?: string;
    country?: string;
    /**
     * Extra query parameters for every store URL this OS resolves: the native
     * store scheme, the web store page, and the Play page a built `intent://`
     * carries in `S.browser_fallback_url`. In Firefox for Android from 79 an intent
     * built without a `fallback` names no package with them, as Firefox would open
     * Google Play without them (a web address as `scheme` keeps its package).
     * Keys and values are URL-encoded here.
     *
     * @example `{ referrer: 'atlas=abc.def' }` on Android, `{ cid: 'abc.def' }` on Windows.
     */
    storeParams?: Record<string, string>;
}

export declare interface AndroidAppInfo extends AppInfo {
    /**
     * In Firefox for Android from 79 an http(s) `S.browser_fallback_url` and the `package=`
     * beside it are taken out, and that page is opened as the `fallback` unless one is given.
     * `package=` stays where the page is just that app's on Google Play. An intent for a web
     * address is not changed, but with such a page it is left out beside a `scheme` for an
     * app. In 59-68 every intent with another address, `action` or the like than such a
     * `scheme` is left out.
     */
    intent?: URLCandidate;
    /**
     * Android browsers open Google Play for a missing app when an intent names its package;
     * Chrome opens an http(s) fallback of the intent instead. The `intent://` built from
     * `scheme` therefore names the package only with an http(s) `fallback`, or without a
     * `fallback` where a store is allowed. Firefox for Android from 79 gets no intent with
     * an http(s) `fallback`, so any app that handles the scheme can open there (a web address
     * as `scheme` still gets one, and a scheme with a capital letter one without the package).
     */
    packageName?: string;
    allowIntent?: boolean;
    assumeAllowedInApp?: boolean;
}

export declare interface IOSAppInfo extends AppInfo {
    universal?: URLCandidate;
    bundleId?: string;
    trackId?: string;
    assumeAllowedInApp?: boolean;
}

export declare interface WindowsAppInfo extends AppInfo {
    packageFamilyName?: string;
    productId?: string;
}

export declare interface MacOSAppInfo extends AppInfo {
    bundleId?: string;
    trackId?: string;
}

export declare interface AppOpenOptions {
    android?: AndroidAppInfo;
    ios?: IOSAppInfo;
    windows?: WindowsAppInfo;
    macos?: MacOSAppInfo;
    onAttempt?: (attempt: LaunchAttempt) => void;
    /**
     * Whether to ask `navigator.getInstalledRelatedApps()` before the candidates
     * (Android; needs a `<link rel="manifest">` naming the app in
     * `related_applications`, the `asset_statements` of the app's own manifest
     * naming this origin, and a package name: `packageName`, or `package=` in
     * `intent`). An answer later than 200 ms is ignored.
     *
     * - `'auto'` (default): only a positive answer is trusted — a confirmed
     *   install drops the store candidates. An empty answer changes nothing:
     *   an app whose `asset_statements` does not name this origin reads as
     *   absent even when installed, and so does every app in incognito mode.
     * - `'strict'`: an empty answer is trusted as "not installed" — the
     *   scheme/intent candidates are dropped and the next candidate (the
     *   fallback or the store) opens without the timeout wait, in incognito mode
     *   too. Only for pages whose apps name this origin in `asset_statements`.
     * - `'off'`: never ask.
     *
     * Nothing is dropped where it would leave no candidate.
     */
    detectInstalled?: 'auto' | 'strict' | 'off';
}

export declare interface TelephoneOptions {
    to?: string;
}

export declare interface MessageOptions {
    to?: string | string[];
    body?: string;
}

export declare interface MailOptions {
    to?: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject?: string;
    body?: string;
}

export declare interface FilepickerOptions {
    accept?: string | string[];
    id?: string;
    directory?: boolean;
    multiple?: boolean;
    startIn?: OpenPickerStartIn;
}

export declare interface MapOptions {
    query?: string;
    coordinate?: [number, number];
    label?: string;
    directions?: {
        destination: string | [number, number];
        origin?: string | [number, number];
    };
    zoom?: number;
    fallback?: URLStringOrFallback;
    onAttempt?: (attempt: LaunchAttempt) => void;
}

export declare interface EscapeWebviewOptions {
    url?: URLCandidate;
    /**
     * How long (ms) after an escape from this tab another one to the same URL is
     * refused. The reopened page can be the one that issued the escape, as with a
     * LINE hint the app ignores, and without a cooldown it escapes again, forever.
     * A call made while a tap is active passes, except on the LINE route where
     * the browser does not report user activation. `0` disables it.
     */
    cooldown?: number;
}

/**
 * Auxiliary helpers for {@link LaunchKitInstance} — environment probes and store-id lookups.
 */
interface LaunchKitUtils {
    /**
     * Whether Android `intent://` links can launch apps in the current browser.
     *
     * @remarks
     * `false` outside Android; in Firefox below 41, 80 and 81 and in Opera below 14; and
     * inside in-app browsers where an intent is reported or taken not to launch: WeChat, QQ,
     * Qzone, Baidu, Weibo, Facebook, Messenger, Instagram, TikTok and TikTok Lite.
     */
    get canOpenIntent(): boolean;

    /**
     * Whether iOS universal links are available in the current environment.
     *
     * @remarks
     * `false` outside iOS or below iOS 9, and in apps and browsers where universal links
     * are reported or taken to be blocked: WeChat below 7.0.5, QQ, Qzone, QQ Browser and
     * UC Browser. Reports disagree for QQ, QQ Browser and UC Browser.
     * Weibo is partner-gated — this getter reports the non-partner default; whitelisted
     * apps opt back in per call via `IOSAppInfo.assumeAllowedInApp` instead.
     */
    get canOpenUniversal(): boolean;

    /**
     * Whether {@link LaunchKitInstance.setting} can open this settings pane here.
     *
     * @param type - The settings pane to ask about.
     * @returns `false` too for a missing `type` and for one that is no {@link SettingType}.
     *
     * @remarks
     * No pane opens on iOS, on Android where {@link canOpenIntent} is `false`, below 13 and on 13
     * but for a Pixel other than 4 and 4 XL whose browser tells the model (Firefox does not),
     * in Firefox for Android but 61–68, on Windows below 10, on macOS below 10.10, on Linux
     * (ChromeOS, Tizen, webOS and KaiOS included), and on an undetected OS.
     *
     * Some phone makers close a pane to browsers: `General` on OnePlus, Oppo and Realme
     * (Android 14 to 16) and on Vivo (14, 15), `Storage` and `Language` on Vivo (16), `Accounts`
     * on Xiaomi (14 to 16). For two more the kit opens another screen, and this is `true`:
     * "About device" for `Storage` on OnePlus, Oppo and Realme (14 to 16), "Battery
     * optimization" for `Battery` on Oppo and Realme (14).
     *
     * Chrome from 110 and most browsers built on it tell the Android version and the model a
     * moment after the page has loaded, so call it when the user taps. Until then, and for good
     * on a plain http page, this is `true` for every pane. Firefox 61–68 does not tell the
     * model, nor does Chrome in "Desktop site": a pane closed by the maker is `true` there.
     */
    canOpenSetting(type: SettingType): boolean;

    /**
     * Whether {@link LaunchKitInstance.escapeWebview} has an escape route in the current environment.
     *
     * @remarks
     * `true` inside the KakaoTalk / LINE in-app browsers, which ship dedicated routes on
     * both Android and iOS. Other webviews depend on the OS route: Android needs a working
     * `intent://` (see {@link canOpenIntent}), iOS needs the undocumented `x-safari-` scheme
     * (iOS 17.3+, not inside Facebook / Instagram / Threads / WeChat / Weibo). That scheme
     * reopens `https:` URLs only, so this is `false` on an `http:` page there, although an
     * `https:` URL passed as `url` can still be reopened. `false` outside a webview, and on
     * every other system but for a KakaoTalk or LINE user agent.
     */
    get canEscapeWebview(): boolean;

    /**
     * What the engine says about this document's user activation, so a surface
     * can decide between launching now and asking the reader to press something.
     *
     * @see UserActivationState
     */
    get userActivation(): UserActivationState;

    /**
     * Looks up an App Store `trackId` from an iOS/macOS bundle id (async, non-blocking).
     *
     * @param bundleId - The app's bundle identifier (e.g. `'com.example.app'`).
     * @returns The numeric track id as a string, or `undefined` if not found.
     *
     * @remarks
     * Asks the iTunes Lookup API with `fetch`, else `XMLHttpRequest`, else `XDomainRequest`
     * (IE 9, from an https page only). A found id is kept for one hour in `localStorage`
     * (in memory where storage is unusable); a miss is kept in memory for one hour.
     * Never rejects: a failure resolves `undefined`.
     */
    getTrackId(bundleId: string): Promise<string | undefined>;

    /**
     * Looks up a Microsoft Store `ProductId` from a package family name (async, non-blocking).
     *
     * @param packageFamilyName - The Windows package family name.
     * @param language - Overrides the catalog language (BCP-47 tag).
     * @param country - Overrides the catalog market (alpha-2 region).
     * @returns The product id, or `undefined` if not found.
     *
     * @remarks
     * Asks the Microsoft display catalog the same way as {@link getTrackId}, and keeps the
     * answer per market. The market is `country` when it is alpha-2, else the region of
     * `language` (the detected language when omitted) or its likely region
     * (`LocaleKit.maximize`), else `US`. Pass the same `language` / `country` as the
     * `app()` call, so the kept id covers the same market.
     */
    getProductId(packageFamilyName: string, language?: string, country?: string): Promise<string | undefined>;
}

/**
 * Launcher for external apps and communication intents from the web.
 *
 * Opens installed apps via custom schemes, Android `intent://` URLs and iOS
 * universal links, trying each candidate in order, with a fallback and App Store /
 * web-store candidates after them. Also covers `tel`, `sms`, `mailto`, maps, a file
 * picker, system-settings panes, and leaving an in-app browser.
 *
 * @remarks
 * App-opening relies on focus/visibility heuristics with per-OS timeouts; a resolved
 * route means a candidate was attempted and the page appeared to background, not a
 * confirmed launch. Call these methods from a click or tap handler: user activation
 * picks the route a candidate is fired by.
 *
 * @example
 * ```ts
 * const openedBy = await LaunchKit.app({
 *      android: {
 *          scheme: 'myapp://profile/42',
 *          packageName: 'com.example.myapp',
 *          allowAppStore: true,
 *      },
 *      ios: {
 *          universal: 'https://example.com/profile/42',
 *          scheme: 'myapp://profile/42',
 *          bundleId: 'com.example.myapp',
 *          allowAppStore: true,
 *      },
 *      windows: {
 *          scheme: 'myapp://profile/42',
 *          productId: '9NCB4Z0TZ6RR',
 *          allowAppStore: true,
 *      },
 *      macos: {
 *          scheme: 'myapp://profile/42',
 *          fallback: 'https://example.com/download',
 *      },
 * });
 * ```
 */
export interface LaunchKitInstance {
    /**
     * The installed package version.
     */
    readonly version: string;

    /**
     * Enum of system-settings panes (alias of the named {@link SettingType} export).
     */
    readonly SettingType: typeof SettingType;

    /**
     * Pauses on a `debugger` statement before each attempt judged by app-switch detection.
     * Defaults to `false`.
     *
     * @remarks
     * Calling a launch method from the DevTools console leaves the page without focus, so
     * app-switch detection cannot work; where the console does not count as a user action
     * (in Chrome it does by default) there is no user activation either. With this on,
     * execution pauses before the navigation, and pressing resume hands the focus back. It
     * pauses in every method but `filepicker()`, once per such attempt; an http(s) fallback
     * or web-store page and LINE's escape open without a pause.
     *
     * @example
     * ```ts
     * LaunchKit.debug = true;
     * await LaunchKit.app({ ios: { scheme: 'myapp://' } });
     * ```
     */
    get debug(): boolean;

    set debug(value: boolean);

    /**
     * Auxiliary helpers: capability probes and async store-id lookups.
     */
    readonly utils: LaunchKitUtils;

    /**
     * Attempts to open an installed app for the current OS, trying each resolved
     * candidate in order until one appears to launch it.
     *
     * @param options - Per-platform launch info; only the block matching the current OS is used.
     * @returns The route that opened the app: `'scheme'`, `'universal'`, `'intent'`, `'fallback'`, or `'store'`.
     *
     * @remarks
     * Candidates are ordered per platform (e.g. iOS: universal → scheme → fallback →
     * store). A resolved value means that route was attempted and the page backgrounded,
     * not a guaranteed launch; an http(s) fallback or web-store page resolves as soon as
     * it is opened, and ends the sequence. While a call is pending, another call returns
     * the same promise. Rejects with a {@link LaunchError}: `unsupported-os`,
     * `no-candidates` or `all-failed`. A missing `trackId` / `productId` is looked up from
     * `bundleId` / `packageFamilyName` with a blocking request, only when a store
     * candidate is allowed. IE 9 makes none: pass the id, or call `utils.getTrackId` /
     * `utils.getProductId` first.
     *
     * In an incognito tab of Chrome 44-116 on Android an `intent` that carries an http(s)
     * fallback is the only candidate tried, but for a cross-origin iframe below 111. With the
     * app installed, Chrome's own prompt ("Leave Incognito mode?" from 59) opens the app or
     * that fallback, and the promise rejects with `all-failed` while it is open. With the app
     * missing, Chrome opens the fallback itself; a Google Play fallback can open nothing there
     * without the Play app, or after "Stay" up to Chrome 84.
     */
    app(options?: AppOpenOptions): Promise<AppOpenedBy>;

    /**
     * Opens the dialer with a `tel:` URL.
     *
     * @param options - The recipient number in `to`.
     * @returns Resolves when the page appears to background; rejects with a
     * {@link LaunchError} `all-failed` when it does not within the OS timeout.
     *
     * @remarks
     * Per RFC 3966, `+` is preserved and visual separators (spaces, dashes, dots,
     * parens) are stripped before dialing. An extension (`ext. 12`, `x12`, `;ext=12`,
     * `내선 12`) is dialed after a pause, written `,12`.
     */
    telephone(options?: TelephoneOptions): Promise<void>;

    /**
     * Opens the SMS composer with an `sms:` URL.
     *
     * @param options - One or more recipients in `to`, and an optional `body`.
     * @returns Resolves when the page appears to background; rejects with a
     * {@link LaunchError} `all-failed` when it does not within the OS timeout.
     *
     * @remarks
     * Body prefill uses OS-specific delimiters (`?`/`&`/`;`). On iOS 7 the body cannot be
     * relied on: it is reported to be prefilled on iPad, but on iPhone mostly only for a
     * number that already has a conversation. Recipients are sanitized to digits, `+`, `-`,
     * and `.`.
     */
    message(options?: MessageOptions): Promise<void>;

    /**
     * Opens the mail composer with a `mailto:` URL.
     *
     * @param options - `to` / `cc` / `bcc` (each a string or array), plus optional `subject` and `body`.
     * @returns Resolves when the page appears to background; rejects with a
     * {@link LaunchError} `all-failed` when it does not within the OS timeout.
     *
     * @remarks
     * Encodes fields per RFC 6068. The body's line breaks are normalized to CRLF.
     */
    mail(options?: MailOptions): Promise<void>;

    /**
     * Opens a map at a location, search query, or route — building the right URL for
     * the current OS and falling back to Google Maps on the web.
     *
     * @param options - The map intent: a `query`, a `coordinate`, or `directions`, plus optional `zoom` / `label`.
     * @returns The route that opened the map: `'scheme'` or `'fallback'`; rejects with an
     * `all-failed` {@link LaunchError} when every candidate fails.
     *
     * @remarks
     * Takes an intent rather than a URL and generates the per-OS form: `maps://` on
     * iOS/macOS, `geo:` on Android, `bingmaps:` on Windows, with a Google Maps web URL
     * as the shared fallback. Android's `geo:` scheme has no standard directions support,
     * so on Android a route opens the fallback alone (`fallback`, else the Google Maps URL).
     * On Windows the native Maps app was discontinued: where it is missing, the web fallback
     * takes over.
     * `label` names the pin of a `coordinate` on iOS/macOS and is sent as a search term
     * (`q`) on Windows; it is ignored on Android, where not every `geo:` handler is
     * known to read a label.
     * `zoom` reaches the native apps only: a Google Maps search URL takes none.
     *
     * @example
     * ```ts
     * // Search for a place
     * await LaunchKit.map({ query: 'Seoul City Hall' })
     *
     * // Show a coordinate with a labelled pin
     * await LaunchKit.map({ coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15 })
     *
     * // Directions (origin defaults to current location when omitted)
     * await LaunchKit.map({ directions: { destination: 'Seoul Station', origin: [37.5665, 126.9780] } })
     * ```
     */
    map(options?: MapOptions): Promise<AppOpenedBy>;

    /**
     * Opens a file or directory picker and resolves with the chosen files.
     *
     * @param options - `accept` filters, `directory` for folder selection, `multiple`, `id`, and `startIn`.
     * @returns The selected files; an empty array if the user cancels.
     *
     * @remarks
     * Uses the File System Access API (`showOpenFilePicker` / `showDirectoryPicker`)
     * where available, falling back to a hidden `<input type="file">`, also in a
     * cross-origin frame and for an `accept` entry the API refuses. Directory
     * selection is recursive and populates each file's `webkitRelativePath`.
     */
    filepicker(options?: FilepickerOptions): Promise<File[]>;

    /**
     * Opens a system-settings pane where the platform supports it.
     *
     * @param type - The settings pane to open.
     * @returns Resolves when the page appears to background; rejects with an `Error` where
     * {@link LaunchKitUtils.canOpenSetting} is `false` for this `type`, and when no settings
     * URL opens.
     *
     * @remarks
     * On Android the general settings are tried after the pane, so they may open in its place
     * where the phone's maker is not known. On some phones another screen opens in place of
     * `Storage` or `Battery`: see {@link LaunchKitUtils.canOpenSetting}. macOS 13+ uses the
     * newer System Settings schema, except where the browser reports every macOS from 10.15 as
     * 10.15: Safari, Firefox, and Chromium on a plain http page. Below 13, `Storage` opens
     * System Preferences without a pane.
     */
    setting(type: SettingType): Promise<void>;

    /**
     * Escapes an in-app browser (webview) by reopening a URL in an external browser.
     *
     * @param options - The `url` to reopen; defaults to the current page URL.
     * @returns The route used, the URL opened, and whether leaving was observed; rejects
     * with a {@link LaunchError}: `not-in-webview`, `not-a-web-url`, `no-escape-route`,
     * `escape-cooldown` or `escape-failed`.
     *
     * @remarks
     * Picks the route for the current environment: KakaoTalk's `kakaotalk://web/openExternal`
     * scheme and LINE's documented `openExternalBrowser=1` query parameter, both working on
     * Android and iOS; other webviews use a Chrome-pinned `intent://` URL on Android and the
     * undocumented `x-safari-` scheme on iOS (17.3+, `https:` URLs only, and not inside
     * Facebook / Instagram / Threads / WeChat / Weibo). Only http(s) URLs can be reopened.
     * Rejects outside a webview and where no route is available — gate on
     * {@link LaunchKitUtils.canEscapeWebview} first.
     */
    escapeWebview(options?: EscapeWebviewOptions): Promise<EscapeWebviewResult>;
}

interface EventBinding {
    configured: boolean;
    target: EventTarget;
    type: string;
}

/**
 * How a single candidate is fired. The flags are apart because "this is a page
 * navigation" does not mean "call it a success".
 */
interface OpenURLBehaviour {
    // A page navigation needs no nudge iframe, and one would fetch the same URL twice.
    nudge?: boolean;
    // Resolve as soon as the navigation is issued. True where arriving *is* the
    // outcome (a store or fallback page) and for LINE's escape, which cannot be
    // observed; never as a guess about an app.
    unverified?: boolean;
    // Fire through an anchor click instead of `location.href`: see candidateBehaviour.
    anchor?: boolean;
}

interface EscapeWebviewDoor {
    route: EscapeWebviewRoute;
    url: string;
    // Whether leaving can be told apart from staying. A door that navigates this
    // page to an http(s) URL looks identical either way.
    observable: boolean;
}

/* ----------------------------------------------------------------------------
 * Enums
 * ---------------------------------------------------------------------------- */

export enum SettingType {
    General = 'general',
    Network = 'network',
    Display = 'display',
    Appearance = 'appearance',
    Accessibility = 'accessibility',
    Battery = 'battery',
    Datetime = 'datetime',
    Language = 'language',
    Accounts = 'accounts',
    Storage = 'storage',
}

/* ----------------------------------------------------------------------------
 * Constants
 * ---------------------------------------------------------------------------- */

// Which table goes with which version, and which of these URLs are not known to open their pane: see `setting()`.
const SETTING_URL: Record<'android' | 'windows' | 'macos' | 'macos13', Record<SettingType, string>> = {
    android: {
        general: 'intent:#Intent;action=android.settings.SETTINGS;end',
        network: 'intent:#Intent;action=android.settings.WIFI_SETTINGS;end',
        display: 'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end',
        appearance: 'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end',
        accessibility: 'intent:#Intent;action=android.settings.ACCESSIBILITY_SETTINGS;end',
        battery: 'intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end',
        datetime: 'intent:#Intent;action=android.settings.DATE_SETTINGS;end',
        language: 'intent:#Intent;action=android.settings.LOCALE_SETTINGS;end',
        accounts: 'intent:#Intent;action=android.settings.SYNC_SETTINGS;end',
        storage: 'intent:#Intent;action=android.settings.INTERNAL_STORAGE_SETTINGS;end',
    },
    windows: {
        general: 'ms-settings:system',
        network: 'ms-settings:network',
        display: 'ms-settings:display',
        appearance: 'ms-settings:colors',
        accessibility: 'ms-settings:easeofaccess',
        battery: 'ms-settings:batterysaver',
        datetime: 'ms-settings:dateandtime',
        language: 'ms-settings:regionlanguage',
        accounts: 'ms-settings:emailandaccounts',
        storage: 'ms-settings:storagesense',
    },
    macos: {
        general: 'x-apple.systempreferences:',
        network: 'x-apple.systempreferences:com.apple.preference.network',
        display: 'x-apple.systempreferences:com.apple.preference.displays',
        appearance: 'x-apple.systempreferences:com.apple.preference.general',
        accessibility: 'x-apple.systempreferences:com.apple.preference.universalaccess',
        battery: 'x-apple.systempreferences:com.apple.preference.battery',
        datetime: 'x-apple.systempreferences:com.apple.preference.datetime',
        language: 'x-apple.systempreferences:com.apple.Localization',
        accounts: 'x-apple.systempreferences:com.apple.preferences.internetaccounts',
        // Browser:     All browsers on macOS
        // Version:     macOS < 13.0
        // Bug:         No pane for storage is known, so System Preferences is opened without a pane.
        // Rationale:   A list of 2020 and one of macOS 12 have none for storage; the list of macOS 13 has `com.apple.settings.Storage`. Not run.
        // Sources:     https://www.mbsplugins.de/archive/2020-04-05/MacOS_System_Preference_Links/monkeybreadsoftware_blog_xojo
        //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Monterey.md
        //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Ventura.md
        storage: 'x-apple.systempreferences:',
    },
    macos13: {
        general: 'x-apple.systempreferences:com.apple.systempreferences.GeneralSettings',
        network: 'x-apple.systempreferences:com.apple.Network-Settings.extension',
        display: 'x-apple.systempreferences:com.apple.Displays-Settings.extension',
        appearance: 'x-apple.systempreferences:com.apple.Appearance-Settings.extension',
        accessibility: 'x-apple.systempreferences:com.apple.Accessibility-Settings.extension',
        battery: 'x-apple.systempreferences:com.apple.Battery-Settings.extension',
        datetime: 'x-apple.systempreferences:com.apple.Date-Time-Settings.extension',
        language: 'x-apple.systempreferences:com.apple.Localization-Settings.extension',
        accounts: 'x-apple.systempreferences:com.apple.Internet-Accounts-Settings.extension',
        storage: 'x-apple.systempreferences:com.apple.settings.Storage',
    }
}

// The "Battery optimization" screen of Android, for phones that close the battery screen when a browser opens it: see getAndroidSettingURLs.
const ANDROID_BATTERY_OPTIMIZATION_URL: string = 'intent:#Intent;action=android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS;end';
// The "About device" screen of Android, for phones whose storage screen is closed to browsers: see getAndroidSettingURLs.
const ANDROID_DEVICE_INFO_URL: string = 'intent:#Intent;action=android.settings.DEVICE_INFO_SETTINGS;end';

// The Battery pane of an older macOS: see `setting()`.
const MACOS_ENERGY_SAVER_URL: string = 'x-apple.systempreferences:com.apple.preference.energysaver';

// Browser:     All browsers on Android
// Version:     All versions
// Bug:         No event tells that an app is missing, so a page that has not left within this time moves on to the next candidate.
// Rationale:   No measurement behind 1000; browser-deeplink waits as long. On a busy emulator WebView 149 had sent no `blur` after 1 s in at least 3 of 10 runs, and the next address was fired although the app was opening.
// Sources:     https://github.com/hampusohlsson/browser-deeplink/blob/master/browser-deeplink.js#L40
const ANDROID_DEFAULT_TIMEOUT: number = 1000;

// Browser:     Firefox (Android)
// Version:     111 ≤ v
// Bug:         Firefox asks in every tab before it opens an app (from 112 not in a normal tab with "Open links in apps" on "Always"), and the page is not told. After ANDROID_DEFAULT_TIMEOUT the next candidate would run, or `app()` reject, with less time to answer.
// Rationale:   No measurement behind 2000; it is the time that an intent and the scheme after it had together. An answer after it still opens the app. To 110 only private tabs ask, and a page cannot tell them apart in every version.
// Sources:     https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L107
//              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L164-L166
//              Own runs of 2026-12-25 on an emulator (Android 9), not published
const ANDROID_PROMPT_TIMEOUT: number = 2000;

// Browser:     All browsers on iOS
// Version:     All versions
// Bug:         The page hears of the app switch late, so a shorter time would fire the next candidate while the app is opening.
// Rationale:   No measurement behind 2000; callapp-lib waits as long. A write-up from 2013 saw `pagehide` come about a second into the switch, varying with the load.
// Sources:     https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L22
//              https://gist.github.com/trinonsense/da7fd287246381b179dd
const IOS_DEFAULT_TIMEOUT: number = 2000;

// Browser:     All webviews on iOS, in `escapeWebview()` only
// Version:     All versions
// Bug:         The page may hear of the switch to Safari after IOS_DEFAULT_TIMEOUT, so the escape was rejected although Safari had opened.
// Rationale:   In the iOS 26.2 simulator `visibilitychange` came 1.3–1.4 s after the click with Safari running, and 1.9–2.5 s with it closed before. Not measured on an iPhone. No other address waits behind an escape, so the longer time delays its rejection alone.
// Sources:     None found
const IOS_ESCAPE_TIMEOUT: number = 3000;

// Browser:     All browsers on Windows, macOS and every other system; `setting()` on every system
// Version:     All versions
// Bug:         No event tells that an app is missing, so a page that has not left within this time moves on to the next candidate. IE on Windows 8 and 10 can tell it (`msLaunchUri`; Edge ≤ 18 has it too, but is reported never to fail), and so can Firefox < 64 by an exception in a hidden iframe; the kit uses neither.
// Rationale:   No measurement behind 750. Two public detectors for the desktop wait 1000 and 2000 ms.
// Sources:     https://github.com/ismailhabib/custom-protocol-detection/blob/master/protocolcheck.js
//              https://github.com/ismailhabib/custom-protocol-detection/blob/master/README.md
//              https://github.com/vireshshah/custom-protocol-check/blob/master/README.md
const WINDOWS_DEFAULT_TIMEOUT: number = 750;

const MACOS_DEFAULT_TIMEOUT: number = 750;

const DEFAULT_TIMEOUT: number = 750;

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

const isURL: (value: unknown) => value is URL = createTypeGuard<URL>('URL');

const isDOMException: (value: unknown) => value is DOMException = createTypeGuard<DOMException>('DOMException');

const isArray: (value: unknown) => value is Array<unknown> = createTypeGuard<Array<unknown>>('Array');

const isPromise: (value: unknown) => value is Promise<unknown> = createTypeGuard<Promise<unknown>>('Promise');

const isHTMLInputElement: (value: unknown) => value is HTMLInputElement = createTypeGuard<HTMLInputElement>('HTMLInputElement');

const FUNCTION_FALLBACK_LABEL: string = '[function fallback]';

// Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
// Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
// Bug:         The page gets its focus back after a choice as well as after a cancel, so the input is read this much later.
// Rationale:   No measurement behind 1000. Chrome 80 and Safari 15.6 fired `change` 0.2–0.3 s before the focus; Chromium 112 and Firefox 90 on Android settled a cancel this way.
// Sources:     https://stackoverflow.com/a/34663616
const CANCEL_DELAY: number = 1000;

const ESCAPE_MARK_KEY: string = 'web-launch-kit:escaped-at';

const DEFAULT_ESCAPE_COOLDOWN: number = 3000;

/* ----------------------------------------------------------------------------
 * Module state
 * ---------------------------------------------------------------------------- */

let CLEANUP_INPUT_ELEMENT: null | (() => void) = null;

let DEBUG: boolean = false;

let APP_IN_FLIGHT: Promise<AppOpenedBy> | null = null;

// Whether this is an incognito tab. Asked only where `isIncognitoPromptLost()` is `true`, and `false` until the browser answers.
let INCOGNITO: boolean = false;

/* ----------------------------------------------------------------------------
 * Functions
 * ---------------------------------------------------------------------------- */

function createTypeGuard<T>(tag: string): (value: unknown) => value is T {
    return function (value: unknown): value is T {
        return Object.prototype.toString.call(value) === '[object ' + tag + ']';
    }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false;

    const maybe: {then?: unknown} = value;

    return typeof maybe.then === 'function';
}

function isHTMLInputElementLike(value: unknown): value is HTMLInputElement {
    if (isHTMLInputElement(value)) return true;

    // Browser:     Internet Explorer
    // Version:     v ≤ 8
    // Bug:         `Object.prototype.toString` gives "[object Object]" for a DOM element, so the element is told by its `nodeType` and `tagName`.
    // Rationale:   lodash 3 draws the same line at IE 9. Below the kit's own floor: IE 8 cannot parse the getters in the bundle.
    // Sources:     https://raw.githubusercontent.com/lodash/lodash/3.0.0/lodash.src.js
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/functions.json
    const maybe: HTMLInputElement = value as HTMLInputElement;

    return typeof maybe === 'object'
        && maybe !== null
        && maybe.nodeType === 1
        && typeof maybe.tagName === 'string'
        && maybe.tagName.toUpperCase() === 'INPUT';
}

function getDefaultTimeout(): number {
    // See ANDROID_DEFAULT_TIMEOUT, IOS_DEFAULT_TIMEOUT and WINDOWS_DEFAULT_TIMEOUT.
    switch (PlatformKit.os.name) {
        case 'android':
            return isFirefoxAndroid('111.0') ? ANDROID_PROMPT_TIMEOUT : ANDROID_DEFAULT_TIMEOUT;
        case 'ios':
            return IOS_DEFAULT_TIMEOUT;
        case 'windows':
            return WINDOWS_DEFAULT_TIMEOUT;
        case 'macos':
            return MACOS_DEFAULT_TIMEOUT;
        default:
            return DEFAULT_TIMEOUT;
    }
}

function isDocumentHidden(): boolean {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: DocumentLike = top.document as DocumentLike;

    if (topDocument.visibilityState === 'hidden') return true;
    // Browser:     Chrome, Opera, Samsung Internet and Android WebView (`webkit`); Firefox (`moz`)
    // Version:     Chrome 13–32, Opera 15–19 (Android 14–19), Samsung Internet 1.x, WebView before Android 4.4.3; Firefox 10–17
    // Bug:         The names of Page Visibility still have a prefix there.
    // Rationale:   Versions by MDN, not run. It names no browser with `ms`: IE 10 came without a prefix. `hasFocus()` is for browsers without Page Visibility (IE 9, Chrome < 13, Firefox < 10, Safari < 7).
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
    if (topDocument.webkitVisibilityState === 'hidden') return true;
    if (topDocument.mozVisibilityState === 'hidden') return true;
    if (topDocument.msVisibilityState === 'hidden') return true;
    if (typeof topDocument.hidden !== 'undefined') return topDocument.hidden;
    if (typeof topDocument.webkitHidden !== 'undefined') return topDocument.webkitHidden;
    if (typeof topDocument.mozHidden !== 'undefined') return topDocument.mozHidden;
    if (typeof topDocument.msHidden !== 'undefined') return topDocument.msHidden;
    if (typeof topDocument.hasFocus === 'function') return !topDocument.hasFocus();

    return true;
}

function dispatchClickEvent(element: HTMLElement, view: WindowProxy = GLOBAL as unknown as WindowProxy): void {
    let fake: MouseEvent;

    try {
        fake = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: view
        });
    } catch (_: unknown) {
        // Browser:     Internet Explorer; Chrome, Firefox, Safari and Opera before the constructor
        // Version:     IE (all), Chrome < 26, Firefox < 11, Safari < 7, Opera < 15 (Android < 14)
        // Bug:         `new MouseEvent()` throws, as `MouseEvent` is no constructor there.
        // Rationale:   First versions with the constructor by MDN; IE never had it. `createEvent`, used instead, is in IE from 9.
        // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/MouseEvent.json
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/MouseEvent.json
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
        fake = (GLOBAL.document as Document).createEvent('MouseEvents');

        fake.initMouseEvent('click', true, true, view, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
    }

    element.dispatchEvent(fake);
}

function hasFocus(document: Document): boolean {
    // Browser:     Opera on Presto
    // Version:     Opera < 15, Opera for Android < 14
    // Bug:         There is no `document.hasFocus`, so the page is taken to be without focus and is given it again.
    // Rationale:   First versions by MDN 5.0.0, not run; every other browser the kit supports has it there. MDN 8.1.14 names Chrome 34 instead of 1.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
    if (typeof document.hasFocus === 'function') return document.hasFocus();
    return false;
}

function focus(target: WindowProxy | HTMLOrSVGElement): void {
    try {
        target.focus({preventScroll: true});
    } catch (_: unknown) {
        try {
            target.focus();
        } catch (_: unknown) {
        }
    }
}

function restoreFocus(): boolean {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;

    focus(top);

    if (hasFocus(topDocument)) return true;

    const hadBodyTabIndex: boolean = topDocument.body.hasAttribute('tabindex');

    if (!hadBodyTabIndex) topDocument.body.setAttribute('tabindex', '-1');

    focus(topDocument.body);

    if (!hadBodyTabIndex) topDocument.body.removeAttribute('tabindex');

    if (hasFocus(topDocument)) return true;

    let input: HTMLInputElement | undefined = undefined;

    try {
        input = createHiddenElement('input');

        if (typeof input === 'undefined') return false;

        input.type = 'text';
        input.readOnly = true;

        topDocument.body.appendChild(input);

        focus(input);

        try {
            input.select();
        } catch (_: unknown) {
        }

        if (hasFocus(topDocument)) return true;
    } catch (_: unknown) {
    } finally {
        if (typeof input !== 'undefined' && input !== null) {
            try {
                input.blur();
            } catch (_: unknown) {
            }

            try {
                topDocument.body.removeChild(input);
            } catch (_: unknown) {
            }
        }
    }

    return hasFocus(topDocument);
}

function stripURL<T>(value: T): (T extends URL ? string : T) {
    return isURL(value) ? value.toString() as T extends URL ? string : T : value as Exclude<T, URL>;
}

function isOlder(version: string, than: string): boolean {
    // Browser:     Every browser that does not tell the version asked for, such as that of its system: an iPad app's web view, "Desktop site" on Android
    // Version:     Unknown (`''`)
    // Bug:         The user agent does not name that version, so there is nothing to compare.
    // Rationale:   The kit's own choice, not run on a device: an unknown version is taken for a current one. So `x-safari-` is tried on an iPadOS older than 17.3 too, which does not know it.
    // Sources:     web-platform-kit 0.0.8, JSDoc of `os`
    return version !== '' && PlatformKit.compareVersion(version, than) < 0;
}

function resolveFocusEventConfig(): FocusEventConfig {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;

    // Browser:     Cordova apps; no system is read
    // Version:     All versions
    // Bug:         The app going to the background and coming back is announced by `pause` and `resume` on the document.
    // Rationale:   Cordova documents both events for Android and iOS only. It does not say whether `blur` and `focus` would do as well.
    // Sources:     https://cordova.apache.org/docs/en/latest/cordova/events/events.html
    if (typeof GLOBAL.cordova !== 'undefined') {
        return {
            focus: {
                target: topDocument,
                type: 'resume',
            },
            blur: {
                target: topDocument,
                type: 'pause',
            },
            visibilitychange: {}
        };
    } else if (PlatformKit.os.name === 'ios') {
        // Browser:     All browsers on iOS
        // Version:     iOS ≥ 8.0
        // Bug:         `pagehide` is reported not to come on an app switch any more, and `blur` also comes when Safari only shows a dialog.
        // Rationale:   From WebKit 600.1.4 (iOS 8.0) a page in Safari counts as hidden while Safari is in the background. The API itself is older: iOS 7. In a web view on iOS 8.0, and in Chrome in 2014-12 (iOS version not named), the event is reported not to come on the home button; not run.
        // Sources:     https://bugs.webkit.org/show_bug.cgi?id=133099
        //              https://github.com/WebKit/WebKit/blob/safari-600.1.4-branch/Source/WebKit2/UIProcess/ios/PageClientImplIOS.mm#L178-L181
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/browsers/safari_ios.json
        //              https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/pagevisibility.json
        //              https://stackoverflow.com/a/25047854
        //              https://stackoverflow.com/q/28343965
        //              https://stackoverflow.com/q/27397805
        //              https://gist.github.com/diachedelic/0d60233dab3dcae3215da8a4dfdcd434
        if (!isOlder(PlatformKit.os.version, '8.0')) {
            return {
                focus: {},
                blur: {},
                visibilitychange: {
                    target: topDocument,
                    type: 'visibilitychange',
                }
            };
        } else {
            // Browser:     All browsers on iOS
            // Version:     iOS < 8.0
            // Bug:         There is no Page Visibility up to iOS 6.1; `pagehide` comes when Safari is left for an app, and `pageshow` on the return.
            // Rationale:   Reported on iOS 5 and 6. Whether iOS 7, which has the API, fires `visibilitychange` on an app switch has no source, and it was not run.
            // Sources:     https://stackoverflow.com/q/11795864
            //              https://gist.github.com/trinonsense/da7fd287246381b179dd
            //              https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/pagevisibility.json
            return {
                focus: {
                    target: top,
                    type: 'pageshow',
                },
                blur: {
                    target: top,
                    type: 'pagehide',
                },
                visibilitychange: {}
            }
        }
    } else if (typeof (GLOBAL.document as Document).addEventListener === 'function') {
        return {
            focus: {
                target: top,
                type: 'focus',
            },
            blur: {
                target: top,
                type: 'blur',
            },
            visibilitychange: {
                target: topDocument,
                type: 'visibilitychange',
            }
        };
    } else {
        // Browser:     Internet Explorer
        // Version:     v ≤ 8
        // Bug:         There is no `addEventListener`, only `attachEvent`.
        // Rationale:   MDN has `addEventListener` from IE 9. No source says that `document` hears `focus` and `blur` there in place of `window`. Below the kit's own floor: IE 8 cannot parse the getters in the bundle.
        // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/EventTarget.json
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/functions.json
        return {
            focus: {
                target: topDocument,
                type: 'focus',
            },
            blur: {
                target: topDocument,
                type: 'blur',
            },
            visibilitychange: {
                target: topDocument,
                type: 'visibilitychange',
            }
        }
    }
}

function resolveEventBinding(config: EventConfig): EventBinding {
    return {
        configured: typeof config.target !== 'undefined' && typeof config.type !== 'undefined',
        target: config.target as EventTarget,
        type: config.type as string,
    };
}

const SCRIPT_URL_PATTERN: RegExp = /^(?:javascript|vbscript|data):/i;

// A URL that runs script instead of opening something, here or in the browser an `intent:` hands it to.
// URL parsers skip control characters and spaces before the scheme, and tabs and line breaks inside it. Here all of them are dropped first, wherever they stand.
function isScriptURL(url: string): boolean {
    const target: string = url.replace(/[\u0000-\u0020]+/g, '');

    if (!/^intent:/i.test(target)) return SCRIPT_URL_PATTERN.test(target);

    // Android opens the decoded `scheme=` + ':' + what follows `intent:`. Without a `scheme=` it opens what follows `intent:` alone.
    // https://developer.android.com/reference/android/content/Intent#parseUri(java.lang.String,%20int)
    const clauses: string[] = target.substring(target.lastIndexOf('#') + 1).split(';');
    let hasScheme: boolean = false;

    for (let i: number = 0; i < clauses.length; i++) {
        if (clauses[i].indexOf('scheme=') !== 0) continue;
        if (SCRIPT_URL_PATTERN.test(decodeASCII(clauses[i].substring(7)) + ':')) return true;

        hasScheme = true;
    }

    return !hasScheme && SCRIPT_URL_PATTERN.test(target.substring(7));
}

// `decodeURIComponent` throws on a malformed sequence, where Android decodes the rest.
function decodeASCII(value: string): string {
    return value.replace(/%([0-7][\da-f])/gi, function (_: string, code: string): string {
        return String.fromCharCode(parseInt(code, 16));
    });
}

function isNudgeHarmful(): boolean {
    // Browser:     All Blink browsers and WebViews on Android
    // Version:     Chrome ≥ 28, WebView ≥ 30 (Android 4.4)
    // Bug:         The same URL fired again in an iframe opens the app twice from a WebView, and closes the "Leave Incognito mode?" prompt from Chrome 111.
    // Rationale:   The engine is read, not a number: these are the first versions on Blink, which opens the app from the navigation alone. Run on WebView 53, 66, 91 and 149, Chromium 117 and Chrome 133, not at the lower end. WebKit keeps the iframe: the Android browser and Chrome to 18 open an app from one, Chrome 25–27 do not.
    // Sources:     https://web.archive.org/web/20150203031713/https://developer.chrome.com/multidevice/android/intents
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/main/browsers/chrome_android.json
    //              https://developer.android.com/about/versions/kitkat
    //              https://chromium.googlesource.com/chromium/src/+/7bcc68456cea

    // Browser:     Firefox (Android)
    // Version:     All versions
    // Bug:         To 84 the iframe opens the app a second time, and in a private tab of 79 and 80 it can crash Firefox. To 68 the page then mostly gets no `blur`, so the next address opens over the app.
    // Rationale:   From 85 an address from an iframe that nobody tapped opens nothing, so no version needs the iframe. The crash was seen in 79.0.5 and 80.1.3; 81.1.0 has the `showNow` that ends it.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v67.0.17/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L76-L87
    //              https://github.com/mozilla-mobile/android-components/blob/v70.0.20/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L78-L79
    //              https://github.com/mozilla-mobile/android-components/blob/v54.0.6/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L80-L82
    //              https://github.com/mozilla-mobile/android-components/blob/v57.0.5/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L80-L82
    //              Own runs of 2026-12-25 on an emulator (Android 9), not published
    return PlatformKit.os.name === 'android' && (PlatformKit.engine.name === 'blink' || PlatformKit.engine.name === 'gecko');
}

function openURL(tried: number, url: string, timeout: number, behaviour: OpenURLBehaviour = {}): Promise<void> {
    if (isScriptURL(url)) return Promise.reject();

    const nudge: boolean = behaviour.nudge !== false && !isNudgeHarmful();
    const unverified: boolean = behaviour.unverified === true;
    const anchor_: boolean = behaviour.anchor === true;
    const config: FocusEventConfig = resolveFocusEventConfig();
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;
    let anchor: HTMLAnchorElement | undefined = undefined;
    let iframe: HTMLIFrameElement | undefined = undefined;

    function open(): void {
        // Browser:     Cordova apps (Android and iOS)
        // Version:     All versions
        // Bug:         An address opened without `_system` stays in the app; `_system` hands it to the system.
        // Rationale:   Cordova documents `_system` as the system's web browser. That it opens a custom scheme too, and what `window.open` does with it without the plugin, is not on that page; not run.
        // Sources:     https://cordova.apache.org/docs/en/latest/reference/cordova-plugin-inappbrowser/
        if (typeof GLOBAL.cordova !== 'undefined' && GLOBAL.cordova !== null) {
            if (typeof GLOBAL.cordova.InAppBrowser !== 'undefined') {
                // Needs `cordova plugin add cordova-plugin-inappbrowser`.
                GLOBAL.cordova.InAppBrowser.open(url, '_system');
            } else if (typeof GLOBAL.open === 'function') {
                GLOBAL.open(url, '_system');
            }

            return;
        }

        // `location.href` fires the first address, and a later one where the browser reports that the page has been touched. An anchor click fires the rest, and every universal link: see candidateBehaviour.
        // No source or run on record shows a browser that lets only one of the two through without a gesture: Chrome 133 on Android wants one for both.
        if (!anchor_ && (isUserActivationActive() || isUserActivationSticky() || tried === 0)) {
            top.location.href = url;
        } else {
            try {
                anchor = createHiddenElement('a');
                anchor.href = url;
                topDocument.body.appendChild(anchor);

                dispatchClickEvent(anchor, top);
            } catch (_: unknown) {
            } finally {
                if (typeof anchor !== 'undefined') {
                    try {
                        topDocument.body.removeChild(anchor);
                    } catch (_: unknown) {
                    }
                }
            }
        }

        // Browser:     Every browser but Blink and Gecko on Android: see isNudgeHarmful
        // Version:     All versions
        // Bug:         A custom scheme is fired once more in a hidden iframe, in case the browser ignored the navigation above.
        // Rationale:   No browser that needs it is on record: Chrome's old page only has an iframe open an app in the Android browser and in Chrome to 18, and no longer from 25. No measurement behind 500. A web page gets no iframe, as it would be fetched twice.
        // Sources:     https://web.archive.org/web/20150203031713/https://developer.chrome.com/multidevice/android/intents
        if (!nudge) return;

        try {
            iframe = createHiddenElement('iframe');
            iframe.src = url;
            topDocument.body.appendChild(iframe);

            setTimeout(function (): void {
                if (typeof iframe !== 'undefined') {
                    try {
                        topDocument.body.removeChild(iframe);
                    } catch (_: unknown) {
                    }
                }
            }, 500);

            return;
        } catch (_: unknown) {
        }
    }

    if (unverified) {
        return new Promise<void>(function (resolve: () => void, reject: () => void): void {
            try {
                open();
                resolve();
            } catch (_: unknown) {
                reject();
            }
        });
    }

    return new Promise<void>(function (resolve: () => void, reject: () => void): void {
        // Opt-in only. Calling a launch method from the DevTools console leaves the page without focus, which cannot be restored programmatically — pausing here lets the developer hand it back by pressing resume.
        if (DEBUG) debugger;

        const blurBinding: EventBinding = resolveEventBinding(config.blur);
        const focusBinding: EventBinding = resolveEventBinding(config.focus);
        const visibilityBinding: EventBinding = resolveEventBinding(config.visibilitychange);
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        let resolved: boolean = false;

        function cleanup(): void {
            if (typeof timeoutId !== 'undefined') {
                clearTimeout(timeoutId);

                timeoutId = undefined;
            }

            try {
                if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onblur);
                if (focusBinding.configured) EventKit.remove(focusBinding.target, focusBinding.type, onfocus);
                if (visibilityBinding.configured) EventKit.remove(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                if (navigationPagehide) EventKit.remove(top, 'pagehide', onpagehide);
            } catch (_: unknown) {
                // cross-origin window
            }

            if (typeof anchor !== 'undefined') {
                try {
                    topDocument.body.removeChild(anchor);
                } catch (_: unknown) {
                }
            }

            if (typeof iframe !== 'undefined') {
                try {
                    topDocument.body.removeChild(iframe);
                } catch (_: unknown) {
                }
            }
        }

        function done(success: boolean): void {
            if (resolved) return;

            resolved = true;

            cleanup();
            if (success) resolve();
            else reject();
        }

        function onblur(): void {
            if (typeof timeoutId !== 'undefined') {
                clearTimeout(timeoutId);

                timeoutId = undefined;
            }

            if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onblur);
            if (focusBinding.configured) EventKit.add(focusBinding.target, focusBinding.type, onfocus);
        }

        function onfocus(): void {
            done(true);
        }

        function onvisibilitychange(): void {
            if (isDocumentHidden()) onblur();
            else onfocus();
        }

        function onpagehide(): void {
            done(true);
        }

        const navigationPagehide: boolean = config.blur.type !== 'pagehide';

        timeoutId = setTimeout(function (): void {
            done(false);
        }, timeout);

        if (blurBinding.configured) EventKit.add(blurBinding.target, blurBinding.type, onblur);
        if (visibilityBinding.configured) EventKit.add(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
        if (navigationPagehide) EventKit.add(top, 'pagehide', onpagehide);

        if (!hasFocus(topDocument)) restoreFocus();

        try {
            open();
        } catch (_: unknown) {
            done(false);
        }
    });
}

/**
 * When this tab last escaped, and to where. Kept in `sessionStorage` because the
 * escape navigates the page away: an in-memory flag dies with the document that
 * set it, which is exactly the document that comes back in a reload loop.
 *
 * @remarks
 * Reading `sessionStorage` throws under some privacy settings and in some
 * sandboxed frames, so every access is guarded and a refusal simply means the
 * cooldown is unavailable.
 */
function readEscapeMark(): {url: string; at: number} | null {
    try {
        const storage: Storage | undefined = GLOBAL.sessionStorage;

        if (typeof storage === 'undefined') return null;

        const raw: string | null = storage.getItem(ESCAPE_MARK_KEY);

        if (raw === null) return null;

        const split: number = raw.indexOf(' ');

        if (split === -1) return null;

        const at: number = parseInt(raw.substring(0, split), 10);

        return isNaN(at) ? null : {at: at, url: raw.substring(split + 1)};
    } catch (_: unknown) {
        return null;
    }
}

function writeEscapeMark(at: number, url: string): void {
    try {
        const storage: Storage | undefined = GLOBAL.sessionStorage;

        if (typeof storage !== 'undefined') storage.setItem(ESCAPE_MARK_KEY, String(at) + ' ' + url);
    } catch (_: unknown) {
    }
}

/**
 * Whether this looks like the loop rather than a reader asking again.
 *
 * Every clause is a fact about what this tab did, and every uncertainty passes:
 * a different URL passes, a missing clock passes, an engine that does not report
 * activation passes. Only a same-URL escape moments after the last one, with the
 * engine positively saying that no gesture is live, is refused — which is the
 * shape of a page that escaped, landed back on itself, and is escaping again on
 * its own. A reader who presses something carries a transient activation and is
 * never in this branch.
 *
 * `reloads` marks a route that navigates this page itself (LINE). There an engine
 * that does not report activation is refused too: a loop is likelier than a reader.
 */
function isEscapeLooping(url: string, cooldown: number, reloads: boolean): boolean {
    if (cooldown <= 0) return false;
    if (typeof NAVIGATOR === 'undefined') return false;
    // Browser:     All browsers without `navigator.userActivation`
    // Version:     Chrome < 72, Firefox < 120, Safari < 16.4, IE (all), Edge ≤ 18
    // Bug:         The browser does not tell whether a gesture is live, so a loop and a reader who asks again look the same.
    // Rationale:   The kit's own choice: the escape passes, but on a route that navigates this page itself (LINE) a second one to the same URL within the cooldown is refused. First versions by MDN, whose list has no IE. Not run in LINE.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Navigator.json
    if (typeof NAVIGATOR.userActivation === 'undefined') {
        if (!reloads) return false;
    } else if (NAVIGATOR.userActivation.isActive) return false;

    const mark: {url: string; at: number} | null = readEscapeMark();

    if (mark === null || mark.url !== url) return false;

    const since: number = new Date().getTime() - mark.at;

    return since >= 0 && since < cooldown;
}

function createLaunchError(code: LaunchErrorCode, message: string, attempted: LaunchAttempt[]): LaunchError {
    const error: LaunchError = new Error(message) as LaunchError;
    const holder: Record<string, unknown> = error as unknown as Record<string, unknown>;

    holder['code'] = code;
    holder['attempted'] = attempted;

    return error;
}

function isWebURL(url: string): boolean {
    return /^https?:\/\//i.test(url);
}

function candidateBehaviour(by: AppOpenedBy, url: string): OpenURLBehaviour {
    // Arriving at a store or fallback page is the outcome itself: no app switch
    // to wait for, and no second fetch of a page already being navigated to.
    if ((by === 'fallback' || by === 'store') && isWebURL(url)) return {nudge: false, unverified: true};

    // Browser:     All browsers on iOS
    // Version:     iOS ≥ 9.0
    // Bug:         A universal link opens the app only as a navigation of the main frame, to another host than the page's, and on a user gesture: a live one, or the one that opened the page. In an iframe it only fetches the web page again.
    // Rationale:   WebKit checks the frame, the host and the gesture, not whether a link or a script started the navigation: the anchor is a choice, not a proven need.
    // Sources:     https://github.com/WebKit/WebKit/blob/safari-601.1.46-branch/Source/WebCore/loader/FrameLoader.cpp#L1190-L1197
    //              https://github.com/WebKit/WebKit/blob/safari-601.1.46-branch/Source/WebKit2/UIProcess/WebPageProxy.cpp#L3337
    //              https://github.com/WebKit/WebKit/blob/safari-601.1.46-branch/Source/WebKit2/UIProcess/API/APINavigationAction.h#L68
    //              https://developer.apple.com/documentation/xcode/allowing-apps-and-websites-to-link-to-your-content
    if (by === 'universal') return {nudge: false, anchor: true};

    return {};
}

function notifyAttempt(onAttempt: ((attempt: LaunchAttempt) => void) | undefined, attempt: LaunchAttempt): void {
    if (typeof onAttempt !== 'function') return;

    try {
        onAttempt(attempt);
    } catch (_: unknown) {
    }
}

function describeAttempts(attempted: LaunchAttempt[]): string {
    const routes: string[] = [];

    for (let i: number = 0; i < attempted.length; i++) routes.push(attempted[i].by);

    return ' ' + attempted.length + ' candidate(s) attempted (' + joining(routes, undefined, ' \u2b62 ') + '). Read error.attempted for the URLs.';
}

// Whether the next address would cover or close Chrome's "Leave Incognito mode?" prompt before the user answers it.
function isIncognitoPromptLost(): boolean {
    const version: string = PlatformKit.browser.version;

    // Browser:     Every browser but Chrome (Android), and WebViews
    // Version:     All versions
    // Bug:         The versions below come from Chrome's source and do not hold for them.
    // Rationale:   Samsung Internet 17.0.4.3 loses its Secret mode prompt the same way and stays unfixed. A WebView does not follow `S.browser_fallback_url` by itself (its app may; one test app was run), so it needs the next address. web-platform-kit names Whale, Brave, Vivaldi and Yandex `chrome` too: they are treated as Chrome, and none was run.
    // Sources:     Own runs of 2026-12-23 on emulators, not published
    if (PlatformKit.os.name !== 'android' || PlatformKit.browser.name !== 'chrome' || isInWebview()) return false;

    // Browser:     Chrome (Android)
    // Version:     44 ≤ v < 117
    // Bug:         The incognito prompt sends the page no `blur`, so the next address is fired after the timeout. Up to 110 it puts a second prompt over the first, or a web page behind it; from 111 it closes the prompt.
    // Rationale:   From 44.0.2395.0 declining the prompt opens the `S.browser_fallback_url` of the intent, so nothing else is fired. From 117.0.5890.0 the prompt takes the focus of the page, and the kit waits by itself. Run on both sides of 44, 111 and 117 with a trial build, not yet with this code. The cost, with the app missing and a Google Play page as the fallback: nothing opens without the Play app (57–84, 92–116) or after "Stay" (57–84).
    // Sources:     https://chromium.googlesource.com/chromium/src/+/31be329e261b
    //              https://chromium.googlesource.com/chromium/src/+/7bcc68456cea
    //              https://chromium.googlesource.com/chromium/src/+/b5256e2bc923
    if (isOlder(version, '44') || !isOlder(version, '117')) return false;

    // Browser:     Chrome (Android), a page in an iframe whose top page is of another origin
    // Version:     v < 111
    // Bug:         An intent from such an iframe does not open a web page given as its `S.browser_fallback_url` when the app is missing, so the next address is needed. A Google Play page does open the Play app from 57.
    // Rationale:   The refusal is in the source to 111.0.5537.0 and gone in 111.0.5538.0. On 111 declining the prompt still opens nothing for an iframe (to 112.0.5564.0), but the next address would close the prompt before the user can open the app. Not run in an iframe.
    // Sources:     https://chromium.googlesource.com/chromium/src/+/9655c8b26d71
    //              https://github.com/chromium/chromium/blob/111.0.5563.116/components/external_intents/android/java/src/org/chromium/components/external_intents/InterceptNavigationDelegateImpl.java#L345-L347
    return !(isCrossOriginFrame() && isOlder(version, '111'));
}

function readIncognito(): void {
    // Browser:     Chrome (Android)
    // Version:     44 ≤ v < 79 (115343360), 79 ≤ v < 117 (2000000000)
    // Bug:         No API is made to tell an incognito tab. The sign all these versions share is that it is offered less storage than a normal one.
    // Rationale:   Incognito gets 100 MiB at most (44–58), a third of 300 MiB ±10%, so 110 MiB at most (59–86, more in a server trial from 80), or 5–6.67% of the memory (87+). A normal tab gets a fifteenth of the free space and of what sites already store (44–57) or of the disk (58–78, to 66 less 1000 MiB for the system), and 60% of the disk from 79. Two mistakes remain: a normal tab reads as incognito on a nearly full disk (to 81) or a small data partition (under 2.8 GB on 58–66, 1.73 GB on 67–78, 3.33 GB from 79), and an incognito tab of 77 or 78 is missed once its sites have stored over two thirds of the 300 MiB they share, the other sites at most 190 MiB of it.
    // Sources:     https://github.com/chromium/chromium/blob/44.0.2403.157/storage/browser/quota/quota_manager.cc#L55
    //              https://github.com/chromium/chromium/blob/86.0.4240.281/storage/browser/quota/quota_settings.cc#L36-L61
    //              https://github.com/chromium/chromium/blob/77.0.3865.48/storage/browser/quota/quota_manager.cc#L274-L285
    //              https://chromium.googlesource.com/chromium/src/+/10e5fc3598c9
    //              https://chromium.googlesource.com/chromium/src/+/1e9a49aa0ebe
    //              https://chromium.googlesource.com/chromium/src/+/6eaf31fd5b05
    const limit: number = isOlder(PlatformKit.browser.version, '79') ? 115343360 : 2000000000;

    try {
        if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.webkitTemporaryStorage === 'undefined') return;

        NAVIGATOR.webkitTemporaryStorage.queryUsageAndQuota(function (_: number, quota: number): void {
            INCOGNITO = quota < limit;
        }, function (): void {
        });
    } catch (_: unknown) {
    }
}

function runCandidates(candidates: [AppOpenedBy, URLStringOrFallback][], timeout: number, onAttempt: ((attempt: LaunchAttempt) => void) | undefined, failure: string, detected?: 'api' | 'timeout'): Promise<AppOpenedBy> {
    return new Promise<AppOpenedBy>(function (resolve: (value: AppOpenedBy) => void, reject: (error: LaunchError) => void): void {
        const attempted: LaunchAttempt[] = [];
        const total: number = candidates.length;

        function step(index: number): void {
            if (index >= total) return reject(createLaunchError('all-failed', failure + describeAttempts(attempted), attempted));

            const by: AppOpenedBy = candidates[index][0];
            const url: URLStringOrFallback = candidates[index][1];
            const attempt: LaunchAttempt = typeof detected === 'undefined' ? {
                by: by,
                url: typeof url === 'string' ? url : FUNCTION_FALLBACK_LABEL,
                index: index,
                total: total,
            } : {
                by: by,
                url: typeof url === 'string' ? url : FUNCTION_FALLBACK_LABEL,
                index: index,
                total: total,
                detected: detected,
            };

            attempted.push(attempt);
            notifyAttempt(onAttempt, attempt);

            if (typeof url !== 'string') {
                try {
                    const returned: unknown = url();

                    if (!isThenable(returned)) return resolve(by);

                    return void returned.then(function (): void {
                        resolve(by);
                    }, function (): void {
                        step(index + 1);
                    });
                } catch (_: unknown) {
                    return step(index + 1);
                }
            }

            // Declining the incognito prompt opens the fallback in this URL, so in such a tab this candidate is the last.
            const prompted: boolean = by === 'intent' && /;S\.browser_fallback_url=https?(?::|%3a)/i.test(url) && !isScriptURL(url) && isIncognitoPromptLost();

            if (prompted) readIncognito();

            openURL(index, url, timeout, candidateBehaviour(by, url))
                .then(function (): void {
                    resolve(by);
                })
                .catch(function (): void {
                    step(prompted && INCOGNITO ? total : index + 1);
                });
        }

        step(0);
    });
}

// A `tel:` / `sms:` / `mailto:` URL as a one-candidate run, so a failure is a `LaunchError` (`all-failed`) as in `app()`.
function openIntent(url: string, failure: string): Promise<void> {
    return runCandidates([['scheme', url]], getDefaultTimeout(), undefined, failure).then(function (): void {
    });
}

// Browser:     Chrome (Android)
// Version:     v ≥ 80
// Bug:         The launch waits for `getInstalledRelatedApps()`, so a late answer would hold it back.
// Rationale:   200 is the kit's choice; a later answer is ignored. Chrome 133 on an emulator answered in 15–141 ms after a tap, and in 57–1208 ms while the page was still loading.
// Sources:     https://developer.chrome.com/docs/capabilities/get-installed-related-apps
const DETECT_INSTALLED_DEADLINE: number = 200;

/**
 * The synchronous pre-gate: everything that makes the async ask pointless is
 * known without leaving the call stack, so a page with no manifest (or a
 * browser with no API) never spends a tick on it. `packageName` is the resolved
 * one, so a package named only in an explicit `intent` is asked about too.
 */
function detectablePackage(options: AppOpenOptions, packageName: string | undefined): string | null {
    if (options.detectInstalled === 'off') return null;

    // Browser:     All browsers on every system but Android
    // Version:     All versions
    // Bug:         `getInstalledRelatedApps()` never lists an Android app there, though Chrome on the desktop has it from 80.
    // Rationale:   The platform `play` is known on Android alone. The desktop lists nothing to 84, `windows` apps on Windows from 85 and installed web apps from 140 (by Chrome's page; in the source from 139). No browser on iOS has the function.
    // Sources:     https://developer.chrome.com/docs/capabilities/get-installed-related-apps
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Navigator.json
    //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/installedapp/android/java/src/org/chromium/components/installedapp/InstalledAppProviderImpl.java#L52
    if (PlatformKit.os.name !== 'android') return null;
    if (typeof packageName === 'undefined') return null;
    if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.getInstalledRelatedApps !== 'function') return null;

    const doc: DocumentLike | undefined = GLOBAL.document;

    if (typeof doc === 'undefined' || typeof doc.querySelector !== 'function' || doc.querySelector('link[rel="manifest"]') === null) return null;

    return packageName;
}

type InstalledVerdict = 'installed' | 'absent' | 'unknown';

function detectInstalledApp(packageName: string): Promise<InstalledVerdict> {
    return new Promise<InstalledVerdict>(function (resolve: (verdict: InstalledVerdict) => void): void {
        let settled: boolean = false;

        function settle(verdict: InstalledVerdict): void {
            if (!settled) {
                settled = true;
                resolve(verdict);
            }
        }

        const timer: ReturnType<typeof setTimeout> = setTimeout(function (): void {
            settle('unknown');
        }, DETECT_INSTALLED_DEADLINE);

        try {
            if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.getInstalledRelatedApps !== 'function') {
                clearTimeout(timer);
                return settle('unknown');
            }

            NAVIGATOR.getInstalledRelatedApps().then(function (apps: RelatedApplicationLike[]): void {
                clearTimeout(timer);

                if (!apps || typeof apps.length !== 'number') return settle('unknown');

                for (let i: number = 0; i < apps.length; i++) {
                    if (apps[i] && apps[i].platform === 'play' && apps[i].id === packageName) return settle('installed');
                }

                // Browser:     Chrome (Android)
                // Version:     v ≥ 80
                // Bug:         The list is empty in an incognito tab, whether the app is installed or not.
                // Rationale:   The specification asks for it; run on Chrome 133. It is also empty where app and page do not name each other, so an empty list counts only for a caller who vouched for that (`strict`).
                // Sources:     https://wicg.github.io/get-installed-related-apps/spec/#privacy-considerations
                //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/installedapp/android/java/src/org/chromium/components/installedapp/InstalledAppProviderImpl.java#L207-L211
                settle('absent');
            }, function (): void {
                clearTimeout(timer);
                settle('unknown');
            });
        } catch (_: unknown) {
            clearTimeout(timer);
            settle('unknown');
        }
    });
}

interface ResolvedOptions {
    candidates: [AppOpenedBy, URLStringOrFallback][];
    timeout: number;
    // Android's package name, given or parsed out of `intent`, for detectInstalled.
    packageName?: string;
}

function resolveOptions(option: AppOpenOptions): ResolvedOptions {
    const resolved: [AppOpenedBy, URLStringOrFallback][] = [];
    const os: OS = PlatformKit.os.name;

    // Browser:     All browsers on Linux (ChromeOS, Tizen, webOS, KaiOS) and on an unknown system
    // Version:     All versions
    // Bug:         `AppOpenOptions` has no block for them, so there is nothing to build a candidate from.
    // Rationale:   web-platform-kit names them `linux` from 0.0.6 and `unknown` before; without this line `app()` threw a TypeError on `linux`.
    // Sources:     Commit 5c0423e of this repository
    if (os === 'unknown' || os === 'linux') throw createLaunchError('unsupported-os', 'Cannot resolve app open options: unsupported or undetected OS. (userAgent: "' + PlatformKit.userAgent + '")', []);

    // common
    let scheme: string | undefined;
    let fallback: URLStringOrFallback | undefined;
    let allowAppStore: boolean | undefined;
    let allowWebStore: boolean | undefined;
    let allowScheme: boolean;
    let assumeAllowedInApp: boolean;
    let timeout: number | undefined;
    let language: string | undefined;
    let country: string | undefined;

    // android
    let intent: string | undefined;
    let packageName: string | undefined;
    let allowIntent: boolean = true;
    let skipScheme: boolean = false;
    let skipAppStore: boolean = false;

    // ios & macos
    let bundleId: string | undefined;
    let trackId: string | undefined;

    // ios
    let universal: string | undefined;

    // windows
    let packageFamilyName: string | undefined;
    let productId: string | undefined;

    // every store URL
    let storeParams: Record<string, string> | undefined;

    switch (os) {
        case 'android':
            if (typeof option.android === 'undefined') return {candidates: [], timeout: 0};

            allowIntent = option.android.allowIntent !== false;
            intent = stripURL(option.android.intent);
            scheme = stripURL(option.android.scheme);
            fallback = stripURL(option.android.fallback);
            packageName = option.android.packageName;
            assumeAllowedInApp = option.android.assumeAllowedInApp === true;
            allowAppStore = option.android.allowAppStore;
            allowWebStore = option.android.allowWebStore;
            allowScheme = canOpenScheme(assumeAllowedInApp);
            timeout = option.android.timeout;
            language = option.android.language;
            country = option.android.country;
            storeParams = option.android.storeParams;

            // intent ⭢ scheme / packageName / fallback
            if (typeof intent !== 'undefined' && (typeof scheme === 'undefined' || typeof packageName === 'undefined' || typeof fallback === 'undefined')) {
                const parsed: IntentInfo = parseIntentURL(intent);

                if (typeof parsed.scheme !== 'undefined' && typeof scheme === 'undefined') scheme = parsed.scheme;
                if (typeof parsed.packageName !== 'undefined' && typeof packageName === 'undefined') packageName = parsed.packageName;
                if (typeof parsed.fallback !== 'undefined' && typeof fallback === 'undefined') fallback = parsed.fallback;
            }

            // scheme / packageName / fallback ⭢ intent

            // Browser:     All browsers on Android (the bug was read in Chrome and Firefox)
            // Version:     All versions (Chrome read at 44, 57 and 133; Firefox from 41.0)
            // Bug:         An intent whose `package=` app is missing, and which has no http(s) fallback, opens Google Play by itself, before a function fallback can run and with every store switched off.
            // Rationale:   So the package is named only where Play, or an http(s) fallback, is the wish. Firefox from 79 may try Play before that fallback: see isIntentFallbackUnsafe.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L1091-L1118
            //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L162-L169
            //              https://bugzilla.mozilla.org/show_bug.cgi?id=1999033
            //              https://bugzilla.mozilla.org/show_bug.cgi?id=1168980
            //              https://bugzilla.mozilla.org/show_bug.cgi?id=1919888

            // Browser:     All browsers on Android (the bug was read in Chrome)
            // Version:     All versions (read at 44, 57 and 133)
            // Bug:         An `S.browser_fallback_url` that is not http(s) is dropped, so Play is named by its https page.
            // Rationale:   From 57 Chrome opens the Play app from that page (in incognito not on 85–91): with `id` and `referrer` alone to 130, with the whole query from 131.0.6744.0. Before 57 it opens as a web page.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L564-L568
            //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L630-L642
            //              https://chromium.googlesource.com/chromium/src/+/c350fcc871f9

            // Browser:     Firefox (Android)
            // Version:     44 ≤ v
            // Bug:         With Play's https page as the fallback, 79–132 open that page although the app is installed. Where the app is missing, 44–50, 57–68 and 82–134 open it as a web page, not in the Play app.
            // Rationale:   Firefox opens the Play app by itself for a missing `package=` without a fallback, so none is given (133 does not, but opens it from the `market://` that follows). It does so without `storeParams`: up to 68 the page carries them as before, and from 79 the package is left out and the store candidates carry them. A web address keeps its package, as any browser would take it without. 41–43 keep the page: without it they crash on a phone that has no Play app (source, not run).
            // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_68_11_0_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java#L516-L545
            //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_133_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L123-L127
            //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_41_0b10_RELEASE/mobile/android/base/IntentHelper.java#L204
            //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_47_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L74
            //              https://bugzilla.mozilla.org/show_bug.cgi?id=1812827
            //              Own runs of 2026-12-25 on an emulator (Android 9), not published
            if (allowIntent && typeof scheme !== 'undefined' && typeof intent === 'undefined') {
                if (typeof fallback === 'string' && isWebURL(fallback)) {
                    // The URL Standard turns the scheme of a bare address into lower case, so one with a capital opens its app from an intent alone.
                    if (!isIntentFallbackUnsafe() || isWebURL(scheme)) intent = createIntentURL(scheme, packageName, fallback);
                    else if (/^[^:]*[A-Z]/.test(scheme)) intent = createIntentURL(scheme);
                } else if (typeof packageName !== 'undefined' && typeof fallback === 'undefined' && (allowAppStore || allowWebStore)) {
                    const hasStoreParams: boolean = appendStoreParams('', storeParams) !== '';

                    if (isFirefoxAndroid(hasStoreParams ? '79.0' : '44.0')) intent = createIntentURL(scheme, hasStoreParams && !isWebURL(scheme) ? undefined : packageName);
                    else intent = createIntentURL(scheme, packageName, createWebStoreURL(packageName, os, language, country, storeParams));
                } else {
                    intent = createIntentURL(scheme);
                }
            } else if (typeof intent !== 'undefined' && isIntentFallbackUnsafe()) {
                intent = cutIntentFallback(intent);
            }

            if (typeof timeout === 'undefined') timeout = getDefaultTimeout();

            if (allowIntent && typeof intent !== 'undefined' && canOpenIntent() && !isIntentCrash(intent)) {
                const extras: string = intent.substring(intent.indexOf('#Intent;'));
                const hasFallback: boolean = /;S\.browser_fallback_url=http/i.test(extras);
                const appScheme: string | undefined = typeof scheme !== 'undefined' && allowScheme && !isWebURL(scheme) ? scheme : undefined;

                skipScheme = typeof appScheme !== 'undefined' && isFirefoxAndroid() && isIntentOfScheme(intent, appScheme);

                const hasOtherScheme: boolean = typeof appScheme !== 'undefined' && !skipScheme;

                // Browser:     Firefox (Android)
                // Version:     59 ≤ v < 69 and 79 ≤ v
                // Bug:         A scheme with another address than the intent comes a second after the tap. In 59–68 the error page then replaces the page if no app opens it. From 79 an intent that keeps its web page opens that page although the app is installed, with "Open links in apps" off ("Never" from 112), the default up to 134.
                // Rationale:   So such an intent is left out, and the scheme and what follows it run at once. 41–47 and 51–58 show the error page too; 41–58 keep the order they had, the intent first.
                // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_68_11_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L107-L114
                //              https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L116-L120
                //              Own runs of 2026-12-25 on an emulator (Android 9), not published
                if (!hasOtherScheme || !(isFirefoxAndroid('79.0') ? hasFallback : isFirefoxAndroid('59.0'))) {
                    resolved.push(['intent', intent]);

                    // Browser:     Firefox (Android)
                    // Version:     41 ≤ v
                    // Bug:         Firefox asks before it opens an app, in a private tab from 44 and in every tab from 111 (from 112 not in a normal tab with "Open links in apps" on "Always"), and the page gets no `blur` from that. The app address fired next is asked for over the first question (44–68), takes the place of the app behind the "Open" button (79–110) or is dropped (111+). One that no app opens replaces the page with an error page: always in 41–47, and in 51–68 when fired a second after the tap.
                    // Rationale:   So the scheme is left out where the intent has the same address, and up to 110 `market://` where the intent names a package and no fallback, and no other app scheme follows: Firefox opens the Play app for that by itself, if the app is missing. Any other `market://` stays, as nothing else opens the Play app or the scheme between them has taken its place; in a private tab of 44–110 it comes before the app. A web page is no such address: it loads behind the question, which stays.
                    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L60-L71
                    //              https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L107
                    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L164-L189
                    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_47_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L74
                    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_68_11_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L107-L114
                    //              https://bugzilla.mozilla.org/show_bug.cgi?id=1173147
                    //              Own runs of 2026-12-25 on an emulator (Android 9), not published
                    skipAppStore = isFirefoxAndroid() && !isFirefoxAndroid('111.0') && !hasOtherScheme && /;package=/.test(extras) && !hasFallback;
                }
            }

            if (typeof scheme !== 'undefined' && allowScheme && !skipScheme) resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof packageName !== 'undefined') {
                if (allowAppStore && allowScheme && !skipAppStore) resolved.push(['store', createAppStoreURL(packageName, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(packageName, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout, packageName: packageName};
        case 'ios':
            if (typeof option.ios === 'undefined') return {candidates: [], timeout: 0};

            universal = stripURL(option.ios.universal);
            scheme = stripURL(option.ios.scheme);
            fallback = stripURL(option.ios.fallback);
            bundleId = option.ios.bundleId;
            trackId = option.ios.trackId;
            assumeAllowedInApp = option.ios.assumeAllowedInApp === true;
            allowAppStore = option.ios.allowAppStore;
            allowWebStore = option.ios.allowWebStore;
            allowScheme = canOpenScheme(assumeAllowedInApp);
            timeout = option.ios.timeout;
            language = option.ios.language;
            country = option.ios.country;
            storeParams = option.ios.storeParams;

            // The lookup blocks the main thread: only when a store candidate can use it.
            if (typeof bundleId !== 'undefined' && typeof trackId === 'undefined' && ((allowAppStore && allowScheme) || allowWebStore)) trackId = getTrackId(bundleId);

            if (typeof timeout === 'undefined') timeout = IOS_DEFAULT_TIMEOUT;

            if (typeof universal !== 'undefined' && canOpenUniversal(assumeAllowedInApp)) resolved.push(['universal', universal]);
            if (typeof scheme !== 'undefined' && allowScheme) resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof trackId !== 'undefined') {
                if (allowAppStore && allowScheme) resolved.push(['store', createAppStoreURL(trackId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(trackId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
        case 'windows':
            if (typeof option.windows === 'undefined') return {candidates: [], timeout: 0};

            scheme = stripURL(option.windows.scheme);
            fallback = stripURL(option.windows.fallback);
            packageFamilyName = option.windows.packageFamilyName;
            productId = option.windows.productId;
            allowAppStore = option.windows.allowAppStore;
            allowWebStore = option.windows.allowWebStore;
            timeout = option.windows.timeout;
            language = option.windows.language;
            country = option.windows.country;
            storeParams = option.windows.storeParams;

            if (typeof packageFamilyName !== 'undefined' && typeof productId === 'undefined' && (allowAppStore || allowWebStore)) productId = getProductId(packageFamilyName, language, country);

            if (typeof timeout === 'undefined') timeout = WINDOWS_DEFAULT_TIMEOUT;

            if (typeof scheme !== 'undefined') resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof productId !== 'undefined') {
                if (allowAppStore) resolved.push(['store', createAppStoreURL(productId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(productId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
        case 'macos':
            if (typeof option.macos === 'undefined') return {candidates: [], timeout: 0};

            scheme = stripURL(option.macos.scheme);
            fallback = stripURL(option.macos.fallback);
            bundleId = option.macos.bundleId;
            trackId = option.macos.trackId;
            allowAppStore = option.macos.allowAppStore;
            allowWebStore = option.macos.allowWebStore;
            timeout = option.macos.timeout;
            language = option.macos.language;
            country = option.macos.country;
            storeParams = option.macos.storeParams;

            if (typeof bundleId !== 'undefined' && typeof trackId === 'undefined' && (allowAppStore || allowWebStore)) trackId = getTrackId(bundleId);

            if (typeof timeout === 'undefined') timeout = MACOS_DEFAULT_TIMEOUT;

            if (typeof scheme !== 'undefined') resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof trackId !== 'undefined') {
                if (allowAppStore) resolved.push(['store', createAppStoreURL(trackId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(trackId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
    }
}

// Firefox for Android, of any version or from the one given on.
function isFirefoxAndroid(since: string = ''): boolean {
    return PlatformKit.os.name === 'android' && PlatformKit.browser.name === 'firefox' && !isOlder(PlatformKit.browser.version, since);
}

// Whether an intent must not carry a web page as its `S.browser_fallback_url`.
function isIntentFallbackUnsafe(): boolean {
    // Browser:     Firefox (Android)
    // Version:     79 ≤ v
    // Bug:         With "Open links in apps" off ("Never" from 112), the default up to 134, the fallback opens although the app is installed. With "Ask", the default from 135, Play comes before the fallback where the app of `package=` is missing, and 140–145 ignore the fallback.
    // Rationale:   So the scheme is fired and the fallback after it: the app opens with every value of the setting. Where Firefox asks, the fallback loads behind the question as well. It costs the timeout where the app is missing, and any app with that scheme can open. To 68 the fallback opens only where the app is missing: at once, but in 51–56 not after a tap, where the next candidate opens it.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L116-L120
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L176-L202
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_140_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L203
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_134_0_RELEASE/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/utils/Settings.kt#L1324-L1327
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_135_0_RELEASE/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/utils/Settings.kt#L1325-L1361
    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_56_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L74-L77
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=1999033
    //              Own runs of 2026-12-25 on an emulator (Android 9), not published
    return isFirefoxAndroid('79.0');
}

// Takes the web page out of an intent, to run it as a candidate of its own. The package goes with it, as Firefox would open Google Play for a missing one, but stays where the page is just that app's on Google Play.
// An intent for a web address is left as it is: without the package any browser would take it.
function cutIntentFallback(intent: string): string {
    const parsed: IntentInfo = parseIntentURL(intent);

    if (typeof parsed.fallback === 'undefined' || /^intent:https?:|;scheme=https?;/i.test(intent)) return intent;

    const index: number = intent.indexOf('#Intent;');
    const play: RegExpExecArray | null = /^https?:\/\/play\.google\.com\/store\/apps\/details\?(?:(?:hl|gl)=[^&]*&)*id=([^&#]+)(?:&(?:hl|gl)=[^&#]*)*$/i.exec(parsed.fallback);

    return intent.substring(0, index) + intent.substring(index).replace(play !== null && play[1] === parsed.packageName ? /;S\.browser_fallback_url=[^;]*/g : /;(?:S\.browser_fallback_url|package)=[^;]*/g, '');
}

// Whether the intent may crash the browser.
function isIntentCrash(intent: string): boolean {
    // Browser:     Firefox (Android)
    // Version:     v < 61
    // Bug:         An intent without data, `package=` and http(s) fallback crashes Firefox where no app takes it.
    // Rationale:   So such an intent of the caller is left out and the next candidates run. 58.0.2 and 59.0 crashed on Android 9; the rest is from the source, where 48–50 do not. 61 has no such line.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_58_0_2_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java#L578
    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_61_0_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java
    //              Own runs of 2026-12-25 on an emulator (Android 9), not published
    return isFirefoxAndroid() && isOlder(PlatformKit.browser.version, '61.0') && /^intent:#Intent;/i.test(intent) && !/;(?:scheme|package)=|;S\.browser_fallback_url=http/i.test(intent);
}

// Whether the intent opens what the scheme opens in the app meant: the same address with no other condition than its package and the category BROWSABLE, without which only Firefox to 68 opens an app from a page, by its scheme. Android tells an upper-case scheme from a lower-case one, and the URL Standard turns that of a bare address into lower case.
function isIntentOfScheme(intent: string, scheme: string): boolean {
    return parseIntentURL(intent).scheme === parseIntentURL(createIntentURL(scheme)).scheme
        && /#Intent;(?:(?:scheme=[a-z][a-z\d+.\-]*|package=[^;]*|action=android\.intent\.action\.VIEW|category=android\.intent\.category\.(?:BROWSABLE|DEFAULT)|S\.[^;]*);)*end;?$/.test(intent);
}

function canOpenIntent(): boolean {
    // Browser:     All browsers on every system but Android
    // Version:     All versions
    // Bug:         `intent:` is the URL form of an Android intent, so it starts nothing on another system.
    // Rationale:   Chrome documents it for Android alone. By its source ChromeOS hands such a URL to an installed Android app too (not run), but web-platform-kit names ChromeOS `linux`, for which the kit has no options.
    // Sources:     https://developer.chrome.com/docs/android/intents
    //              https://github.com/chromium/chromium/blob/140.0.7339.80/chrome/browser/chromeos/arc/arc_external_protocol_dialog.cc#L679-L684
    if (PlatformKit.os.name !== 'android') return false;

    const browser: Browsers = PlatformKit.browser.name;
    const version: string = PlatformKit.browser.version;

    // Browser:     Samsung Internet
    // Version:     17.0.1.69 ≤ v < 17.0.7.34
    // Bug:         An `intent://` link with `target=_blank` leaves a new empty tab behind; reported on 17.0.1.69, not on 16 and below.
    // Rationale:   The thread reports 17.0.4.3 fixed it; the upper bound is native-fn's, which links this thread alone and names Samsung's release notes without a link. Off: `location.href`, which the kit uses, left no tab on 17.0.1.69, 17.0.4.3, 17.0.6.9 and 17.0.7.34, and the line below never matches, as the user agent says `17.0` alone. isEarlySamsungInternet17() tells this range.
    // Sources:     https://web.archive.org/web/20221003115030/https://forum.developer.samsung.com/t/chrome-intent-scheme/20237
    // if (browser === 'samsung' && PlatformKit.compareVersion(version, '17.0.1.69') >= 0 && PlatformKit.compareVersion(version, '17.0.7.34') < 0) return false;

    // Browser:     Firefox (Android)
    // Version:     v < 41.0
    // Bug:         `intent://` links open nothing: Intent URIs are not handled yet.
    // Rationale:   The 41.0 release notes list them as new; in the bug that added them the author says that such links did nothing before. An old Firefox Focus on a WebView is refused with them, without a source: web-platform-kit reads `Focus/6.1.1` as Firefox 6.1.1.
    // Sources:     https://www.firefox.com/en-US/firefox/android/41.0/releasenotes/
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=851693#c37
    //              https://raw.githubusercontent.com/faisalman/ua-parser-js/1.0.35/test/browser-test.json
    if (browser === 'firefox' && isOlder(version, '41.0')) return false;

    // Browser:     Firefox (Android)
    // Version:     80.0 ≤ v < 82.0
    // Bug:         An `intent://` URL with `package=` opens Google Play although the app is installed, where the app's filter names a scheme alone.
    // Rationale:   The scheme opens the app there. The code is in 80.0.1–80.1.3 and fixed in 81.1.0; 81 stays refused because it was not run. 79.0.5 opened the app and 80.1.3 Google Play. In a private tab a `market://` after the scheme takes the place of the app behind the "Open" button.
    // Sources:     https://github.com/mozilla-mobile/fenix/issues/12746
    //              https://github.com/mozilla-mobile/android-components/commit/cf408af371de721fb67231cdae02e3fe5ea5094f
    //              https://github.com/mozilla-mobile/fenix/blob/v81.1.0/buildSrc/src/main/java/AndroidComponents.kt#L6
    //              Own runs of 2026-12-25 on an emulator (Android 9), not published
    if (browser === 'firefox' && PlatformKit.compareVersion(version, '80.0') >= 0 && PlatformKit.compareVersion(version, '82.0') < 0) return false;

    // Browser:     Opera (Android)
    // Version:     v < 14.0
    // Bug:         `intent://` links are not known to work in these versions, which run on Presto.
    // Rationale:   14 is the first Opera on Chromium; no source ties intents to it. Opera announced `intent://` with the 37.1 beta, so 14–37.0 may not open them either. Opera Touch runs on Chromium but is refused too, without a source: web-platform-kit reads `OPT/1.10.33` as Opera 1.10.33.
    // Sources:     https://web.archive.org/web/20201129184242/https://dev.opera.com/blog/opera-14-for-android-is-out/
    //              https://blogs.opera.com/mobile/2016/08/help-us-test-new-opera-browser-android/
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/main/browsers/opera_android.json
    //              https://raw.githubusercontent.com/faisalman/ua-parser-js/1.0.35/test/browser-test.json
    if (browser === 'opera' && isOlder(version, '14.0')) return false;

    // Browser:     WeChat / QQ / Qzone / Baidu / Weibo (Android in-app browsers)
    // Version:     All versions
    // Bug:         App launches from these in-app browsers are blocked, or kept for apps on a whitelist.
    // Rationale:   See isFullyBlockedInAppBrowser and isPartnerAppOnly. The table of inapp-debugger (source in the next block) lists `intent://` as not working in WeChat; no source tests it in the others, so a declared Weibo partner gets its scheme and not its intent.
    // Sources:     https://segmentfault.com/a/1190000017488991
    if (isFullyBlockedInAppBrowser() || isPartnerAppOnly()) return false;

    // Browser:     Facebook / Messenger / Instagram / TikTok / TikTok Lite (Android in-app browsers)
    // Version:     All versions (reported on Facebook 481, Messenger 481, Instagram 355 and Threads 355; Threads is not refused)
    // Bug:         `intent://` links open nothing. Custom schemes are not refused here, though one of the reports has `googlechrome://` failing in Instagram too.
    // Rationale:   The reports are of 2024-10 and 2024-11; one of 2015 has it failing in Facebook where the app is missing. The author of inapp-debugger saw it on these versions and wrote on 2024-11-13 that the latest builds are fixed. The table there only calls TikTok not dependable, and TikTok Lite (`ultralite`) is refused for its likeness to it, without a source.
    // Sources:     https://developers.facebook.com/community/threads/470205278761649
    //              https://github.com/shalanah/inapp-debugger/issues/11#issuecomment-2472050698
    //              https://github.com/shalanah/inapp-debugger/issues/11#issuecomment-2451756000
    //              https://stackoverflow.com/q/28453733
    //              https://github.com/shalanah/inapp-debugger/blob/656028aba4/README.md
    //              https://github.com/faisalman/ua-parser-js/commit/d28d74fea786
    return !(/(?:fban\/fbios|fb_iab\/fb4a)(?!.+fbav)|;fbav\/[\w.]+;/i.test(PlatformKit.userAgent) || /instagram[\/ ][-\w.]+/i.test(PlatformKit.userAgent) || /musical_ly(?:.+app_?version\/|_)[\w.]+/i.test(PlatformKit.userAgent) || /ultralite app_version\/[\w.]+/i.test(PlatformKit.userAgent));
}

function canOpenUniversal(assumeAllowedInApp: boolean = false): boolean {
    // Browser:     All browsers on iOS; every other system is refused with them
    // Version:     iOS < 9.0; on other systems all versions
    // Bug:         Before iOS 9 a universal link is an ordinary web link: it opens the site in Safari, never the app. The options of the other systems have no `universal`.
    // Rationale:   Apple brought universal links with iOS 9. macOS has them from 10.15, but the macOS options have no `universal`.
    // Sources:     https://web.archive.org/web/20151230163719/https://developer.apple.com/library/ios/documentation/General/Conceptual/AppSearch/UniversalLinks.html
    //              https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.associated-domains
    if (PlatformKit.os.name !== 'ios' || isOlder(PlatformKit.os.version, '9.0')) return false;

    // Browser:     Weibo (iOS in-app browser)
    // Version:     All versions
    // Bug:         Universal links do not open the app.
    // Rationale:   Said by the maintainer of callapp-lib on 2020-07-07. That a declared partner may use them is taken from the code of callapp-lib alone; the blocks below hold for a partner too.
    // Sources:     https://github.com/suanmei/callapp-lib/issues/67#issuecomment-654792397
    //              https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L195-L214
    if (isPartnerAppOnly() && !assumeAllowedInApp) return false;

    const userAgent: string = PlatformKit.userAgent;

    // Browser:     WeChat (iOS in-app browser)
    // Version:     v < 7.0.5
    // Bug:         Universal links do not open the app.
    // Rationale:   7.0.5 (2019-07-16) is reported to let them through again. Jiguang's FAQ has the block begin after 6.6.1, so older versions are refused without a source. No document of WeChat on it was found. WeCom also sends `MicroMessenger/7.0.1` and is refused with it.
    // Sources:     https://juejin.cn/post/6844903941159780360
    //              https://github.com/suanmei/callapp-lib/commit/e87adb5406
    //              https://docs.jiguang.cn/jmlink/client/iOS/ios_faq
    //              https://github.com/suanmei/callapp-lib/issues/148
    const wechat: RegExpMatchArray | null = userAgent.match(/micromessenger\/(\d+(?:\.\d+)*)/i);

    if (wechat !== null && PlatformKit.compareVersion(wechat[1], '7.0.5') < 0) return false;

    // Browser:     QQ (iOS in-app browser) / QQ Browser / UC Browser (iOS)
    // Version:     All versions
    // Bug:         Universal links are reported not to open the app.
    // Rationale:   Reports disagree for all three. Blocked: QQ and UC in 2017-12, QQ in 2018-12 and 2020-08, QQ Browser in 2019-05, UC in 2020-08. Working: UC in 2021-07, QQ Browser in 2023-08, all three in the table of call-app (iPhone XR, no date), QQ in Umeng's documents (all but some device models).
    // Sources:     https://harttle.land/2017/12/24/launch-app-from-browser.html
    //              https://github.com/suanmei/callapp-lib/commit/258705a5fa
    //              https://github.com/suanmei/callapp-lib/issues/98
    //              https://github.com/suanmei/callapp-lib/commit/2eb09725e8
    //              https://juejin.cn/post/6858486353806491655
    //              https://github.com/suanmei/callapp-lib/issues/120
    //              https://www.v2ex.com/t/961956
    //              https://github.com/zhuanzhuanfe/call-app/blob/master/README.md
    //              https://devs.umeng.com/docs/191212/detail/212402
    if (/ qq\/[\d.]+/i.test(userAgent) || /m?qqbrowser\/[\d.]+/i.test(userAgent) || /ucbrowser\/[\d.]+/i.test(userAgent)) return false;

    // Browser:     Qzone (iOS in-app browser)
    // Version:     All versions
    // Bug:         Universal links are taken to be blocked.
    // Rationale:   callapp-lib fires the scheme instead since 2020-07-07 and gives no reason; no other report was found.
    // Sources:     https://github.com/suanmei/callapp-lib/commit/6aea256446
    //              https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L209-L211
    return !/qzone\/.*_qz_[\d.]+/i.test(userAgent);
}

function canOpenScheme(assumeAllowedInApp: boolean = false): boolean {
    const os: OS = PlatformKit.os.name;

    // See isFullyBlockedInAppBrowser and isPartnerAppOnly.
    if (os === 'android') return !isFullyBlockedInAppBrowser() && (!isPartnerAppOnly() || assumeAllowedInApp);

    // Browser:     WeChat (iOS in-app browser)
    // Version:     All versions
    // Bug:         Custom schemes open nothing. For apps or sites on WeChat's own whitelist the sources disagree.
    // Rationale:   The maintainer of callapp-lib calls a universal link the only way out on iOS. WeChat documents its own open tag as the way, for the app bound to the domain of the page. WeCom also sends `MicroMessenger/7.0.1` and is refused with it. QQ and QQ Browser are let through, though a 2021-07 report has neither opening an app and one of 2023-08 has QQ Browser stopping schemes. For Weibo see isPartnerAppOnly.
    // Sources:     https://github.com/suanmei/callapp-lib/issues/63#issuecomment-517688339
    //              https://developers.weixin.qq.com/doc/oplatform/Mobile_App/WeChat_H5_Launch_APP.html
    //              https://github.com/suanmei/callapp-lib/issues/148
    //              https://www.v2ex.com/t/961956
    if (os === 'ios') return !/micromessenger\/[\w.]+/i.test(PlatformKit.userAgent) && (!isPartnerAppOnly() || assumeAllowedInApp);

    // Browser:     All browsers on Windows, macOS and every other system
    // Version:     All versions
    // Bug:         None known: no report of an in-app browser that blocks custom schemes there is on record.
    // Rationale:   Not reached today, as the kit asks this on Android and iOS only.
    // Sources:     None found
    return true;
}

function isFullyBlockedInAppBrowser(): boolean {
    // Browser:     WeChat / QQ / Qzone / Baidu (Android in-app browsers)
    // Version:     All versions
    // Bug:         Custom schemes and other ways to open an app are blocked but for apps or sites on a whitelist, so every candidate but a web page only burns its timeout.
    // Rationale:   WeChat by a 2023 report and Baidu by the author of callapp-lib; Qzone by the code of callapp-lib alone. QQ is disputed: blocked by a 2018 article and, from an iframe, by a 2024 pull request, working by a 2021 report and in callapp-lib. Unlike for Weibo, `assumeAllowedInApp` does not lift this for a whitelisted app. iOS has its own rules: see canOpenUniversal and canOpenScheme.
    // Sources:     https://www.redream.cn/2023/11/29/h5%E5%94%A4%E8%B5%B7app/
    //              https://suanmei.github.io/2018/08/23/h5_call_app/
    //              https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L227-L233
    //              https://segmentfault.com/a/1190000017488991
    //              https://github.com/suanmei/callapp-lib/pull/150
    //              https://github.com/suanmei/callapp-lib/issues/120
    if (PlatformKit.os.name !== 'android') return false;

    const userAgent: string = PlatformKit.userAgent;

    return /micromessenger\/[\w.]+/i.test(userAgent) || / qq\/[\d.]+/i.test(userAgent) || /qzone\/.*_qz_[\d.]+/i.test(userAgent) || /baiduboxapp\/[\d.]+/i.test(userAgent);
}

function isPartnerAppOnly(): boolean {
    // Browser:     Weibo (iOS and Android in-app browser)
    // Version:     All versions
    // Bug:         Custom schemes open an app only where Weibo has put the app, or the domain of the page, on its whitelist; the same is taken to hold for universal links on iOS.
    // Rationale:   The whitelist is described by the maintainer of callapp-lib; that it covers universal links is read from the opt-in `isSupportWeibo` of that library alone. No way for a page to read its own standing was found, so the caller declares it with `assumeAllowedInApp`. A 2019-10 report has Weibo on Android opening apps.
    // Sources:     https://github.com/suanmei/callapp-lib/issues/17#issuecomment-453128016
    //              https://suanmei.github.io/2018/08/23/h5_call_app/
    //              https://github.com/suanmei/callapp-lib/commit/400b16ff8e
    //              https://github.com/suanmei/callapp-lib/issues/75
    return /weibo.*weibo__[\d.]+/i.test(PlatformKit.userAgent);
}

function canOpenXSafari(url: string): boolean {
    // See canEscapeWebview: on macOS the scheme opens Safari too, but the kit does not use it there.
    if (PlatformKit.os.name !== 'ios') return false;

    // Browser:     All webviews on iOS
    // Version:     iOS < 17.3
    // Bug:         `x-safari-https://` opens nothing: Safari does not register this undocumented scheme yet.
    // Rationale:   Safari's Info.plist lacks it in 17.2.1 (21C66) and has it in 17.3 (21D50). As a link in Safari it was refused on 15.5, 16.5, 17.0 and 17.1 and opened on 17.3.1, 17.4.1, 17.5.1 and 27.2. From an app's web view it failed in the 17.0 and 17.2 simulators and opened in those of 18.0 and 26.2. A comment on the WebKit bug has it working from "at least v17.0+", which did not hold.
    // Sources:     https://updates.cdn-apple.com/2023FallFCS/fullrestores/052-15716/DAB13739-FDF4-40A6-A729-4EFC82A0DF48/iPhone15,4_17.2.1_21C66_Restore.ipsw
    //              https://updates.cdn-apple.com/2024WinterFCS/fullrestores/042-81307/7362516A-77F8-4F0A-BA70-83F2AE6325BC/iPhone15,4_17.3_21D50_Restore.ipsw
    //              https://mastodon.social/@timonus/112649050598787046
    //              https://bugs.webkit.org/show_bug.cgi?id=240025
    if (isOlder(PlatformKit.os.version, '17.3')) return false;

    // Browser:     All webviews on iOS
    // Version:     All versions (run up to iOS 27.2)
    // Bug:         `x-safari-http://` opens nothing: Safari registers `x-safari-https` alone.
    // Rationale:   Refused as a link in Safari on 17.5.1 and 27.2, and from an app's web view in the 17.0, 17.2, 18.0 and 26.2 simulators. The URL is not turned into an `https:` one, as nothing says that the server answers there.
    // Sources:     https://updates.cdn-apple.com/2024WinterFCS/fullrestores/042-81307/7362516A-77F8-4F0A-BA70-83F2AE6325BC/iPhone15,4_17.3_21D50_Restore.ipsw
    if (/^http:/i.test(url)) return false;

    // Browser:     Facebook / Instagram / Threads (iOS in-app browsers)
    // Version:     All versions (reported from Instagram 417, on Facebook 550 and on Threads from 2026-03)
    // Bug:         A link or a location change to `x-safari-https://` is dropped without an error, so the attempt only burns its timeout.
    // Rationale:   Instagram 410 and Facebook 543 still opened it (Instagram up to 416, one user believes), but no version is read here. Facebook and Threads let it through by `window.open`, which the kit uses in Cordova apps only. Messenger is named `facebook` by web-platform-kit and refused with it, though the table of inapp-debugger lists it as working. That table has X (Twitter), TikTok and Snapchat dropping it too; they are not refused here.
    // Sources:     https://github.com/shalanah/inapp-debugger/issues/16
    //              https://github.com/shalanah/inapp-debugger/blob/656028aba4/README.md
    //              https://github.com/Naverny-Borshchu/map/pull/108
    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    if (inAppBrowser === 'facebook' || inAppBrowser === 'instagram' || inAppBrowser === 'threads') return false;

    return canOpenScheme();
}

function isInWebview(): boolean {
    return PlatformKit.inAppBrowser !== null || PlatformKit.webview;
}

function canEscapeWebview(): boolean {
    if (!isInWebview()) return false;

    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    // See createEscapeWebviewDoor. The system is not read, so a KakaoTalk or LINE user agent on Windows or macOS gives `true` too.
    if (inAppBrowser === 'kakaotalk' || inAppBrowser === 'line') return true;

    // Android and iOS: see canOpenIntent and canOpenXSafari.
    if (PlatformKit.os.name === 'android') return canOpenIntent();
    if (PlatformKit.os.name === 'ios') return canOpenXSafari(getTopmostWindow().location.href);

    // Browser:     All other webviews on Windows, macOS and every other system
    // Version:     All versions
    // Bug:         The kit has no way out of them.
    // Rationale:   Two schemes were found, neither run from a webview. `microsoft-edge:` opens Edge, but Edge and its WebView2 control block it. `x-safari-https://` opens Safari on macOS and is undocumented.
    // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-default-app#microsoft-edge-uri-scheme
    //              https://textslashplain.com/2022/07/18/edge-url-schemes
    //              https://christiantietze.de/posts/2023/05/safari-for-mac-url-scheme/
    return false;
}

function canOpenAndroidSetting(version: string): boolean {
    // Browser:     Firefox (Android)
    // Version:     v < 61 and 79 ≤ v
    // Bug:         An intent without data, as every settings address is, opens nothing from 79. To 60 it crashes Firefox where no screen takes it: see isIntentCrash.
    // Rationale:   68.11.0 opened the general settings on Android 14, and 162.0.2 did not. 58.0.2 and 59.0 opened them as well, but Firefox does not tell the model, so the kit would ask for a pane that the maker has closed, and crash them.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L183
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L177
    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_58_0_2_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java#L578
    //              Own runs of 2026-12-25 on emulators (Android 9 and 14), not published
    if (!canOpenIntent() || isFirefoxAndroid('79.0') || (isFirefoxAndroid() && isOlder(PlatformKit.browser.version, '61.0'))) return false;

    // Browser:     Chromium browsers on Android (Chrome from 110)
    // Version:     Android "10", as in "Android 10; K"
    // Bug:         They write this 10 on every phone, so refusing it would refuse a newer Android as well.
    // Rationale:   Taken for unknown, and an unknown version passes, as in isOlder. Firefox 61–68 writes the real one, also where web-platform-kit reads it behind "Desktop site". web-platform-kit replaces it with the version of the Client Hints a moment after the page has loaded, and a real Android 10 is "10.0.0" from then on. A plain http page has no Client Hints, so it stays 10 there. A user agent with a model in place of the K is taken at its word.
    // Sources:     https://www.chromium.org/updates/ua-reduction/
    //              web-platform-kit 0.0.8, JSDoc of `ready`
    if (version === '10' && PlatformKit.browser.name !== 'firefox' && !/android 10(?!; k\b)/i.test(PlatformKit.userAgent)) return true;

    // Browser:     All browsers on Android
    // Version:     Android < 13, and 13 on every phone but a Pixel
    // Bug:         No settings screen opens from a page: the Settings app does not mark its screens as open to browsers (category BROWSABLE), and Chrome and Firefox add that category to every `intent:` link.
    // Rationale:   None of the releases read from 4.0.3 to android-13.0.0_r31 marks any of the nine screens used here. Run with Chrome, nothing opened on 10 and 11 (Samsung), 11 (Motorola), 12 (Google, Xiaomi) and 13 (Samsung, Xiaomi, Motorola, OnePlus, Oppo, Realme, Vivo). From 14 all eight makers open them, if not every one: see isAndroidSettingClosed and getAndroidSettingURLs.
    // Sources:     https://android.googlesource.com/platform/packages/apps/Settings/+/refs/tags/android-13.0.0_r31/AndroidManifest.xml
    //              https://android.googlesource.com/platform/packages/apps/Settings/+/9cf026692bd1e062e9d67f7b61e33136247014d7
    if (!isOlder(version, '14')) return true;
    if (isOlder(version, '13')) return false;

    // Browser:     All browsers on Pixel phones
    // Version:     Android 13, builds of 2023-03 and later
    // Bug:         The version alone would refuse them, though these builds mark all nine screens. Google made them for Pixel phones alone.
    // Rationale:   No browser tells the build, so the model decides. Every Pixel with 13 has such a build but Pixel 4 and 4 XL, whose last one is android-13.0.0_r31. A Pixel that was not updated since passes and opens nothing: a Pixel 7 and a 7 Pro did so when run, so the opening itself is known from the source alone. A model that is not told (Firefox, "Desktop site") is refused; one not told yet passes.
    // Sources:     https://source.android.com/docs/setup/reference/build-numbers
    //              https://android.googlesource.com/platform/packages/apps/Settings/+/refs/tags/android-13.0.0_r32/AndroidManifest.xml
    //              https://android.googlesource.com/platform/packages/apps/Settings/+/refs/tags/android-13.0.0_r84/AndroidManifest.xml
    const model: string | null = getAndroidModel();

    return model === null || (isPixelModel(model) && !isPixel4Model(model));
}

function isAndroidSettingClosed(type: SettingType, version: string): boolean {
    const model: string = getAndroidModel() || '';

    // Browser:     All browsers on phones of OnePlus, Oppo, Realme and Vivo
    // Version:     Android 14 to 16, on Vivo 14 and 15
    // Bug:         The general settings are closed to browsers, so nothing opens.
    // Rationale:   Their Settings apps do not mark that screen as open to browsers (category BROWSABLE): read in nine builds of the first three and in two of Vivo (14, and 16 of the iQOO 13), and run on eleven phones. No other address leads there: none was found in the rest of those apps, in 86 other apps of these makers and Xiaomi, or in Google's apps.
    // Sources:     https://dumps.tadiphone.dev/dumps/oneplus/op5d35l1
    //              https://dumps.tadiphone.dev/dumps/oppo/op56edl1
    //              https://dumps.tadiphone.dev/dumps/realme/re608el1
    //              https://dumps.tadiphone.dev/dumps/vivo/v2308
    if (type === 'general' && (isOnePlusModel(model) || isOppoModel(model) || isRealmeModel(model)) && !isOlder(version, '14') && isOlder(version, '17')) return true;
    if (type === 'general' && isVivoModel(model) && !isOlder(version, '14') && isOlder(version, '16')) return true;

    // Browser:     All browsers on Vivo phones
    // Version:     Android 16
    // Bug:         The storage screen is closed to browsers, and the language screen closes as soon as a browser has opened it. Both open and stay on 14 and 15, where the general one is closed instead.
    // Rationale:   The general settings open and lead to both; reached that way, the language screen stays. They are another screen, so the caller may choose them and the kit does not. DEVICE_INFO_SETTINGS opens too, but shows no more of the storage than its size. Run on Vivo V30 (14), T4x (15) and T5x (16). Phones with 16 may differ: an iQOO 13 build of 2025-03, read and not run, has the storage open and the general settings closed.
    // Sources:     Own runs of 2026-12-24 on real phones, not published
    if ((type === 'storage' || type === 'language') && isVivoModel(model) && !isOlder(version, '16') && isOlder(version, '17')) return true;

    // Browser:     All browsers on phones of Xiaomi (Redmi and POCO included)
    // Version:     Android 14 to 16
    // Bug:         The accounts screen is closed to browsers.
    // Rationale:   The general settings open and lead to it, but are another screen, so the caller may choose them and the kit does not. Run on Redmi Note 13 Pro 5G (14), Note 14 Pro 5G (15) and Note 15 5G (16); a list read from two firmwares has the same. ADD_ACCOUNT_SETTINGS opens too (run on all three), but only offers to add an account.
    // Sources:     https://github.com/specters312/specters312.github.io/blob/main/data/xiaomi-activity-intents.json
    //              Own runs of 2026-12-24 on real phones, not published
    if (type === 'accounts' && isXiaomiModel(model) && !isOlder(version, '14') && isOlder(version, '17')) return true;

    return false;
}

function getAndroidSettingURLs(type: SettingType, version: string): string[] {
    const general: string = SETTING_URL.android.general;
    const model: string = getAndroidModel() || '';

    if (type === 'general') return [general];

    // Browser:     All browsers on phones of OnePlus, Oppo and Realme
    // Version:     Android 14 to 16
    // Bug:         The storage screen is closed to browsers, and so is the general one.
    // Rationale:   "About device" opens and shows the storage; on a OnePlus 12R it led on to the storage screen. Run on OnePlus 12R (14), 13R (15) and 15R (16), Oppo Reno 8T (14), F29 (15) and K14x (16), and Realme 12+ (14), P3 (15) and P4 Power (16). MEMORY_CARD_SETTINGS, MANAGE_STORAGE, MANAGE_PACKAGE_STORAGE and Oppo's own settings search opened nothing on the five of them where they were tried (the three of OnePlus, and the two on 14). Models of another form, such as LE2113 of an older OnePlus, were not run and take the order at the end.
    // Sources:     Own runs of 2026-12-24 on real phones, not published
    if (type === 'storage' && (isOnePlusModel(model) || isOppoModel(model) || isRealmeModel(model)) && !isOlder(version, '14') && isOlder(version, '17')) return [ANDROID_DEVICE_INFO_URL];

    // Browser:     All browsers on phones of Oppo and Realme
    // Version:     Android 14
    // Bug:         The battery screen slides in and closes at once, so the promise resolves with nothing left open.
    // Rationale:   "Battery optimization" opens and stays: run on Oppo Reno 8T and Realme 12+. The general settings open nothing on both, POWER_USAGE_SUMMARY nothing on the Reno 8T. The battery screen stays open on OnePlus 12R (14), and on Oppo and Realme from 15 (F29, K14x, P3, P4 Power).
    // Sources:     Own runs of 2026-12-24 on real phones, not published
    if (type === 'battery' && (isOppoModel(model) || isRealmeModel(model)) && !isOlder(version, '14') && isOlder(version, '15')) return [ANDROID_BATTERY_OPTIMIZATION_URL];

    // Browser:     Chrome (Android)
    // Version:     All versions (run on 152)
    // Bug:         Only the first address of a tap opens by itself. For the next one Chrome asks "Continue to Settings?", and the kit has rejected before the user answers.
    // Rationale:   That is why the known cases above have one address, and those of isAndroidSettingClosed none. This order is for a phone whose maker is not told or not known: the pane, the general settings, and for the storage "About device", which opened on every phone with Android 14 or later where the two did not.
    // Sources:     Own runs of 2026-12-24 on real phones, not published
    const urls: string[] = [SETTING_URL.android[type], general];

    if (type === 'storage') urls.push(ANDROID_DEVICE_INFO_URL);

    return urls;
}

function canOpenWindowsSetting(version: string): boolean {
    // Browser:     All browsers on Windows
    // Version:     Windows < 10, a version that is not told, and every one given as a name (XP, Vista, ME, RT, NT x.x, Server 20xx)
    // Bug:         Microsoft documents `ms-settings:` for Windows 10 and names no such page for an older Windows on a PC.
    // Rationale:   `95`, `98` and `2000` would rank above 10 by their number, so they are refused by name; `Win95;` and `Win98;` of Netscape 4 still pass, as web-platform-kit reads `95;` and `98;`. No source was found that says in words that Windows 8.1 lacks the scheme.
    // Sources:     https://learn.microsoft.com/en-us/previous-versions/windows/apps/dn741261(v=win.10)
    //              https://www.iana.org/assignments/uri-schemes/prov/ms-settings
    if (version.length === 0) return false;

    if (/^\d/.test(version) === false) return false;
    if (version === '95' || version === '98' || version === '2000') return false;

    return PlatformKit.compareVersion(version, '10') >= 0;
}

function isSettingType(type: SettingType): boolean {
    return Object.prototype.hasOwnProperty.call(SETTING_URL.android, type);
}

function canOpenSetting(type: SettingType): boolean {
    const os: OS = PlatformKit.os.name;
    const version: string = PlatformKit.os.version;

    if (!isSettingType(type)) return false;

    // Browser:     All browsers on Linux (ChromeOS, Tizen, webOS, KaiOS) and on an unknown system
    // Version:     All versions
    // Bug:         `SETTING_URL` has no table for them.
    // Rationale:   web-platform-kit names them `linux` from 0.0.6 and `unknown` before. Whether any of them has a URL for its settings was not looked into.
    // Sources:     Commit 5c0423e of this repository
    //

    // Browser:     All browsers on iOS
    // Version:     All versions
    // Bug:         No public URL opens any of the panes offered here.
    // Rationale:   The documented `UIApplication.openSettingsURLString` opens the calling app's own page, and one from iOS 18.3 the choice of default apps. One answer from 2019 has the undocumented `App-prefs:` working from a page on iOS 13.
    // Sources:     https://developer.apple.com/documentation/uikit/uiapplication/opensettingsurlstring
    //              https://stackoverflow.com/a/58502269
    //

    // Browser:     All browsers on macOS
    // Version:     macOS < 10.10
    // Bug:         The scheme `x-apple.systempreferences:` does not exist yet.
    // Rationale:   Two third-party sources date it to 10.10; no source from Apple was found.
    // Sources:     https://stackoverflow.com/a/24703872
    //              https://www.mbsplugins.de/archive/2020-04-05/MacOS_System_Preference_Links/monkeybreadsoftware_blog_xojo
    //

    // Android and Windows: see canOpenAndroidSetting, isAndroidSettingClosed and canOpenWindowsSetting.
    return !(
        os === 'unknown'
        || os === 'linux'
        || (os === 'android' && (!canOpenAndroidSetting(version) || isAndroidSettingClosed(type, version)))
        || os === 'ios'
        || (os === 'windows' && !canOpenWindowsSetting(version))
        || (os === 'macos' && isOlder(version, '10.10'))
    );
}

function parseIntentURL(intent: string): IntentInfo {
    const parsed: IntentInfo = {};
    const split: string[] = intent.split('#Intent;');

    if (split.length !== 2) return parsed;

    const rest: string = split[0].replace(/^intent:/i, '');
    const parameterString: string = split[1].replace(/;?end\s*$/i, '');
    const parameters: string[] = parameterString.split(';');
    const extras: Record<string, string> = {};

    for (let i: number = 0; i < parameters.length; i++) {
        const part: string = parameters[i];
        const index: number = part.indexOf('=');

        if (index !== -1) extras[part.substring(0, index)] = part.substring(index + 1);
    }

    if (typeof extras['scheme'] !== 'undefined') {
        parsed.scheme = decodeASCII(extras['scheme']) + ':' + (rest.length > 0 ? rest : '//');
    }

    if (typeof extras['package'] !== 'undefined') parsed.packageName = decodeASCII(extras['package']);

    if (typeof extras['S.browser_fallback_url'] !== 'undefined') {
        let fallback: string = extras['S.browser_fallback_url'];

        try {
            fallback = decodeURIComponent(fallback);
        } catch (_: unknown) {
            fallback = decodeASCII(fallback);   // A page whose address is not in UTF-8.
        }

        if (/^https?:\/\//i.test(fallback)) parsed.fallback = fallback;
    }

    return parsed;
}

function createIntentURL(scheme: string, packageName?: string, fallback?: string): string {
    // Android rebuilds the URL as `scheme` + ':' + what follows `intent:`, so only the scheme is cut off.
    const index: number = scheme.indexOf(':');
    const prefix: string = index === -1 ? scheme : scheme.substring(0, index);

    let intent: string = 'intent:' + (index === -1 ? '//' : scheme.substring(index + 1));

    intent += '#Intent;scheme=' + prefix + ';' + 'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;';

    if (typeof packageName !== 'undefined') intent += 'package=' + packageName + ';';
    if (typeof fallback === 'string') intent += 'S.browser_fallback_url=' + escapeURIComponentString(fallback) + ';';

    return intent + 'end';
}

function createAppStoreURL(id: string, os: Exclude<OS, 'unknown' | 'linux'>, storeParams?: Record<string, string>): string {
    switch (os) {
        case 'android':
            // Browser:     All browsers on Android
            // Version:     All versions
            // Bug:         `market:` opens the Play Store app, where an https Play link may open in the browser.
            // Rationale:   From an archived page of Android, which gives `market:` for links in an app and the web address for a web site; the current one lists only the https form and `market://launch`. Chrome does nothing with `market:` on a device without the Play Store.
            // Sources:     https://web.archive.org/web/20140218151021/http://developer.android.com/distribute/googleplay/promote/linking.html
            return appendStoreParams('market://details?id=' + id, storeParams);
        case 'ios':
            // Browser:     All browsers on iOS
            // Version:     All versions
            // Bug:         `itms-apps:` opens the App Store app without a stop at a web page.
            // Rationale:   No page of Apple on `itms-apps:` was found, and it was not run; Chromium's code for iOS counts it as an App Store scheme. `mt` is the media type, 8 an iOS app, by an answer on Stack Overflow; Apple shows `?mt=8` without explaining it.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/ios/chrome/browser/shared/model/url/url_util.mm#L122
            //              https://developer.apple.com/library/archive/qa/qa1629/_index.html
            //              https://stackoverflow.com/a/6774015
            return appendStoreParams('itms-apps://itunes.apple.com/app/id' + id + '?mt=8', storeParams);
        case 'windows':
            // Browser:     All browsers on Windows
            // Version:     All versions; documented for Windows 10 and 11
            // Bug:         `ms-windows-store:` opens the page of the product in the Microsoft Store app.
            // Rationale:   The form that Microsoft recommends for one product; those by package family name and app id are deprecated.
            // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-store-app
            return appendStoreParams('ms-windows-store://pdp/?ProductId=' + id, storeParams);
        case 'macos':
            // Browser:     All browsers on macOS
            // Version:     All versions
            // Bug:         `macappstore:` opens the App Store app.
            // Rationale:   `mt` is the media type, 12 a Mac app, by the same answer as for iOS. Apple documents neither, but links from its support page with `macappstores:` and `mt=12`; the App Store app of macOS 26.3 registers both schemes.
            // Sources:     https://stackoverflow.com/a/5656762
            //              https://stackoverflow.com/a/6774015
            return appendStoreParams('macappstore://itunes.apple.com/app/id' + id + '?mt=12', storeParams);
        default:
            return os satisfies never;
    }
}

function createWebStoreURL(id: string, os: Exclude<OS, 'unknown' | 'linux'>, language?: string, country?: string, storeParams?: Record<string, string>): string {
    const resolved: string | undefined = resolveRegion(language, country);
    const countryPath: string = typeof resolved !== 'undefined' ? resolved.toLowerCase() + '/' : '';
    let url: string;

    // Browser:     All browsers on Android, iOS, Windows and macOS
    // Version:     All versions
    // Bug:         Each system's store has a web address of its own.
    // Rationale:   Google and Microsoft document theirs. `mt` is as in createAppStoreURL; `itunes.apple.com` redirects to `apps.apple.com` and drops `mt=8` on the way; an iPhone or iPad user agent is sent to `itms-appss://apps.apple.com` (asked with curl on 2026-12-24). No official page was found for `hl` and `gl` at Google and Microsoft or `l` at Apple.
    // Sources:     https://developer.android.com/distribute/marketing-tools/linking-to-google-play
    //              https://learn.microsoft.com/en-us/windows/apps/publish/view-app-identity-details
    switch (os) {
        case 'android':
            url = 'https://play.google.com/store/apps/details?id=' + id;

            if (typeof language !== 'undefined') url = appendURLParameter(url, 'hl=' + escapeURIComponentString(language));
            if (typeof resolved !== 'undefined') url = appendURLParameter(url, 'gl=' + resolved);
            break;
        case 'ios':
            url = 'https://itunes.apple.com/' + countryPath + 'app/id' + id + '?mt=8';

            if (typeof language !== 'undefined') url = appendURLParameter(url, 'l=' + escapeURIComponentString(language));
            break;
        case 'windows':
            url = 'https://apps.microsoft.com/detail/' + id;

            if (typeof language !== 'undefined') url = appendURLParameter(url, 'hl=' + escapeURIComponentString(language));
            if (typeof resolved !== 'undefined') url = appendURLParameter(url, 'gl=' + resolved);
            break;
        case 'macos':
            url = 'https://apps.apple.com/' + countryPath + 'app/id' + id + '?mt=12';

            if (typeof language !== 'undefined') url = appendURLParameter(url, 'l=' + escapeURIComponentString(language));
            break;
        default:
            return os satisfies never;
    }

    return appendStoreParams(url, storeParams);
}

function appendStoreParams(url: string, params?: Record<string, string>): string {
    if (typeof params === 'undefined') return url;

    for (const key in params) {
        if (Object.prototype.hasOwnProperty.call(params, key) && typeof params[key] === 'string') {
            url = appendURLParameter(url, escapeURIComponentString(key) + '=' + escapeURIComponentString(params[key]));
        }
    }

    return url;
}

function appendURLParameter(url: string, parameter: string): string {
    const index: number = url.indexOf('#');
    const base: string = index === -1 ? url : url.substring(0, index);
    const hash: string = index === -1 ? '' : url.substring(index);

    return base + (base.indexOf('?') === -1 ? '?' : '&') + parameter + hash;
}

// LINE's route loads the page again with `openExternalBrowser=1` in its URL. It is taken out here, so that isEscapeLooping sees the same URL on both loads.
function stripLineParameter(url: string): string {
    const index: number = url.indexOf('#');
    const base: string = index === -1 ? url : url.substring(0, index);
    const hash: string = index === -1 ? '' : url.substring(index);

    return base.replace(/([?&])openExternalBrowser=1(?=&|$)/g, '$1').replace(/\?&+/, '?').replace(/&&+/g, '&').replace(/[?&]$/, '') + hash;
}

function createEscapeWebviewDoor(url: string): EscapeWebviewDoor | undefined {
    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    // Browser:     KakaoTalk (Android and iOS in-app browser)
    // Version:     All versions
    // Bug:         Links open in KakaoTalk's own browser; its scheme `kakaotalk://web/openExternal` hands the URL to an external one.
    // Rationale:   Kakao does not document it. Reported to work on both in 2023-05 and on iOS in 2024-10, there not on a page opened from an AlimTalk button. One of 2026-08 stays in KakaoTalk, with a Branch link fired on load without a tap.
    // Sources:     https://burndogfather.com/271
    //              https://devtalk.kakao.com/t/140411
    //              https://devtalk.kakao.com/t/branch/151358
    if (inAppBrowser === 'kakaotalk') return {route: 'kakaotalk', url: 'kakaotalk://web/openExternal?url=' + escapeURIComponentString(url), observable: true};

    // Browser:     LINE (Android and iOS in-app browser)
    // Version:     All versions
    // Bug:         Links open in LINE's own browser; with `openExternalBrowser=1` the URL opens in an external one.
    // Rationale:   Documented by LINE for iOS and Android, without effect on a LIFF page and not supported in LINE for PC, which is not told apart here. The page navigates to `url` either way, so an app that ignores the parameter looks the same: issued, never confirmed.
    // Sources:     https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#opening-url-in-external-browser
    if (inAppBrowser === 'line') return {route: 'line', url: appendURLParameter(stripLineParameter(url), 'openExternalBrowser=1'), observable: false};

    // Browser:     All other webviews on Android
    // Version:     All versions
    // Bug:         An intent without a package may open any app that claims the domain, the hosting app too. A fallback could only be `url` itself, by default this page: where the hosting app opens it, the page loads and escapes again without end.
    // Rationale:   From Android 12 an app takes it only if it is approved for the domain; otherwise the default browser does. The price of naming Chrome: another default browser is passed over, and nothing opens without Chrome. The fallback went after 44 escapes a minute in the field (commit e6d30d1).
    // Sources:     https://developer.android.com/about/versions/12/behavior-changes-all
    //              https://developer.android.com/reference/android/content/Intent#setPackage(java.lang.String)
    if (PlatformKit.os.name === 'android' && canOpenIntent()) return {route: 'intent', url: createIntentURL(url, 'com.android.chrome'), observable: true};

    // `x-safari-` goes before the whole URL: see canOpenXSafari.
    if (PlatformKit.os.name === 'ios' && canOpenXSafari(url)) return {route: 'x-safari', url: 'x-safari-' + url, observable: true};

    return undefined;
}

// `encodeURIComponent` throws on half a surrogate pair (a text cut inside an emoji). The half becomes U+FFFD, as with `String.prototype.toWellFormed()`.
function toWellFormed(value: string): string {
    return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (match: string): string {
        return match.length === 2 ? match : '\uFFFD';
    });
}

function escapeURIComponentString(value: string): string {
    return encodeURIComponent(toWellFormed(value))
        .replace(/[!'()*]/g, function (char: string): string {
            return '%' + char.charCodeAt(0).toString(16);
        });
}

// An extension (`ext. 12`, `x12`, `;ext=12`, `내선 12`) goes after a pause (`,`): Android's own dialer does not read RFC 3966's `;ext=`. `#` would start the URL's fragment.
function formatPhoneNumber(value: string): string {
    const extension: RegExpMatchArray | null = value.match(/^(.*?\d.*?)[\s;,(]*(?:ext(?:ension|n)?\.?|x|\uB0B4\uC120(?:\uBC88\uD638)?)\s*[=:.]?\s*(\d+)\D*$/i);
    const number: string = extension === null ? value : extension[1];

    return number.replace(/[^\d+*#,]/g, '').replace(/#/g, '%23') + (extension === null ? '' : ',' + extension[2]);
}

function sanitizeSMSRecipient(value: string): string {
    return value.replace(/[^\d+\-.]/g, '');
}

function escapeURIComponentMailAddressString(value: string): string {
    return escapeURIComponentString(value)
        .replace(/%40/g, '@')
        .replace(/%2C/gi, ',');
}

function encodeMailBody(value: string): string {
    return escapeURIComponentString(value.replace(/\r\n|\n|\r/g, '\r\n'));
}

function encodeMapValue(value: string | [number, number]): string {
    if (isArray(value)) return value[0] + ',' + value[1];

    return escapeURIComponentString(value);
}

function encodeBingRoutePoint(value: string | [number, number] | undefined): string {
    if (typeof value === 'undefined') return '';
    if (isArray(value)) return 'pos.' + value[0] + '_' + value[1];

    return escapeURIComponentString(value);
}

function toArray(value: string | string[] | undefined): string[] {
    return typeof value === 'undefined' ? [] : typeof value === 'string' ? [value] : value;
}

function joining<T>(values: ArrayLike<T>, mapfn: ((value: T) => string) | undefined = undefined, separator: string = ','): string {
    const length: number = values.length;
    let result: string = '';

    for (let i: number = 0; i < length; i++) {
        if (i !== 0) result += separator;

        if (typeof mapfn !== 'undefined') result += mapfn(values[i]);
        else result += values[i];
    }

    return result;
}

function tokenize(string: string): string[] {
    if (string === '') return [];

    return string
        .split(/\s*[,，]\s*/)
        .filter(function (string: string): boolean {
            return string !== '';
        });
}

function flatten<T>(arrays: T[][]): T[] {
    const result: T[] = [];

    for (let i: number = 0; i < arrays.length; i++) {
        const sub: T[] = arrays[i];

        for (let j: number = 0; j < sub.length; j++) {
            result.push(sub[j]);
        }
    }

    return result;
}

function isUserActivationActive(): boolean {
    // Browser:     Browsers without `navigator.userActivation`
    // Version:     Chrome < 72, Firefox < 120, Safari < 16.4, IE (all), Edge ≤ 18
    // Bug:         They do not tell whether the page was touched, so it counts as untouched: a candidate after the first goes through an anchor click (see openURL).
    // Rationale:   Found by feature detection, not by number: the first versions are from MDN, whose list has no IE.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/UserActivation.json
    return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined' && NAVIGATOR.userActivation.isActive;
}

/**
 * Whether this document has ever been activated. A page reached from another page
 * of the same origin may keep that page's activation (Chrome from 142); a page
 * reached from another origin starts without one.
 *
 * @remarks
 * A hint for choosing the route, never a verdict on whether to try: what a
 * browser does without a gesture differs, and Chrome on Android starts no app
 * by itself then (https://developer.chrome.com/docs/android/intents).
 * Deliberately not polyfilled either — watching for clicks in this document
 * cannot see an activation kept from the page before.
 */
function isUserActivationSticky(): boolean {
    // See isUserActivationActive.
    return typeof NAVIGATOR !== 'undefined'
        && typeof NAVIGATOR.userActivation !== 'undefined'
        && typeof NAVIGATOR.userActivation.hasBeenActive !== 'undefined'
        && NAVIGATOR.userActivation.hasBeenActive;
}

// A `top` of another origin can be compared but not read, so getTopmostWindow() gives this window instead of it.
function isCrossOriginFrame(): boolean {
    return typeof GLOBAL.top !== 'undefined' && GLOBAL.top !== null && GLOBAL.top !== GLOBAL.window && getTopmostWindow() !== GLOBAL.top;
}

// What `showOpenFilePicker()` takes as an `accept` entry: a suffix of at most 16 characters, dot included, or a MIME type without parameters. It throws on anything else.
function isPickerAccept(accepts: string[]): boolean {
    for (let i: number = 0; i < accepts.length; i++) {
        if (!/^(?:\.[a-z\d+.]{0,14}[a-z\d+]|[^\s\/;,]+\/[^\s\/;,]+)$/i.test(accepts[i])) return false;
    }

    return true;
}

function canShowDirectoryPicker(): boolean {
    // Browser:     Browsers without the File System Access API, and every browser in a frame of another origin than the top page
    // Version:     Chrome and Edge < 86, Chrome (Android) < 132, Firefox (all), Safari (all), IE (all); in such a frame all versions
    // Bug:         `showOpenFilePicker()` and `showDirectoryPicker()` do not exist there, and in such a frame they fail with a `SecurityError`; `<input type="file">` is used instead.
    // Rationale:   Found by feature detection, not by number: the first versions are from MDN. The rule for frames is from the specification; not run in a frame.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Window.json
    //              https://raw.githubusercontent.com/WICG/file-system-access/main/index.bs
    return typeof GLOBAL.showDirectoryPicker === 'function' && !isCrossOriginFrame();
}

function canShowOpenFilePicker(): boolean {
    // See canShowDirectoryPicker.
    return typeof GLOBAL.showOpenFilePicker === 'function' && !isCrossOriginFrame();
}

function isFileSystemFileHandle(handle: FileSystemHandle): handle is FileSystemFileHandle {
    return handle.kind === 'file';
}

function isFileSystemDirectoryHandle(handle: FileSystemHandle): handle is FileSystemDirectoryHandle {
    return handle.kind === 'directory';
}

function fileListToArray(fileList: FileList | null): File[] {
    const files: File[] = [];

    if (fileList === null) return files;

    for (let i: number = 0; i < fileList.length; i++) {
        const file: File = fileList[i];

        files.push(file);
    }

    return files;
}

function setWebkitRelativePath(file: File, path: string = file.webkitRelativePath): File {
    Object.defineProperty(
        file,
        'webkitRelativePath',
        {
            value: path,
            writable: false,
            configurable: true,
            enumerable: true,
        }
    );

    return file;
}

function hasInputCancelEvent(): boolean {
    // Browser:     All browsers; the engine is read, as a webview may not tell the version of its browser
    // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
    // Bug:         A file input fires nothing when the picker is closed without a choice.
    // Rationale:   Run on Android on both sides: Chromium 112 and 113, Firefox 90 and 91. Safari was run below the line only (15.6, iOS 15.5); 16.4 is from Apple's notes and is told by `navigator.userActivation`, which came with it. An `oncancel` on the element is no sign: Chrome and Safari had it before. Any other engine, such as ArkWeb, is taken to have no event, without a source.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/HTMLInputElement.json
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.3.0/api/HTMLInputElement.json
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=1719703
    //              https://developer.apple.com/documentation/safari-release-notes/safari-16_4-release-notes
    //              https://github.com/chromium/chromium/blob/112.0.5615.49/third_party/blink/renderer/core/dom/global_event_handlers.idl#L40
    //              https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.3-macOS-13.2/Source/WebCore/dom/GlobalEventHandlers.idl#L36
    const engine: string = PlatformKit.engine.name;

    if (engine === 'blink') return !isOlder(PlatformKit.engine.version, '113');
    if (engine === 'gecko') return !isOlder(PlatformKit.engine.version, '91');
    if (engine === 'webKit') return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined';

    return false;
}

// Whether the files can reach the input long after the page has its focus back: a focus without files is no cancel then.
function canArriveLate(input: HTMLInputElement): boolean {
    // Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
    // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
    // Bug:         After a folder is picked Chrome and Firefox ask once more to confirm the upload, with the page already in focus.
    // Rationale:   No version is read here. Chrome asks from 66 and Firefox from 85; older versions and Safari are treated alike, as the folder has to be read there too. Run on Chrome 80 (macOS), not on Firefox.
    // Sources:     https://chromium.googlesource.com/chromium/src/+/2a02a69e3173
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=1338637
    //              https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.3-macOS-13.2/Source/WebCore/html/FileInputType.cpp#L418-L424
    if (input.webkitdirectory) return true;

    // Browser:     Safari (macOS)
    // Version:     v < 16.4
    // Bug:         A HEIC photo is converted after the panel has closed when `accept` names image types without HEIC; `image/*` names none.
    // Rationale:   The test also takes an `accept` that names HEIC, where nothing is converted. The conversion is in WebKit from Safari 14, and older versions are treated alike. From 16.4 this is not asked: see hasInputCancelEvent. Not run with a HEIC file.
    // Sources:     https://bugs.webkit.org/show_bug.cgi?id=213347
    return PlatformKit.engine.name === 'webKit' && PlatformKit.os.name === 'macos' && /image\/[^*]|\.(?:jp|png|gif|tif|bmp|ico|hei)/i.test(input.accept);
}

function resolveFile(module: HTMLInputElement | Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>): Promise<File[]> {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;
    const config: FocusEventConfig = resolveFocusEventConfig();

    function resolveFileSystemHandle(module: Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>, resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        module
            .then(function (result: FileSystemDirectoryHandle | FileSystemFileHandle[]) {
                if (isArray(result)) {
                    const handles: Promise<File>[] = [];

                    for (let i: number = 0; i < result.length; i++) handles[i] = result[i].getFile();

                    return Promise
                        .all(handles)
                        .then(resolve)
                        .catch(reject);
                } else if (isFileSystemDirectoryHandle(result)) {
                    return walk(result, result.name)
                        .then(resolve)
                        .catch(reject);
                }
            })
            .catch(function (error: unknown): void {
                if (isDOMException(error) && error.name === 'AbortError') return resolve([]);

                reject(error);
            });
    }

    function resolveInput(module: HTMLInputElement, resolve: (files: File[]) => void): void {
        const focusBinding: EventBinding = resolveEventBinding(config.focus);
        const visibilityBinding: EventBinding = resolveEventBinding(config.visibilitychange);
        let resolved: boolean = false;

        function done(success: boolean): void {
            if (resolved) return;

            resolved = true;
            cleanup();

            if (!success) return resolve([]);

            resolve(fileListToArray(module.files));
        }

        function onfocus(): void {
            setTimeout(function (): void {
                if (module.value.length > 0) done(true);
                else done(false);
            }, CANCEL_DELAY);
        }

        function onvisibilitychange(): void {
            if (!isDocumentHidden()) onfocus();
        }

        function onclick(): void {
            done(false);
        }

        function oncancel(): void {
            done(false);
        }

        module.onchange = function (): void {
            done(true);
        };

        if (CLEANUP_INPUT_ELEMENT !== null) CLEANUP_INPUT_ELEMENT();

        // Browser:     Firefox
        // Version:     91 ≤ v < 117
        // Bug:         The input fires `cancel`, but a function assigned to `oncancel` is never called: Firefox has no such property yet.
        // Rationale:   It came with 117. On 91.1.0 a listener was called and `oncancel` was not.
        // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1834141
        EventKit.add(module, 'cancel', oncancel);

        if (!hasInputCancelEvent()) {
            module.onclick = function (): void {
                if (!canArriveLate(module)) {
                    if (focusBinding.configured) EventKit.add(focusBinding.target, focusBinding.type, onfocus);
                    if (visibilityBinding.configured) EventKit.add(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                }

                // Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
                // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
                // Bug:         A click on the page means that the picker is closed, but the user's click that called `filepicker()` may still be on its way to the document.
                // Rationale:   No measurement behind 100: it only has to outlast that click.
                // Sources:     None found
                setTimeout(function (): void {
                    EventKit.add(topDocument, 'click', onclick);
                }, 100);

                CLEANUP_INPUT_ELEMENT = function (): void {
                    done(false);
                };
            }
        }

        function cleanup(): void {
            CLEANUP_INPUT_ELEMENT = null;

            try {
                EventKit.remove(module, 'cancel', oncancel);
                if (focusBinding.configured) EventKit.remove(focusBinding.target, focusBinding.type, onfocus);
                if (visibilityBinding.configured) EventKit.remove(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                EventKit.remove(topDocument, 'click', onclick);
            } catch (_) {
            }
        }

        dispatchClickEvent(module);
    }

    return new Promise(function (resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        if (isPromise(module)) return resolveFileSystemHandle(module, resolve, reject);
        else if (isHTMLInputElementLike(module)) return resolveInput(module, resolve);
        else reject(new TypeError('resolveFile expects an HTMLInputElement or a file-system handle Promise, but received: ' + Object.prototype.toString.call(module)));
    });
}

function walk(directory: FileSystemDirectoryHandle, basePath: string = ''): Promise<File[]> {
    return new Promise(function (resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        const iterator: AsyncIterator<FileSystemHandle> = (directory as FileSystemDirectoryHandleLike).values();
        const handles: FileSystemHandle[] = [];

        function collectNext(): void {
            iterator
                .next()
                .then(function (result: IteratorResult<FileSystemHandle>): void {
                    if (result.done) {
                        processHandles();
                        return;
                    }

                    handles.push(result.value);
                    collectNext();
                })
                .catch(reject);
        }

        function processHandles(): void {
            const promises: Promise<File[]>[] = [];

            for (let i: number = 0; i < handles.length; i++) {
                const handle: FileSystemHandle = handles[i];
                const name: string = handle.name;
                let path: string;

                if (basePath === '') path = name;
                else path = basePath + '/' + name;

                if (isFileSystemFileHandle(handle)) {
                    const filePromise: Promise<File[]> = handle
                        .getFile()
                        .then(function (file: File): File[] {
                            return [setWebkitRelativePath(file, path)];
                        });

                    promises.push(filePromise);
                } else if (isFileSystemDirectoryHandle(handle)) {
                    promises.push(walk(handle, path));
                }
            }

            Promise
                .all(promises)
                .then(flatten)
                .then(resolve)
                .catch(reject);
        }

        collectNext();
    });
}

/* ----------------------------------------------------------------------------
 * The instance
 * ---------------------------------------------------------------------------- */

const LaunchKit: LaunchKitInstance = {
    SettingType: SettingType,
    version: packageJSON.version,

    get debug(): boolean {
        return DEBUG;
    },

    set debug(value: boolean) {
        DEBUG = value === true;
    },

    utils: {
        get canOpenIntent(): boolean {
            return canOpenIntent();
        },

        get canOpenUniversal(): boolean {
            return canOpenUniversal();
        },

        canOpenSetting(type: SettingType): boolean {
            return canOpenSetting(type);
        },

        get canEscapeWebview(): boolean {
            return canEscapeWebview();
        },

        get userActivation(): UserActivationState {
            // See isUserActivationActive.
            if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.userActivation === 'undefined') return 'unknown';
            if (NAVIGATOR.userActivation.isActive) return 'active';

            return NAVIGATOR.userActivation.hasBeenActive ? 'sticky' : 'none';
        },

        getTrackId: getTrackIdAsync,
        getProductId: getProductIdAsync,
    },

    app(options: AppOpenOptions = {}): Promise<AppOpenedBy> {
        if (APP_IN_FLIGHT !== null) return APP_IN_FLIGHT;

        let resolved: ResolvedOptions;

        try {
            resolved = resolveOptions(options);
        } catch (error: unknown) {
            return Promise.reject(error);
        }

        const urls: [AppOpenedBy, URLStringOrFallback][] = resolved.candidates;
        const timeout: number = resolved.timeout;

        if (urls.length === 0) return Promise.reject(createLaunchError('no-candidates', 'No openable URL candidates were resolved for the current OS ("' + PlatformKit.os.name + '"). Provide at least one of: scheme, intent, universal, fallback, or store id for this platform.', []));

        const failure: string = 'Failed to open the application.';
        const detectable: string | null = detectablePackage(options, resolved.packageName);
        let attempt: Promise<AppOpenedBy>;

        if (detectable === null) {
            attempt = runCandidates(urls, timeout, options.onAttempt, failure);
        } else {
            attempt = detectInstalledApp(detectable).then(function (verdict: InstalledVerdict): Promise<AppOpenedBy> {
                let shaped: [AppOpenedBy, URLStringOrFallback][] = urls;
                let detected: 'api' | 'timeout' = 'timeout';

                if (verdict === 'installed') {
                    // The app is here: a store candidate can only misroute.
                    const kept: [AppOpenedBy, URLStringOrFallback][] = [];

                    for (let i: number = 0; i < urls.length; i++) {
                        if (urls[i][0] !== 'store') kept.push(urls[i]);
                    }

                    if (kept.length > 0) {
                        shaped = kept;
                        detected = 'api';
                    }
                } else if (verdict === 'absent' && options.detectInstalled === 'strict') {
                    // Trusted absence: skip the launches that can only burn
                    // their timeout, and go on to the fallback or the store now.
                    const kept: [AppOpenedBy, URLStringOrFallback][] = [];

                    for (let i: number = 0; i < urls.length; i++) {
                        if (urls[i][0] !== 'scheme' && urls[i][0] !== 'intent') kept.push(urls[i]);
                    }

                    if (kept.length > 0) {
                        shaped = kept;
                        detected = 'api';
                    }
                }

                return runCandidates(shaped, timeout, options.onAttempt, failure, detected);
            });
        }

        function release(): void {
            if (APP_IN_FLIGHT === attempt) APP_IN_FLIGHT = null;
        }

        APP_IN_FLIGHT = attempt;

        attempt.then(release, release);

        return attempt;
    },

    telephone(options: TelephoneOptions = {}): Promise<void> {
        let url: string = 'tel:';

        // RFC 3966: '+' is a delimiter and MUST NOT be percent-encoded; visual separators (- . space parens) are stripped before dialing
        // https://datatracker.ietf.org/doc/html/rfc3966#section-3
        if (typeof options.to !== 'undefined') url += formatPhoneNumber(options.to);

        return openIntent(url, 'Failed to open the dialer.');
    },

    message(options: MessageOptions = {}): Promise<void> {
        const to: string[] = toArray(options.to);
        let url: string = 'sms:';

        // Apple URL Scheme Reference: sms recipient may contain only 0-9, '+', '-', '.'
        // https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/SMSLinks/SMSLinks.html
        if (to.length > 0) url += joining(to, sanitizeSMSRecipient);

        if (typeof options.body !== 'undefined') {
            // Browser:     All browsers on iOS
            // Version:     iOS < 8.0 (`;`), iOS ≥ 8.0 (`&`)
            // Bug:         The text is not taken after the `?` of RFC 5724, but after `;` up to iOS 7 and after `&` from iOS 8.
            // Rationale:   Reports only, as Apple documents no text at all, and not run on an iPhone. iOS 7 is reported to take it in some cases alone, such as a number with an earlier conversation. `&` is reported to work on iOS 8 to 10; an answer of 2021 wants `sms://<number>/&body=` instead, and a comment under it has `sms:<number>?&body=` working on iOS 15, macOS 11.6 and Android 10. Every other system gets `?`, though that answer gives `&` for the Mac too.
            // Sources:     https://weblog.west-wind.com/posts/2013/Oct/09/Prefilling-an-SMS-on-Mobile-Devices-with-the-sms-Uri-Scheme
            //              https://stackoverflow.com/a/39572784
            //              https://stackoverflow.com/a/70440688
            //              https://www.rfc-editor.org/rfc/rfc5724
            if (PlatformKit.os.name !== 'ios') url += '?';
            else if (!isOlder(PlatformKit.os.version, '8.0')) url += '&';
            else url += ';';

            url += 'body=' + escapeURIComponentString(options.body);
        }

        return openIntent(url, 'Failed to open the SMS composer.');
    },

    mail(options: MailOptions = {}): Promise<void> {
        const params: string[] = [];
        const to: string[] = toArray(options.to);
        const cc: string[] = toArray(options.cc);
        const bcc: string[] = toArray(options.bcc);
        let url: string = 'mailto:';

        // mailto: — RFC 6068
        // https://datatracker.ietf.org/doc/html/rfc6068
        if (to.length > 0) url += joining(to, escapeURIComponentMailAddressString);
        if (cc.length > 0) params.push('cc=' + joining(cc, escapeURIComponentMailAddressString));
        if (bcc.length > 0) params.push('bcc=' + joining(bcc, escapeURIComponentMailAddressString));
        if (typeof options.subject === 'string') params.push('subject=' + escapeURIComponentString(options.subject));
        if (typeof options.body === 'string') params.push('body=' + encodeMailBody(options.body));

        if (params.length > 0) url += '?' + joining(params, undefined, '&');

        return openIntent(url, 'Failed to open the mail composer.');
    },

    map(options: MapOptions = {}): Promise<AppOpenedBy> {
        const params: string[] = [];
        const candidates: [AppOpenedBy, URLStringOrFallback][] = [];
        let url: string = '';

        switch (PlatformKit.os.name) {
            case 'android':
                // Browser:     All browsers on Android
                // Version:     All versions
                // Bug:         `geo:` names a place or a search, not a route, so for directions nothing but the fallback is tried: the caller's `fallback`, else Google Maps on the web.
                // Rationale:   Google gives routes a scheme of their own, `google.navigation:`, which starts from the current place; RFC 5870 has no parameter for one.
                // Sources:     https://developer.android.com/guide/components/google-maps-intents
                //              https://www.rfc-editor.org/rfc/rfc5870.txt
                if (typeof options.directions !== 'undefined') break;

                if (typeof options.coordinate !== 'undefined') {
                    url = 'geo:' + options.coordinate[0] + ',' + options.coordinate[1];
                } else if (typeof options.query !== 'undefined') {
                    url = 'geo:0,0';
                    params.push('q=' + escapeURIComponentString(options.query));
                } else {
                    url = 'geo:0,0';
                }

                if (typeof options.zoom !== 'undefined') params.push('z=' + options.zoom);
                if (params.length > 0) url = url + '?' + joining(params, undefined, '&');

                candidates.push(['scheme', url]);

                break;
            case 'ios':
            case 'macos':
                // Browser:     All browsers on iOS and macOS
                // Version:     All versions
                // Bug:         Apple Maps takes a place, a search or a route as `ll`, `q`, `daddr` and `saddr`, and the zoom as `z`.
                // Rationale:   Apple documents these for http://maps.apple.com and says that map links have no `maps` scheme: `maps:` is undocumented. Maps on macOS 26.3 registers it; not run on a Mac or an iPhone. Apple allows `z` only together with `ll` (or `sll`, by its examples); it is sent with a search or a route too.
                // Sources:     https://web.archive.org/web/20201216210353/https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html
                if (typeof options.directions !== 'undefined') {
                    if (typeof options.directions.destination !== 'undefined') params.push('daddr=' + encodeMapValue(options.directions.destination));
                    if (typeof options.directions.origin !== 'undefined') params.push('saddr=' + encodeMapValue(options.directions.origin));
                } else if (typeof options.coordinate !== 'undefined') {
                    params.push('ll=' + options.coordinate[0] + ',' + options.coordinate[1]);

                    if (typeof options.label !== 'undefined') params.push('q=' + escapeURIComponentString(options.label));
                } else if (typeof options.query !== 'undefined') {
                    params.push('q=' + escapeURIComponentString(options.query));
                }

                if (typeof options.zoom !== 'undefined') params.push('z=' + options.zoom);

                candidates.push(['scheme', 'maps://?' + joining(params, undefined, '&')]);

                break;
            case 'windows':
                // Browser:     All browsers on Windows
                // Version:     All versions
                // Bug:         The Windows Maps app takes a coordinate as `cp`, a place by name as `where`, a business as `q`, a route as `rtp` and the zoom as `lvl`.
                // Rationale:   From Microsoft's table, by which a text point of a route needs `adr.` before it; the code leaves that out, and sends `label` as `q`. The app is retired: out of the Store since 2025-07, made nonfunctional by its last update and not preinstalled from Windows 11 24H2. Where it is missing the fallback page should open; not run.
                // Sources:     https://web.archive.org/web/20240604173209/https://learn.microsoft.com/en-us/windows/uwp/launch-resume/launch-maps-app
                //              https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features-resources
                if (typeof options.directions !== 'undefined') {
                    params.push('rtp=' + encodeBingRoutePoint(options.directions.origin) + '~' + encodeBingRoutePoint(options.directions.destination));
                } else if (typeof options.coordinate !== 'undefined') {
                    params.push('cp=' + options.coordinate[0] + '~' + options.coordinate[1]);

                    if (typeof options.label !== 'undefined') params.push('q=' + escapeURIComponentString(options.label));
                } else if (typeof options.query !== 'undefined') {
                    params.push('where=' + escapeURIComponentString(options.query));
                }

                if (typeof options.zoom !== 'undefined') params.push('lvl=' + options.zoom);

                candidates.push(['scheme', 'bingmaps:?' + joining(params, undefined, '&')]);
        }

        if (typeof options.fallback !== 'undefined') {
            candidates.push(['fallback', stripURL(options.fallback)]);
        } else {
            const params: string[] = ['api=1'];

            if (typeof options.directions !== 'undefined') {
                params.push('destination=' + encodeMapValue(options.directions.destination));

                if (typeof options.directions.origin !== 'undefined') params.push('origin=' + encodeMapValue(options.directions.origin));

                candidates.push(['fallback', 'https://www.google.com/maps/dir/?' + joining(params, undefined, '&')]);
            } else {
                if (typeof options.coordinate !== 'undefined') params.push('query=' + options.coordinate[0] + ',' + options.coordinate[1]);
                else if (typeof options.query !== 'undefined') params.push('query=' + escapeURIComponentString(options.query));
                candidates.push(['fallback', 'https://www.google.com/maps/search/?' + joining(params, undefined, '&')]);
            }
        }

        return runCandidates(candidates, getDefaultTimeout(), options.onAttempt, 'Failed to open a map.');
    },

    filepicker(options: FilepickerOptions = {}): Promise<File[]> {
        let module: HTMLInputElement | Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>;
        let accepts: string[] = [];

        if (isArray(options.accept)) accepts = options.accept;
        else if (typeof options.accept === 'string') accepts = tokenize(options.accept);

        if (options.directory) {
            if (canShowDirectoryPicker()) {
                const option: OpenDirectoryPickerOptions = {mode: 'read'};

                if (typeof options.id !== 'undefined') option.id = options.id;
                if (typeof options.startIn !== 'undefined') option.startIn = options.startIn;

                module = (GLOBAL.showDirectoryPicker as (options?: unknown) => Promise<FileSystemDirectoryHandle>)(option);
            } else {
                const input: HTMLInputElement = createHiddenElement('input');

                input.type = 'file';
                input.webkitdirectory = true;
                input.accept = accepts.join(',');

                module = input;
            }
        } else {
            if (canShowOpenFilePicker() && isPickerAccept(accepts)) {
                const option: OpenFilePickerOptions = {};

                if (typeof options.id !== 'undefined') option.id = options.id;
                if (typeof options.startIn !== 'undefined') option.startIn = options.startIn;
                if (typeof options.multiple !== 'undefined') option.multiple = options.multiple;

                if (accepts.length > 0) {
                    const acceptObject: Record<string, string[]> = {};

                    option.excludeAcceptAllOption = true;
                    option.types = [{
                        description: '',
                        accept: acceptObject,
                    }];

                    for (let i: number = 0; i < accepts.length; i++) {
                        const accept: string = accepts[i];

                        if (accept.charAt(0) === '.') {
                            if (typeof acceptObject['application/octet-stream'] === 'undefined') acceptObject['application/octet-stream'] = [];

                            acceptObject['application/octet-stream'].push(accept);
                        } else if (accept.indexOf('/') !== -1) {
                            acceptObject[accept] = [];
                        }
                    }
                }

                module = (GLOBAL.showOpenFilePicker as (options?: unknown) => Promise<FileSystemFileHandle[]>)(option);
            } else {
                const input: HTMLInputElement = createHiddenElement('input');

                input.type = 'file';
                input.accept = accepts.join(',');
                if (typeof options.multiple !== 'undefined') input.multiple = options.multiple;

                module = input;
            }
        }

        return resolveFile(module);
    },

    setting(type: SettingType): Promise<void> {
        const os: OS = PlatformKit.os.name;
        const version: string = PlatformKit.os.version;
        let urls: string[] = [];

        if (!isSettingType(type)) return Promise.reject(new Error('Unknown settings pane: "' + type + '". Use a SettingType value.'));
        if (!canOpenSetting(type)) return Promise.reject(new Error('The "' + type + '" settings pane cannot be opened here. (userAgent: "' + PlatformKit.userAgent + '")'));

        switch (os) {
            case 'android':
                urls = getAndroidSettingURLs(type, version);
                break;
            case 'windows':
                // Browser:     All browsers on Windows
                // Version:     Windows ≥ 10
                // Bug:         The kit has one `ms-settings:` page for each pane, and no second one to try after it.
                // Rationale:   `system`, `network` and `easeofaccess` are not in Microsoft's list, which has `network-status` and `easeofaccess-*`. What Windows does with a page it does not know was not run.
                // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings
                urls.push(SETTING_URL.windows[type]);
                break;
            case 'macos':
                // Browser:     All browsers on macOS
                // Version:     macOS < 10.14 (appearance)
                // Bug:         There is no Dark Mode yet, so System Preferences is opened without a pane.
                // Rationale:   Dark Mode came with 10.14. The pane asked for from there to 12, `com.apple.preference.general`, is listed as not opening by URL, so it may open without a pane as well.
                // Sources:     https://www.apple.com/uk/newsroom/2018/06/apple-introduces-macos-mojave/
                //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Monterey.md

                // Browser:     All browsers on macOS
                // Version:     macOS < 10.15 (battery)
                // Bug:         The pane is still called Energy Saver.
                // Rationale:   Battery replaced it on MacBooks in macOS 11; a desktop Mac keeps Energy Saver on 11 and 12 and is asked for Battery all the same. The line is drawn at 10.15 because Safari and Firefox (87+) report 10.15 on every later macOS, so a real 10.15 is asked for a pane it does not have. A list of 2020 has Energy Saver as not opening by URL.
                // Sources:     https://www.macworld.com/article/234372/macos-big-sur-the-new-battery-system-preference.html
                //              https://support.apple.com/guide/mac-help/mchlp1168/12.0/mac/12.0
                //              https://bugs.webkit.org/show_bug.cgi?id=216593
                //              https://bugzilla.mozilla.org/show_bug.cgi?id=1679929
                //              https://www.mbsplugins.de/archive/2020-04-05/MacOS_System_Preference_Links/monkeybreadsoftware_blog_xojo

                // Browser:     All browsers on macOS
                // Version:     macOS < 13.0 (every pane)
                // Bug:         The app is still System Preferences, whose panes have other ids.
                // Rationale:   macOS 13 made it System Settings, with an id ending in `-Settings.extension` for most panes. In Safari, in Firefox and in Chromium on a plain http page the old ids are used on later systems too, as these report 10.15; the settings panes of macOS 26.3 still name them as their former ids. From 10.11 only a pane that allows it opens by URL: a list of 2020 has seven of these as closed, Energy Saver among them, and one of macOS 12.2.1 five.
                // Sources:     https://developer.apple.com/videos/play/wwdc2022/10074/
                //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Ventura.md
                //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Monterey.md
                //              https://stackoverflow.com/a/24703872
                //              https://www.mbsplugins.de/archive/2020-04-05/MacOS_System_Preference_Links/monkeybreadsoftware_blog_xojo
                if (type === 'appearance' && isOlder(version, '10.14')) urls.push(SETTING_URL.macos.general);
                else if (type === 'battery' && isOlder(version, '10.15')) urls.push(MACOS_ENERGY_SAVER_URL);
                else if (isOlder(version, '13.0')) urls.push(SETTING_URL.macos[type]);
                else urls.push(SETTING_URL.macos13[type]);
        }

        return new Promise(function (resolve: () => void, reject: (urlOpenError: Error) => void): Promise<void> | void {
            function openURLSequential(index: number = 0): Promise<void> | void {
                if (index >= urls.length) return reject(new Error('Failed to open the "' + type + '" settings pane using all available URLs.\n\nAttempted URLs:\n' + joining(urls, undefined, '\n↓\n')));

                return openURL(index, urls[index], DEFAULT_TIMEOUT)
                    .then(function (): void {
                        resolve();
                    })
                    .catch(function (): void {
                        openURLSequential(index + 1);
                    });
            }

            return openURLSequential();
        });
    },

    escapeWebview(options: EscapeWebviewOptions = {}): Promise<EscapeWebviewResult> {
        if (!isInWebview()) return Promise.reject(createLaunchError('not-in-webview', 'Escaping the webview is not needed: the current environment is not an in-app browser or webview. (userAgent: "' + PlatformKit.userAgent + '")', []));

        const url: string = typeof options.url !== 'undefined' ? stripURL(options.url) : getTopmostWindow().location.href;

        if (!isWebURL(url)) return Promise.reject(createLaunchError('not-a-web-url', 'Cannot escape the webview: only http(s) URLs can be reopened in an external browser. (url: "' + url + '")', []));

        const door: EscapeWebviewDoor | undefined = createEscapeWebviewDoor(url);

        if (typeof door === 'undefined') return Promise.reject(createLaunchError('no-escape-route', 'Failed to escape the webview: no escape route is available in the current environment. (userAgent: "' + PlatformKit.userAgent + '")', []));

        // Every door can land back on the page that opened it, and that page
        // would open it again. See isEscapeLooping for what is and is not refused.
        const cooldown: number = typeof options.cooldown === 'number' ? options.cooldown : DEFAULT_ESCAPE_COOLDOWN;

        const mark: string = door.route === 'line' ? stripLineParameter(url) : url;

        if (isEscapeLooping(mark, cooldown, !door.observable)) {
            return Promise.reject(createLaunchError('escape-cooldown', 'Refusing to escape the webview again: this tab escaped to the same URL moments ago with no gesture since, so the reopened page landed back here. (route: "' + door.route + '")', []));
        }

        writeEscapeMark(new Date().getTime(), mark);

        const result: EscapeWebviewResult = {route: door.route, url: door.url, verified: door.observable};

        // See IOS_ESCAPE_TIMEOUT.
        const timeout: number = PlatformKit.os.name === 'ios' ? IOS_ESCAPE_TIMEOUT : getDefaultTimeout();

        return openURL(0, door.url, timeout, {nudge: door.observable, unverified: !door.observable})
            .then(function (): EscapeWebviewResult {
                return result;
            }, function (): never {
                // openURL rejects bare, leaving the caller with `undefined`.
                throw createLaunchError('escape-failed', 'The escape was issued and the page never left. (route: "' + door.route + '", url: "' + door.url + '")', []);
            });
    },
}

// Asked before the first tap too, as an answer that comes after the first timeout is too late.
if (isIncognitoPromptLost()) readIncognito();

readAndroidModel();

export default LaunchKit;
