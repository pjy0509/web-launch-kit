import packageJSON from "./package.json" with {type: 'json'};
import PlatformKit, {Browsers, type InAppBrowsers, type OS} from 'web-platform-kit';
import EventKit from 'web-event-kit';
import {createHiddenElement} from "./utils/create-hidden-element";
import {getProductId, getProductIdAsync, getTrackId, getTrackIdAsync} from "./utils/get-id";
import {getTopmostWindow} from "./utils/get-topmost-window";
import {DocumentLike, getGlobal, GlobalLike} from "./utils/get-global";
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
    // This tab escaped to the same URL moments ago and nothing was pressed
    // since: the reopened page landed back here, and escaping again would loop.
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
 *               window has passed. This is also what a document arrived at by
 *               a link click reports before anyone touches it.
 * - `none`    — the engine reports neither. Top-level navigations still reach
 *               the OS; the anchor and iframe routes are refused.
 * - `unknown` — the engine does not report activation at all (older Safari,
 *               Firefox, IE). Nothing can be concluded, so nothing is refused.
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
     * carries in `S.browser_fallback_url`. Never touches the intent's
     * `package=` clause. Keys and values are URL-encoded here.
     *
     * @example `{ referrer: 'atlas=abc.def' }` on Android, `{ cid: 'abc.def' }` on Windows.
     */
    storeParams?: Record<string, string>;
}

export declare interface AndroidAppInfo extends AppInfo {
    intent?: URLCandidate;
    /**
     * Android browsers open Google Play for a missing app whenever an intent names its
     * package. The `intent://` built from `scheme` therefore names it only with an
     * http(s) `fallback`, or without a `fallback` where a store is allowed.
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
     * `related_applications`, the app's assetlinks naming this origin, and a
     * package name: `packageName`, or `package=` in `intent`). An answer later
     * than 200 ms is ignored.
     *
     * - `'auto'` (default): only a positive answer is trusted — a confirmed
     *   install drops the store candidates. An empty answer changes nothing:
     *   an app whose assetlinks does not name this origin reads as absent even
     *   when installed.
     * - `'strict'`: an empty answer is trusted as "not installed" — the
     *   scheme/intent candidates are dropped and the next candidate (the
     *   fallback or the store) opens without the timeout wait. Only for pages
     *   whose apps verifiably declare this origin in assetlinks.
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
     * How long (ms) after an escape from this tab another one is refused.
     * Every escape route can land back on the page that issued it — an
     * `intent://` with no Chrome, a LINE hint the app ignores — and without a
     * cooldown the reopened page escapes again, forever. `0` disables it.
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
     * `false` outside Android; in Firefox below 41, 59–68.10, 80–81 and 96–106, in
     * Opera below 14 and in Samsung Internet from 17.0.1.69 to below 17.0.7.34; and inside in-app browsers where an intent cannot launch: WeChat,
     * QQ, Qzone, Baidu, Weibo, Facebook, Instagram, TikTok, and a user agent with
     * `ultralite app_version/`.
     */
    get canOpenIntent(): boolean;

    /**
     * Whether iOS universal links are available in the current environment.
     *
     * @remarks
     * `false` outside iOS or below iOS 9, and inside in-app browsers known to block
     * universal links: WeChat below 7.0.5, QQ, QQBrowser, UC Browser, and Qzone.
     * Weibo is partner-gated — this getter reports the non-partner default; whitelisted
     * apps opt back in per call via `AppInfo.assumeAllowedInApp` instead.
     */
    get canOpenUniversal(): boolean;

    /**
     * Whether {@link LaunchKitInstance.setting} can open settings on this platform.
     *
     * @remarks
     * `false` on iOS, on Android where {@link canOpenIntent} is `false`, on Windows
     * below 10, on macOS below 10.10, and on an undetected OS.
     */
    get canOpenSetting(): boolean;

    /**
     * Whether {@link LaunchKitInstance.escapeWebview} has an escape route in the current environment.
     *
     * @remarks
     * `true` inside the KakaoTalk / LINE in-app browsers, which ship dedicated routes on
     * both Android and iOS. Other webviews depend on the OS route: Android needs a working
     * `intent://` (see {@link canOpenIntent}), iOS needs the undocumented `x-safari-` scheme
     * (iOS 15 and 17+, but not 16, and blocked inside Facebook / Instagram). `false` outside
     * a webview, and always on Windows / macOS.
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
     * Calling a launch method from the DevTools console leaves the page without focus and
     * without user activation, so the attempt fails and app-switch detection cannot work.
     * With this on, execution pauses before the navigation and pressing resume hands both
     * back, so a console-driven test behaves like a real tap. It pauses in every method,
     * once per such attempt; an http(s) fallback or web-store page and LINE's escape open
     * without a pause.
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
     * Body prefill uses OS-specific delimiters (`?`/`&`/`;`); iOS 7 in particular cannot
     * prefill the body at all. Recipients are sanitized to digits, `+`, `-`, and `.`.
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
     * so on Android a route opens the Google Maps URL alone. On Windows the native Maps
     * app was discontinued, so `bingmaps:` usually fails and the web fallback takes over.
     * `label` renders a named pin on iOS/macOS/Windows; it is ignored on Android,
     * where non-Google `geo:` handlers misread the labelled form as a search query.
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
     * @param type - The settings pane to open; defaults to {@link SettingType.General}.
     * @returns Resolves when the page appears to background; rejects with an `Error` where
     * {@link LaunchKitUtils.canOpenSetting} is `false`, for a `type` that is no
     * {@link SettingType}, and when no settings URL opens.
     *
     * @remarks
     * Not supported on iOS (settings schemes are private API), on Windows below 10 and on
     * macOS below 10.10. Some Android panes fall back to the general settings screen on
     * older API levels; macOS 13+ uses the newer System Settings schema.
     */
    setting(type?: SettingType): Promise<void>;

    /**
     * Escapes an in-app browser (webview) by reopening a URL in the external default browser.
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
     * undocumented `x-safari-` scheme on iOS (15 and 17+, but not 16, and not inside
     * Facebook / Instagram / Threads). Only http(s) URLs can be reopened. Rejects outside a webview and
     * where no route is available — gate on {@link LaunchKitUtils.canEscapeWebview} first.
     */
    escapeWebview(options?: EscapeWebviewOptions): Promise<EscapeWebviewResult>;
}

interface EventBinding {
    configured: boolean;
    target: EventTarget;
    type: string;
}

/**
 * How a single candidate is fired. The three were once one `terminal` boolean,
 * which conflated "this is a page navigation" with "call it a success".
 */
interface OpenURLBehaviour {
    // A page navigation needs no nudge iframe, and one would fetch the same URL twice.
    nudge?: boolean;
    // Resolve as soon as the navigation is issued. True only where arriving *is*
    // the outcome (a store or fallback page), never as a guess about an app.
    unverified?: boolean;
    // Universal links open the app from a link activation, not from a JS
    // navigation, so this candidate goes through a real anchor click.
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

// Energy Saver, before the Battery pane. Safari and Firefox report 10.15 on every later macOS, so 10.15 takes Battery.
const MACOS_ENERGY_SAVER_URL: string = 'x-apple.systempreferences:com.apple.preference.energysaver';

const ANDROID_DEFAULT_TIMEOUT: number = 1000;

const IOS_DEFAULT_TIMEOUT: number = 2000;

const WINDOWS_DEFAULT_TIMEOUT: number = 750;

const MACOS_DEFAULT_TIMEOUT: number = 750;

const DEFAULT_TIMEOUT: number = 750;

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: Navigator | undefined = GLOBAL.navigator;

const isURL: (value: unknown) => value is URL = createTypeGuard<URL>('URL');

const isDOMException: (value: unknown) => value is DOMException = createTypeGuard<DOMException>('DOMException');

const isArray: (value: unknown) => value is Array<unknown> = createTypeGuard<Array<unknown>>('Array');

const isPromise: (value: unknown) => value is Promise<unknown> = createTypeGuard<Promise<unknown>>('Promise');

const isHTMLInputElement: (value: unknown) => value is HTMLInputElement = createTypeGuard<HTMLInputElement>('HTMLInputElement');

const FUNCTION_FALLBACK_LABEL: string = '[function fallback]';

const CANCEL_DELAY: number = 1000;

const ESCAPE_MARK_KEY: string = 'web-launch-kit:escaped-at';

const DEFAULT_ESCAPE_COOLDOWN: number = 3000;

/* ----------------------------------------------------------------------------
 * Module state
 * ---------------------------------------------------------------------------- */

let CLEANUP_INPUT_ELEMENT: null | (() => void) = null;

let DEBUG: boolean = false;

let APP_IN_FLIGHT: Promise<AppOpenedBy> | null = null;

/* ----------------------------------------------------------------------------
 * Functions
 * ---------------------------------------------------------------------------- */

function createTypeGuard<T>(tag: string): (value: unknown) => value is T {
    return function (value: unknown): value is T {
        return Object.prototype.toString.call(value) === '[object ' + tag + ']';
    }
}

function isHTMLInputElementLike(value: unknown): value is HTMLInputElement {
    if (isHTMLInputElement(value)) return true;

    // IE <= 8 reports DOM elements as '[object Object]'; detect structurally via nodeType 1 + tagName instead
    const maybe: HTMLInputElement = value as HTMLInputElement;

    return typeof maybe === 'object'
        && maybe !== null
        && maybe.nodeType === 1
        && typeof maybe.tagName === 'string'
        && maybe.tagName.toUpperCase() === 'INPUT';
}

function getDefaultTimeout(): number {
    switch (PlatformKit.os.name) {
        case 'android':
            return ANDROID_DEFAULT_TIMEOUT;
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
        // ES5 or Browsers in the ES5~ES6 transition period
        fake = (GLOBAL.document as Document).createEvent('MouseEvents');

        fake.initMouseEvent('click', true, true, view, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
    }

    element.dispatchEvent(fake);
}

function hasFocus(document: Document): boolean {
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

// `''` is a version the environment does not tell (an iPad app's web view): taken for a current one.
function isOlder(version: string, than: string): boolean {
    return version !== '' && PlatformKit.compareVersion(version, than) < 0;
}

function resolveFocusEventConfig(): FocusEventConfig {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;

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
// URL parsers skip control characters and spaces before and inside the scheme, so they are dropped first.
function isScriptURL(url: string): boolean {
    const target: string = url.replace(/[\u0000-\u0020]+/g, '');

    if (!/^intent:/i.test(target)) return SCRIPT_URL_PATTERN.test(target);

    // Android opens the decoded `scheme=` + ':' + what follows `intent:`, or what follows alone without one.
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

function openURL(tried: number, url: string, timeout: number, behaviour: OpenURLBehaviour = {}): Promise<void> {
    if (isScriptURL(url)) return Promise.reject();

    const nudge: boolean = behaviour.nudge !== false;
    const unverified: boolean = behaviour.unverified === true;
    const anchor_: boolean = behaviour.anchor === true;
    const config: FocusEventConfig = resolveFocusEventConfig();
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;
    let anchor: HTMLAnchorElement | undefined = undefined;
    let iframe: HTMLIFrameElement | undefined = undefined;

    function open(): void {
        if (typeof GLOBAL.cordova !== 'undefined' && GLOBAL.cordova !== null) {
            if (typeof GLOBAL.cordova.InAppBrowser !== 'undefined') {
                // required `cordova plugin add cordova-plugin-inappbrowser`
                GLOBAL.cordova.InAppBrowser.open(url, '_system');
            } else if (typeof GLOBAL.open === 'function') {
                GLOBAL.open(url, '_system');
            }

            return;
        }

        // A top-level navigation is the most permissive route the engine offers:
        // the anchor and iframe routes are the ones refused without a gesture.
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

        // The nudge iframe exists to poke custom schemes on engines that ignore a location
        // change; a page navigation needs none, and would fetch the same URL twice.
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
        // Opt-in only. Calling a launch method from the DevTools console leaves the page without focus or user activation, and neither can be restored programmatically — pausing here lets the developer hand both back by pressing resume.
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
 * `sessionStorage` reaches back to IE8, but reading it throws outright under
 * some privacy settings and sandboxed frames, so every access is guarded and a
 * refusal simply means the cooldown is unavailable.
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
 * engine positively saying no gesture has been spent, is refused — which is the
 * shape of a page that escaped, landed back on itself, and is escaping again on
 * its own. A reader who presses something carries a transient activation and is
 * never in this branch.
 *
 * `reloads` marks a route that always loads this page again (LINE). There an engine
 * that does not report activation is refused too: a loop is likelier than a reader.
 */
function isEscapeLooping(url: string, cooldown: number, reloads: boolean): boolean {
    if (cooldown <= 0) return false;
    if (typeof NAVIGATOR === 'undefined') return false;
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

    // iOS opens the app for a link activation, not for a script assigning
    // location, and nudging an https URL in an iframe only fetches it again.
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
                    const returned: any = url();

                    if (typeof returned === 'undefined' || returned === null || typeof returned.then !== 'function') return resolve(by);

                    return void returned.then(function (): void {
                        resolve(by);
                    }, function (): void {
                        step(index + 1);
                    });
                } catch (_: unknown) {
                    return step(index + 1);
                }
            }

            openURL(index, url, timeout, candidateBehaviour(by, url))
                .then(function (): void {
                    resolve(by);
                })
                .catch(function (): void {
                    step(index + 1);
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

// getInstalledRelatedApps answers in single-digit milliseconds when it works;
// the cap only exists so a browser that never settles cannot stall the launch.
const DETECT_INSTALLED_DEADLINE: number = 200;

/**
 * The synchronous pre-gate: everything that makes the async ask pointless is
 * known without leaving the call stack, so a page with no manifest (or a
 * browser with no API) never spends a tick on it. `packageName` is the resolved
 * one, so a package named only in an explicit `intent` is asked about too.
 */
function detectablePackage(options: AppOpenOptions, packageName: string | undefined): string | null {
    if (options.detectInstalled === 'off') return null;
    if (PlatformKit.os.name !== 'android') return null;
    if (typeof packageName === 'undefined') return null;
    if (typeof NAVIGATOR === 'undefined' || typeof (NAVIGATOR as any).getInstalledRelatedApps !== 'function') return null;

    const doc: Document | undefined = GLOBAL.document as Document | undefined;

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
            (NAVIGATOR as any).getInstalledRelatedApps().then(function (apps: any): void {
                clearTimeout(timer);

                if (!apps || typeof apps.length !== 'number') return settle('unknown');

                for (let i: number = 0; i < apps.length; i++) {
                    if (apps[i] && apps[i].platform === 'play' && apps[i].id === packageName) return settle('installed');
                }

                // Empty means "no mutually-declared installed app" — absent
                // only for a caller who vouched for the mutual declaration.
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

    // Linux (ChromeOS, Tizen, webOS, …) has no store or app option of its own, as web-platform-kit 0.0.5 had no 'linux'.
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
            // Chrome and Firefox open Google Play for a missing `package=`, before a function fallback can run and
            // with every store switched off: the package is named only where that, or an http(s) fallback, is the wish.
            // The fallback is the https Play page: Chrome drops any other scheme and opens the Play app from this one, query included.
            // https://source.chromium.org/chromium/chromium/src/+/main:components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java
            if (allowIntent && typeof scheme !== 'undefined' && typeof intent === 'undefined') {
                if (typeof fallback === 'string' && isWebURL(fallback)) intent = createIntentURL(scheme, packageName, fallback);
                else if (typeof packageName !== 'undefined' && typeof fallback === 'undefined' && (allowAppStore || allowWebStore)) intent = createIntentURL(scheme, packageName, createWebStoreURL(packageName, os, language, country, storeParams));
                else intent = createIntentURL(scheme);
            }

            if (typeof timeout === 'undefined') timeout = ANDROID_DEFAULT_TIMEOUT;

            if (allowIntent && typeof intent !== 'undefined' && canOpenIntent()) resolved.push(['intent', intent]);
            if (typeof scheme !== 'undefined' && allowScheme) resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof packageName !== 'undefined') {
                if (allowAppStore && allowScheme) resolved.push(['store', createAppStoreURL(packageName, os, storeParams)]);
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

function canOpenIntent(): boolean {
    if (PlatformKit.os.name !== 'android') return false;

    const browser: Browsers = PlatformKit.browser.name;
    const version: string = PlatformKit.browser.version;

    // Browser:     Samsung Internet
    // Version:     17.0.1.69 ≤ v < 17.0.7.34
    // Bug:         An `intent://` launch leaves a new empty tab behind; reported on 17.0.1.69, not on 16 and below.
    // Rationale:   The thread reports 17.0.4.3 fixed it; the upper bound is native-fn's, which cites no source beyond this thread.
    // Sources:     https://web.archive.org/web/20221003115030/https://forum.developer.samsung.com/t/chrome-intent-scheme/20237
    if (browser === 'samsung' && PlatformKit.compareVersion(version, '17.0.1.69') >= 0 && PlatformKit.compareVersion(version, '17.0.7.34') < 0) return false;

    // Browser:     Firefox
    // Version:     v < 41.0
    // Bug:         `intent://` links cannot launch apps because Intent URI handling is not implemented yet.
    // Rationale:   The Firefox for Android 41.0 release notes list “Open Android applications from a webpage via Intent URIs” as a new feature, implying earlier versions did not support it.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=851693
    if (browser === 'firefox' && isOlder(version, '41.0')) return false;

    // Browser:     Firefox
    // Version:     59.0 ≤ v < 68.11.0
    // Bug:         When an `intent://` URL contains a `package` parameter, Firefox may incorrectly redirect to the Play Store (or fail to launch the installed app) even if the app is already installed.
    // Rationale:   Bugzilla bug 851693 comments report a regression in the 59.x range where a `package` parameter causes Play Store redirection; no explicit fix is documented for 58–68 Fennec, and 68.11.0 is announced as the final Fennec release, so we conservatively assume the entire 58–68.10.* range is impacted.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1453784
    if (browser === 'firefox' && PlatformKit.compareVersion(version, '59.0') >= 0 && PlatformKit.compareVersion(version, '68.11.0') < 0) return false;

    // Browser:     Firefox
    // Version:     80.0 ≤ v < 82.0
    // Bug:         Index links / `intent://` URLs may open the Play Store instead of the already-installed target app when loaded inside Firefox for Android (Fenix).
    // Rationale:   GitHub issue mozilla-mobile/fenix#12746 and related Support threads describe installed apps being ignored and links going to Play Store starting from 79; follow-up comments indicate fixes landing and QA verification around 81–82.
    // Sources:     https://github.com/mozilla-mobile/fenix/issues/12746
    if (browser === 'firefox' && PlatformKit.compareVersion(version, '80.0') >= 0 && PlatformKit.compareVersion(version, '82.0') < 0) return false;

    // Browser:     Firefox
    // Version:     96.0 ≤ v < 107.0
    // Bug:         `S.browser_fallback_url` is always followed even when the target app is installed and should handle the intent, causing the fallback URL to load unnecessarily and potentially leaking SameSite=Strict cookies across contexts.
    // Rationale:   Fenix issue #23397 reports `S.browser_fallback_url` always being executed in 96.2.0, and CVE-2022-45413 documents the SameSite cookie leak for Firefox for Android versions prior to 107, so we treat 96–106.* as affected.
    // Sources:     https://github.com/mozilla-mobile/fenix/issues/23397
    if (browser === 'firefox' && PlatformKit.compareVersion(version, '96.0') >= 0 && PlatformKit.compareVersion(version, '107.0') < 0) return false;

    // Browser:     Opera
    // Version:     v < 14.0
    // Bug:         Presto-based Opera for Android does not reliably support Chrome-style `intent://` links for launching installed apps.
    // Rationale:   Opera switched from Presto to Chromium around Opera 14; prior to this, its engine did not fully implement Chrome-specific Android Intent URI semantics.
    // Sources:     https://forums.opera.com/topic/11318
    if (browser === 'opera' && isOlder(version, '14.0')) return false;

    // Browser:     WeChat / QQ / Qzone / Baidu / Weibo (Android in-app browsers)
    // Bug:         `intent://` has no chance to launch in these webviews; the Weibo partner whitelist covers scheme / universal link only, not intent.
    // Rationale:   See isFullyBlockedInAppBrowser and isPartnerAppOnly — the single sources of truth for these environments.
    // Sources:     https://www.redream.cn/2023/11/29/h5%E5%94%A4%E8%B5%B7app/
    if (isFullyBlockedInAppBrowser() || isPartnerAppOnly()) return false;

    // Browser:     Facebook / Instagram / TikTok in-app browsers
    // Version:
    // Bug:         `intent://` links are blocked; evidence is intent-specific, so custom schemes are NOT gated by this check.
    // Rationale:   WeChat was moved to isFullyBlockedInAppBrowser (full block: scheme + intent + market) and removed from this tail to keep a single source of truth.
    // Sources:     https://developers.facebook.com/community/threads/470205278761649
    return !(/(?:fban\/fbios|fb_iab\/fb4a)(?!.+fbav)|;fbav\/[\w.]+;/i.test(PlatformKit.userAgent) || /instagram[\/ ][-\w.]+/i.test(PlatformKit.userAgent) || /musical_ly(?:.+app_?version\/|_)[\w.]+/i.test(PlatformKit.userAgent) || /ultralite app_version\/[\w.]+/i.test(PlatformKit.userAgent));
}

function canOpenUniversal(assumeAllowedInApp: boolean = false): boolean {
    if (PlatformKit.os.name !== 'ios' || isOlder(PlatformKit.os.version, '9.0')) return false;

    // Partner-gated environments (Weibo): bypassable only by declared partnership; hard blocks below are never bypassed
    if (isPartnerAppOnly() && !assumeAllowedInApp) return false;

    const userAgent: string = PlatformKit.userAgent;

    // Browser:     WeChat (iOS in-app browser)
    // Version:     v < 7.0.5
    // Bug:         Universal Links inside the WeChat webview do not launch third-party apps; 7.0.5 lifted the restriction.
    // Rationale:   Originally observed by callapp-lib (2019); re-confirmed by 2023 field reports stating Safari supports UL,
    //              WeChat supports it from 7.0.5, while UC/QQ browsers still do not. Note that a Universal Link only triggers
    //              when it is cross-domain relative to the current page — same-domain links are treated as in-page navigation by iOS.
    // Sources:     https://www.redream.cn/2023/11/29/h5%E5%94%A4%E8%B5%B7app/
    const wechat: RegExpMatchArray | null = userAgent.match(/micromessenger\/(\d+(?:\.\d+)*)/i);

    if (wechat !== null && PlatformKit.compareVersion(wechat[1], '7.0.5') < 0) return false;

    // Browser:     QQ (iOS) / QQBrowser / UC Browser
    // Version:
    // Bug:         Universal Links navigate to the fallback website instead of launching the target app.
    // Rationale:   QQ app blocked UL since 2018-12-23 and QQBrowser since 2019-05-01 (callapp-lib field notes); UC and QQ browsers are still reported as unsupported as of 2023.
    // Sources:     https://www.redream.cn/2023/11/29/h5%E5%94%A4%E8%B5%B7app/
    if (/ qq\/[\d.]+/i.test(userAgent) || /m?qqbrowser\/[\d.]+/i.test(userAgent) || /ucbrowser\/[\d.]+/i.test(userAgent)) return false;

    // Browser:     Qzone (iOS in-app browser)
    // Version:
    // Bug:         Universal Links are blocked; no partner escape hatch is known (unlike Weibo — see isPartnerAppOnly).
    // Rationale:   Based on callapp-lib observations (2019); no independent re-verification found after 2019, so we conservatively keep it blocked.
    // Sources:     https://github.com/suanmei/callapp-lib/blob/master/src/index.ts
    return !/qzone\/.*_qz_[\d.]+/i.test(userAgent);
}

function canOpenScheme(assumeAllowedInApp: boolean = false): boolean {
    const os: OS = PlatformKit.os.name;

    if (os === 'android') return !isFullyBlockedInAppBrowser() && (!isPartnerAppOnly() || assumeAllowedInApp);
    if (os === 'ios') return !/micromessenger\/[\w.]+/i.test(PlatformKit.userAgent) && (!isPartnerAppOnly() || assumeAllowedInApp);

    // No in-app scheme blocklist evidence on windows / macos
    return true;
}

function isFullyBlockedInAppBrowser(): boolean {
    // Android-only judgment: on iOS, WeChat >= 7.0.5 allows Universal Links (see canOpenUniversal)
    if (PlatformKit.os.name !== 'android') return false;

    const userAgent: string = PlatformKit.userAgent;

    // Browser:     WeChat / QQ / Qzone / Baidu (Android in-app browsers)
    // Bug:         Custom schemes, intent:// and market:// are all blocked (whitelist-only webviews), so every non-https candidate burns its timeout without any chance of launching.
    // Rationale:   callapp-lib routes these environments straight to the fallback URL on Android; 2023 field reports confirm all Android launch methods remain banned inside WeChat. Weibo is partner-gated rather than fully blocked — see isPartnerAppOnly.
    // Sources:     https://www.redream.cn/2023/11/29/h5%E5%94%A4%E8%B5%B7app/
    return /micromessenger\/[\w.]+/i.test(userAgent) || / qq\/[\d.]+/i.test(userAgent) || /qzone\/.*_qz_[\d.]+/i.test(userAgent) || /baiduboxapp\/[\d.]+/i.test(userAgent);
}

function isPartnerAppOnly(): boolean {
    // Browser:     Weibo (iOS & Android in-app browser)
    // Version:
    // Bug:         Launches are whitelist-gated: only apps registered as Weibo partners can open via scheme / universal link; non-partner apps are routed straight to the store (iOS) or fallback (Android).
    // Rationale:   callapp-lib models this as the `isSupportWeibo` opt-in — `Browser.isWeibo && !isSupportWeibo` appears in both its iOS and Android branches, and Weibo is the only environment given a partner escape hatch there. Partnership cannot be detected at runtime; callers declare it via AppInfo.assumeAllowedInApp.
    // Sources:     https://github.com/suanmei/callapp-lib/blob/master/src/index.ts
    return /weibo.*weibo__[\d.]+/i.test(PlatformKit.userAgent);
}

function canOpenXSafari(): boolean {
    if (PlatformKit.os.name !== 'ios') return false;

    const version: string = PlatformKit.os.version;

    // Browser:     iOS webviews (WKWebView-based in-app browsers)
    // Version:     v < 15.0, 16.0 ≤ v < 17.0
    // Bug:         `x-safari-https://` is an undocumented Safari scheme; iOS 16 ignores it and no evidence of support exists below 15, so the navigation would burn its timeout without any chance of escaping.
    // Rationale:   The scheme was macOS-only until Safari picked it up on iOS; a June 2024 field retest confirms it opens Safari on iOS 15 / 17 / 18 while reporting the iOS 16 gap explicitly, so both the known-broken and the untested ranges are excluded.
    // Sources:     https://christiantietze.de/posts/2023/05/safari-for-mac-url-scheme/
    if (isOlder(version, '15.0')) return false;
    if (PlatformKit.compareVersion(version, '16.0') >= 0 && isOlder(version, '17.0')) return false;

    // Browser:     Facebook / Instagram (iOS in-app browsers)
    // Version:
    // Bug:         `x-safari-https://` navigations are intercepted and silently dropped — no error, no fallback — so the attempt only burns its timeout.
    // Rationale:   Field reports through 2025–2026 confirm Meta blocks the scheme (browser piggyback schemes like `googlechromes://` still prompt, so the block is scheme-specific); no version lifting it is known, so both apps stay excluded.
    // Sources:     https://github.com/shalanah/inapp-debugger/issues/16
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

    // KakaoTalk and LINE ship dedicated escape routes that work on both Android and iOS
    if (inAppBrowser === 'kakaotalk' || inAppBrowser === 'line') return true;

    if (PlatformKit.os.name === 'android') return canOpenIntent();
    if (PlatformKit.os.name === 'ios') return canOpenXSafari();

    // No known escape route for windows / macos webviews
    return false;
}

// `ms-settings:` needs Windows 10. `PlatformKit.os.version` mixes marketing names with
// numbers, and `compareVersion` cannot rank the names — `'95'` and `'98'` parse as numbers
// larger than 10, while `'XP'` and `'NT 4.0'` parse as NaN. Both would otherwise pass.
function canOpenWindowsSetting(version: string): boolean {
    if (version.length === 0) return false;

    // Non-numeric marketing names — XP, Vista, ME, RT, NT x.x, server 20xx — all predate 10
    if (/^\d/.test(version) === false) return false;

    // Numeric names that are not kernel versions
    if (version === '95' || version === '98' || version === '2000') return false;

    return PlatformKit.compareVersion(version, '10') >= 0;
}

function canOpenSetting(): boolean {
    const os: OS = PlatformKit.os.name;
    const version: string = PlatformKit.os.version;

    return !(
        os === 'unknown'
        || os === 'linux'
        || (os === 'android' && !canOpenIntent())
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
            return appendStoreParams('market://details?id=' + id, storeParams);
        case 'ios':
            return appendStoreParams('itms-apps://itunes.apple.com/app/id' + id + '?mt=8', storeParams);
        case 'windows':
            return appendStoreParams('ms-windows-store://pdp/?ProductId=' + id, storeParams);
        case 'macos':
            return appendStoreParams('macappstore://itunes.apple.com/app/id' + id + '?mt=12', storeParams);
        default:
            return os satisfies never;
    }
}

function createWebStoreURL(id: string, os: Exclude<OS, 'unknown' | 'linux'>, language?: string, country?: string, storeParams?: Record<string, string>): string {
    const resolved: string | undefined = resolveRegion(language, country);
    const countryPath: string = typeof resolved !== 'undefined' ? resolved.toLowerCase() + '/' : '';
    let url: string;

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
        // eslint-disable-next-line no-prototype-builtins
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

// The page LINE reloads carries the parameter: without it, both loads are the same URL.
function stripLineParameter(url: string): string {
    const index: number = url.indexOf('#');
    const base: string = index === -1 ? url : url.substring(0, index);
    const hash: string = index === -1 ? '' : url.substring(index);

    return base.replace(/([?&])openExternalBrowser=1(?=&|$)/g, '$1').replace(/\?&+/, '?').replace(/&&+/g, '&').replace(/[?&]$/, '') + hash;
}

function createEscapeWebviewDoor(url: string): EscapeWebviewDoor | undefined {
    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    // KakaoTalk hands the URL to the system default browser via its own scheme
    // https://burndogfather.com/271
    if (inAppBrowser === 'kakaotalk') return {route: 'kakaotalk', url: 'kakaotalk://web/openExternal?url=' + escapeURIComponentString(url), observable: true};

    // LINE documents the `openExternalBrowser=1` query parameter for this exact purpose
    // https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#opening-url-in-external-browser
    // The page navigates to itself either way, so an app that ignores the hint
    // is indistinguishable from one that honours it: issued, never confirmed.
    if (inAppBrowser === 'line') return {route: 'line', url: appendURLParameter(stripLineParameter(url), 'openExternalBrowser=1'), observable: false};

    // Chrome is pinned because a bare VIEW intent can resolve right back into the
    // hosting app. No `S.browser_fallback_url`: the only URL there is to fall back
    // to is this very page, and a webview that cannot open the intent would then
    // reload it and escape again, without end.
    if (PlatformKit.os.name === 'android' && canOpenIntent()) return {route: 'intent', url: createIntentURL(url, 'com.android.chrome'), observable: true};

    // `x-safari-` prefixes the whole http(s) URL and always opens Safari — see canOpenXSafari for the version gate
    if (PlatformKit.os.name === 'ios' && canOpenXSafari()) return {route: 'x-safari', url: 'x-safari-' + url, observable: true};

    return undefined;
}

// `encodeURIComponent` throws on half a surrogate pair (a text cut inside an emoji): it becomes U+FFFD, as in `toWellFormed()`.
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

// An extension (`ext. 12`, `x12`, `;ext=12`, `내선 12`) goes after a pause (`,`): dialers do not read RFC 3966's `;ext=`. `#` would start the URL's fragment.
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
    return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined' && NAVIGATOR.userActivation.isActive;
}

/**
 * Whether this document has ever been activated — including the activation a
 * link click hands down to the page it opens, which is what separates "the
 * reader tapped a link to get here" from "the reader typed the address". The
 * engine's external-protocol gate reads the same state.
 *
 * @remarks
 * A hint for choosing the route, never a verdict on whether to try: a
 * top-level navigation to a scheme reaches the OS with no activation at all.
 * Deliberately not polyfilled either — watching for clicks in this document
 * cannot see an activation inherited from the navigation, so a hand-rolled flag
 * would report `false` for the very case this exists to catch.
 */
function isUserActivationSticky(): boolean {
    return typeof NAVIGATOR !== 'undefined'
        && typeof NAVIGATOR.userActivation !== 'undefined'
        && typeof NAVIGATOR.userActivation.hasBeenActive !== 'undefined'
        && NAVIGATOR.userActivation.hasBeenActive;
}

// The File System Access API throws in a cross-origin frame, where `<input type="file">` works.
function isCrossOriginFrame(): boolean {
    return typeof GLOBAL.top !== 'undefined' && GLOBAL.top !== null && GLOBAL.top !== GLOBAL.window && getTopmostWindow() !== GLOBAL.top;
}

// The API's rule for a suffix; anything else makes it throw.
function isPickerAccept(accepts: string[]): boolean {
    for (let i: number = 0; i < accepts.length; i++) {
        if (!/^(?:\.[a-z\d+.]{0,14}[a-z\d+]|[^\s\/;,]+\/[^\s\/;,]+)$/i.test(accepts[i])) return false;
    }

    return true;
}

function canShowDirectoryPicker(): boolean {
    return typeof GLOBAL.showDirectoryPicker === 'function' && !isCrossOriginFrame();
}

function canShowOpenFilePicker(): boolean {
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

// `oncancel` alone says nothing: `<dialog>` brought it (Chrome 37, Safari 15.4) long before file inputs fired it
// (Chrome 113, Firefox 91, Safari 16.4). Safari 16.4 also brought `navigator.userActivation`.
function hasInputCancelEvent(): boolean {
    const engine: string = PlatformKit.engine.name;

    if (engine === 'blink') return !isOlder(PlatformKit.engine.version, '113');
    if (engine === 'gecko') return !isOlder(PlatformKit.engine.version, '91');
    if (engine === 'webKit') return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined';

    return false;
}

// These files reach the input well after the page has its focus back, so a focus without files is not a cancel:
// a folder is still read and, in Chrome and Firefox, confirmed by the user; and Safari on macOS converts an
// HEIC photo first when `accept` names an image type (`image/*` names none).
function canArriveLate(input: HTMLInputElement): boolean {
    if (input.webkitdirectory) return true;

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

        module.onchange = function (): void {
            done(true);
        };

        if (CLEANUP_INPUT_ELEMENT !== null) CLEANUP_INPUT_ELEMENT();

        module.oncancel = function (): void {
            done(false);
        };

        if (!hasInputCancelEvent()) {
            module.onclick = function (): void {
                if (!canArriveLate(module)) {
                    if (focusBinding.configured) EventKit.add(focusBinding.target, focusBinding.type, onfocus);
                    if (visibilityBinding.configured) EventKit.add(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                }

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

        get canOpenSetting(): boolean {
            return canOpenSetting();
        },

        get canEscapeWebview(): boolean {
            return canEscapeWebview();
        },

        get userActivation(): UserActivationState {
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
                    // their timeout, and open the store now.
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
            // iOS < 7 needs ';body=', iOS 7 cannot prefill body at all, iOS 8+ needs '&body=', everything else follows RFC 5724 '?body='
            // https://weblog.west-wind.com/posts/2013/Oct/09/Prefilling-an-SMS-on-Mobile-Devices-with-the-sms-Uri-Scheme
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
                // `geo:` has no standard form for a route: a route opens the Google Maps URL alone.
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

    setting(type: SettingType = SettingType.General): Promise<void> {
        const os: OS = PlatformKit.os.name;
        const version: string = PlatformKit.os.version;
        const urls: string[] = [];

        if (!Object.prototype.hasOwnProperty.call(SETTING_URL.android, type)) return Promise.reject(new Error('Unknown settings pane: "' + type + '". Use a SettingType value.'));
        if (!canOpenSetting()) return Promise.reject(new Error('Opening system settings is not supported on this platform. (userAgent: "' + PlatformKit.userAgent + '")'));

        switch (os) {
            case 'android':
                // https://developer.android.com/reference/android/provider/Settings
                if (
                    (type === 'accessibility' && isOlder(version, '2.0'))    // API 5
                    || (type === 'battery' && isOlder(version, '5.1'))       // API 22
                    || (type === 'accounts' && isOlder(version, '1.5'))      // API 3
                    || (type === 'storage' && isOlder(version, '1.5'))       // API 3
                    || type === 'general'
                ) {
                    urls.push(SETTING_URL.android.general);
                    break;
                }

                urls.push(SETTING_URL.android[type]);
                urls.push(SETTING_URL.android.general);
                break;
            case 'windows':
                urls.push(SETTING_URL.windows[type]);
                break;
            case 'macos':
                // https://www.apple.com/uk/newsroom/2018/06/apple-introduces-macos-mojave/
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

        return openURL(0, door.url, getDefaultTimeout(), {nudge: door.observable, unverified: !door.observable})
            .then(function (): EscapeWebviewResult {
                return result;
            }, function (): never {
                // openURL rejects bare, leaving the caller with `undefined`.
                throw createLaunchError('escape-failed', 'The escape was issued and the page never left. (route: "' + door.route + '", url: "' + door.url + '")', []);
            });
    },
}

export default LaunchKit;
