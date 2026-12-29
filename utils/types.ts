import {SettingType} from "./setting/setting-urls";

export interface FileSystemDirectoryHandleLike extends FileSystemDirectoryHandle {
    values(): AsyncIterator<FileSystemHandle>;
}

export interface OpenFilePickerOptions {
    excludeAcceptAllOption?: boolean;
    id?: string;
    multiple?: boolean;
    startIn?: OpenPickerStartIn;
    types?: {
        description?: string;
        accept: Record<string, string[]>;
    }[];
}

export interface OpenDirectoryPickerOptions {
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

export interface AsyncIterator<T, TReturn = any, TNext = any> {
    next(...[value]: [] | [TNext]): Promise<IteratorResult<T, TReturn>>;

    return?(value?: TReturn | PromiseLike<TReturn>): Promise<IteratorResult<T, TReturn>>;

    throw?(e?: any): Promise<IteratorResult<T, TReturn>>;
}

export type IteratorResult<T, TReturn = any> = IteratorYieldResult<T> | IteratorReturnResult<TReturn>;

declare type URLCandidate = URL | string;

declare type URLCandidateOrFallback = URLCandidate | (() => any);

export declare type URLStringOrFallback = string | (() => any);

export declare type OpenPickerStartIn = 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';

export declare type AppOpenedBy = 'scheme' | 'universal' | 'intent' | 'fallback' | 'store';

export declare type LaunchErrorCode =
    'unsupported-os'
    | 'no-candidates'
    | 'all-failed'
    | 'not-in-webview'
    | 'not-a-web-url'
    | 'no-escape-route'
    // This tab escaped to the same URL moments ago and the browser reports no live tap, so escaping again could loop.
    | 'escape-cooldown'
    // The escape was issued and the page never left.
    | 'escape-failed';

/** Which route {@link LaunchKitInstance.escapeWebview} used. */
export declare type EscapeWebviewRoute = 'kakaotalk' | 'line' | 'weibo' | 'intent' | 'x-safari';

/**
 * The user activation that the browser reports for this document.
 *
 * - `active`: a gesture is live right now.
 * - `sticky`: no gesture is live, but there was one. From Chrome 142 a page reached from one of the same origin may
 *   report it before anyone touches it.
 * - `none`: neither. A launch is still tried, but the browser may refuse it or ask first.
 * - `unknown`: the browser does not report it. Versions: README, "Browser support".
 */
export declare type UserActivationState = 'active' | 'sticky' | 'none' | 'unknown';

export declare interface EscapeWebviewResult {
    readonly route: EscapeWebviewRoute;
    readonly url: string;
    /** Whether leaving was observed. `false` where the call does not wait for it: LINE, Weibo, and on Android Facebook, Messenger, Instagram and Threads, which ask the user first. */
    readonly verified: boolean;
}

export declare interface LaunchAttempt {
    readonly by: AppOpenedBy;
    readonly url: string;
    readonly index: number;
    readonly total: number;
    /**
     * `'api'`: the answer of getInstalledRelatedApps decided the candidates. `'timeout'`: the timeout judges.
     * Absent where detection never applied.
     */
    readonly detected?: 'api' | 'timeout';
}

export declare interface LaunchError extends Error {
    readonly code: LaunchErrorCode;
    readonly attempted: readonly LaunchAttempt[];
}

export interface EventConfig {
    target?: EventTarget;
    type?: string;
}

export interface FocusEventConfig {
    focus: EventConfig;
    blur: EventConfig;
    visibilitychange: EventConfig;
}

export interface IntentInfo {
    scheme?: string;
    packageName?: string;
    fallback?: string;
}

export declare interface AppInfo {
    scheme?: URLCandidate;
    /**
     * Tried after the app candidates and before the store. After an http(s) URL no store candidate follows.
     * A function is called and its promise waited for. If it throws or rejects, the store is next.
     */
    fallback?: URLCandidateOrFallback;
    timeout?: number;
    allowAppStore?: boolean;
    allowWebStore?: boolean;
    language?: string;
    country?: string;
    /**
     * Query parameters for every store URL, URL-encoded here. Firefox for Android differs: README, "Android intents".
     *
     * @example `{ referrer: 'atlas=abc.def' }` on Android, `{ cid: 'abc.def' }` on Windows.
     */
    storeParams?: Record<string, string>;
}

export declare interface AndroidAppInfo extends AppInfo {
    /**
     * The intent URL. In Firefox for Android from 79 an http(s) `S.browser_fallback_url` and its `package=` are taken out, and
     * that page runs as the `fallback` unless one is given. Exceptions: README, "Android intents".
     */
    intent?: URLCandidate;
    /**
     * The `intent://` built from `scheme` names the package only with an http(s) `fallback`, or without a `fallback` where a
     * store is allowed. Otherwise any app with that scheme can open. Firefox for Android differs: README, "Android intents".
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
     * Whether to ask `navigator.getInstalledRelatedApps()` first. Android only, and the page and the app have to name each
     * other: README, "Installed apps".
     *
     * - `'auto'` (default): an installed app drops the store candidates. An empty answer changes nothing.
     * - `'strict'`: an empty answer counts as not installed and drops the scheme and intent. It is always empty in incognito.
     * - `'off'`: never ask.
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
     * How long (ms) another escape from this tab to the same URL is refused, as a reopened page could escape again forever.
     * A call while a tap is active passes, in LINE and Weibo only if the browser reports user activation. `0` disables it.
     */
    cooldown?: number;
}

/** Environment checks and store id lookups. */
interface LaunchKitUtils {
    /**
     * Whether Android `intent://` links can launch apps here. `false` also in in-app browsers where an intent is reported or
     * taken not to launch: README, "Browser support".
     */
    get canOpenIntent(): boolean;

    /**
     * Whether iOS universal links are available here. `false` also in apps where they are reported or taken to be blocked:
     * README, "Browser support". Weibo's partner apps opt in per call with `IOSAppInfo.assumeAllowedInApp`.
     */
    get canOpenUniversal(): boolean;

    /**
     * Whether {@link LaunchKitInstance.setting} can open this pane here. None opens on iOS, on Linux and on Android below 13:
     * README, "System settings".
     *
     * Call it when the user taps. Chrome from 110 tells the Android version and the phone's model a moment after the page has
     * loaded (never on a plain http page, in "Desktop site" from Chrome 148 only), and until then this is `true` for every pane.
     */
    canOpenSetting(type: SettingType): boolean;

    /**
     * Whether {@link LaunchKitInstance.escapeWebview} has a route here: README, "Escaping in-app browsers".
     * On an `http:` page whose only route would be `x-safari` (iOS) this is `false`, although an `https:` `url` can still be
     * reopened.
     */
    get canEscapeWebview(): boolean;

    /** The user activation the browser reports, to choose between launching now and asking for a tap. */
    get userActivation(): UserActivationState;

    /** Looks up an App Store `trackId` by iOS/macOS bundle id, without blocking. `undefined` if not found or on a failure. */
    getTrackId(bundleId: string): Promise<string | undefined>;

    /**
     * Looks up a Microsoft Store `ProductId` by package family name, the same way as {@link getTrackId}.
     * The id is kept per market, so pass the same `language` and `country` as to `app()`.
     */
    getProductId(packageFamilyName: string, language?: string, country?: string): Promise<string | undefined>;
}

/**
 * Opens installed apps, communication apps, maps, a file picker and system settings, and leaves in-app browsers.
 *
 * Call the methods from a click or tap handler. A resolved route is not a confirmed launch.
 *
 * @example await LaunchKit.app({ios: {scheme: 'myapp://', bundleId: 'com.example.myapp', allowAppStore: true}})
 */
interface LaunchKitInstance {
    /** The package version. */
    readonly version: string;

    /** The settings panes, also exported by name as {@link SettingType}. */
    readonly SettingType: typeof SettingType;

    /**
     * Pauses on `debugger` before each attempt judged by app-switch detection. Defaults to `false`.
     * For calls from the DevTools console, where the page has no focus: resuming hands the focus back.
     */
    get debug(): boolean;

    set debug(value: boolean);

    /** Environment checks and store id lookups. */
    readonly utils: LaunchKitUtils;

    /**
     * Opens an app: tries the candidates of the current OS's block in order until one appears to launch it.
     *
     * While a call is pending, another one returns the same promise, except while a function `fallback` runs.
     * A missing `trackId` / `productId` is looked up with a blocking request if a store is allowed.
     * In incognito Chrome 44-116 on Android an `intent` with an http(s) fallback can be the only candidate, and `all-failed`
     * can come while Chrome's prompt is still open.
     *
     * @returns Rejects with a {@link LaunchError}: `unsupported-os`, `no-candidates` or `all-failed`.
     */
    app(options?: AppOpenOptions): Promise<AppOpenedBy>;

    /**
     * Opens the dialer with a `tel:` URL.
     *
     * @returns Rejects with a {@link LaunchError} `all-failed` when the page does not background in time.
     */
    telephone(options?: TelephoneOptions): Promise<void>;

    /**
     * Opens the SMS composer with an `sms:` URL. On iOS 7 the `body` is reported to be unreliable.
     *
     * @returns Rejects with a {@link LaunchError} `all-failed` when the page does not background in time.
     */
    message(options?: MessageOptions): Promise<void>;

    /**
     * Opens the mail composer with a `mailto:` URL.
     *
     * @returns Rejects with a {@link LaunchError} `all-failed` when the page does not background in time.
     */
    mail(options?: MailOptions): Promise<void>;

    /**
     * Opens a map at a `query`, a `coordinate` or a route (`directions`), and falls back to Google Maps on the web.
     * On Windows, and for a route on Android, the fallback alone opens. `label` is used on iOS and macOS only. `zoom` reaches the native apps only.
     *
     * @returns `'scheme'` or `'fallback'`. Rejects with a {@link LaunchError} `all-failed` when every candidate fails.
     *
     * @example await LaunchKit.map({coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15})
     */
    map(options?: MapOptions): Promise<AppOpenedBy>;

    /**
     * Opens a file picker and resolves with the chosen files, or with `[]` if the user cancels.
     * With `directory` it takes a folder and resolves every file under it, each with its `webkitRelativePath`.
     *
     * Call it while the user's click is being handled, else it rejects with a `SecurityError`, in some older browsers late
     * or never. Of several calls on one click some browsers give only the first a picker, and the others resolve
     * `[]`: README, "File picker".
     */
    filepicker(options?: FilepickerOptions): Promise<File[]>;

    /**
     * Opens a system settings pane. On some Android phones another screen may open instead: README, "System settings".
     *
     * <h4>Windows</h4>
     * <ul>
     *   <li><b>General</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the first page of Settings
     * </pre>
     *
     *   <li><b>Network</b></li>
     * <pre>
     *           ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈○                                ¹
     * ◀─────────┼─────────────────────────────▶
     *        10 1511                             Windows version
     * 1 - Refused
     * 2 - Opens the Network page
     * </pre>
     *
     *   <li><b>Network</b>: Firefox, Internet Explorer and http pages</li>
     * <pre>
     *           ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─○                                ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─┼─────────────────────────────▶
     *         10                                 Windows version
     *        10 1511
     * 1 - Refused
     * 2 - Opens only the first page of Settings
     * 3 - Opens the Network page
     * </pre>
     *
     *   <li><b>Display</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Display page
     * </pre>
     *
     *   <li><b>Appearance</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Colors page
     * </pre>
     *
     *   <li><b>Accessibility</b></li>
     * <pre>
     *                                 ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 11         Windows version
     * 1 - Refused
     * 2 - Opens the Accessibility page
     * </pre>
     *
     *   <li><b>Battery</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the power page: "Power & sleep" on 10, "Power &
     *     battery" on 11
     * </pre>
     *
     *   <li><b>Datetime</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Date & time page
     * </pre>
     *
     *   <li><b>Language</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Language page
     * </pre>
     *
     *   <li><b>Accounts</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Accounts page, on 10 1507 the one for the account
     *     picture
     * </pre>
     *
     *   <li><b>Storage</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *         10                                 Windows version
     * 1 - Refused
     * 2 - Opens the Storage page
     * </pre>
     * </ul>
     *
     * <h4>macOS</h4>
     * <ul>
     *   <li><b>General</b></li>
     * <pre>
     *                                 ●━━━━━━━▶  ³
     *         ●━━━━━━━━━━━━━━━━━━━━━━━○          ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────┼───────▶
     *       10.10                     13         macOS version
     * 1 - Refused
     * 2 - Opens the first page of System Preferences
     * 3 - Opens the General page
     * </pre>
     *
     *   <li><b>Network</b></li>
     * <pre>
     *         ●━━○                    ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────┼──┼────────────────────┼───────▶
     *       10.10                     13         macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Network page
     * </pre>
     *
     *   <li><b>Display</b></li>
     * <pre>
     *         ●━━○                    ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────┼──┼────────────────────┼───────▶
     *       10.10                     13         macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Display page
     * </pre>
     *
     *   <li><b>Appearance</b></li>
     * <pre>
     *                                 ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 13         macOS version
     * 1 - Refused
     * 2 - Opens the Appearance page
     * </pre>
     *
     *   <li><b>Accessibility</b></li>
     * <pre>
     *         ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼───────────────────────────────▶
     *       10.10                                macOS version
     * 1 - Refused
     * 2 - Opens the Accessibility page
     * </pre>
     *
     *   <li><b>Battery</b></li>
     * <pre>
     *                           ●─────○          ³
     *         ●━━○                    ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                ¹
     * ◀───────┼──┼──────────────┼─────┼───────▶
     *       10.10               11    13         macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Battery page, on 10.10 and on a desktop Mac
     *     "Energy Saver"
     * 3 - Opens the Battery page on a MacBook, only the first page on
     *     a desktop Mac
     * </pre>
     *
     *   <li><b>Datetime</b></li>
     * <pre>
     *         ●━━○                    ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────┼──┼────────────────────┼───────▶
     *       10.10                     13         macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Date & time page
     * </pre>
     *
     *   <li><b>Language</b></li>
     * <pre>
     *         ●━━○                 ●━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○             ¹
     * ◀───────┼──┼─────────────────┼──────────▶
     *       10.10                  12            macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Language page
     * </pre>
     *
     *   <li><b>Accounts</b></li>
     * <pre>
     *         ●━━○                    ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈○  ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────┼──┼────────────────────┼───────▶
     *       10.10                     13         macOS version
     *          10.11
     * 1 - Refused
     * 2 - Opens the Accounts page
     * </pre>
     *
     *   <li><b>Storage</b></li>
     * <pre>
     *                                 ●━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 13         macOS version
     * 1 - Refused
     * 2 - Opens the Storage page
     * </pre>
     * </ul>
     *
     * <h4>Android (Chrome on an https page)</h4>
     * <ul>
     *   <li><b>General</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the first page of Settings
     * </pre>
     *
     *   <li><b>General</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the first page of Settings
     * </pre>
     *
     *   <li><b>General</b>: OnePlus</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>General</b>: OnePlus, models for China</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>General</b>: Oppo</li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Android version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>General</b>: Oppo, models for China</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>General</b>: Realme</li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Android version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>General</b>: Vivo</li>
     * <pre>
     *                                 ●───────▶  ³
     *                           ●━━━━━○          ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                ¹
     * ◀─────────────────────────┼─────┼───────▶
     *                           16    17         Android version
     * 1 - Refused
     * 2 - Opens the first page of Settings
     * 3 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>General</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Network</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Wi-Fi page
     * </pre>
     *
     *   <li><b>Network</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Wi-Fi page
     * </pre>
     *
     *   <li><b>Network</b>: Tecno</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Not refused, but nothing opens and the call rejects
     * </pre>
     *
     *   <li><b>Network</b>: Infinix</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Not refused, but nothing opens and the call rejects
     * </pre>
     *
     *   <li><b>Network</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Display</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Display page
     * </pre>
     *
     *   <li><b>Display</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Display page
     * </pre>
     *
     *   <li><b>Display</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Appearance</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Display page
     * </pre>
     *
     *   <li><b>Appearance</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Display page
     * </pre>
     *
     *   <li><b>Appearance</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Accessibility</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Accessibility page
     * </pre>
     *
     *   <li><b>Accessibility</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Accessibility page
     * </pre>
     *
     *   <li><b>Accessibility</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Battery</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Battery saver page
     * </pre>
     *
     *   <li><b>Battery</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Battery saver page
     * </pre>
     *
     *   <li><b>Battery</b>: Oppo</li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ³
     *               ●─────○                      ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────┼───────────────────▶
     *               14    15                     Android version
     * 1 - Refused
     * 2 - Opens "Battery optimization"
     * 3 - Opens the Battery saver page
     * </pre>
     *
     *   <li><b>Battery</b>: Realme</li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ³
     *               ●─────○                      ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────┼───────────────────▶
     *               14    15                     Android version
     * 1 - Refused
     * 2 - Opens "Battery optimization"
     * 3 - Opens the Battery saver page
     * </pre>
     *
     *   <li><b>Battery</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Datetime</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Date & time page
     * </pre>
     *
     *   <li><b>Datetime</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Date & time page
     * </pre>
     *
     *   <li><b>Datetime</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Language</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Language page
     * </pre>
     *
     *   <li><b>Language</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Language page
     * </pre>
     *
     *   <li><b>Language</b>: Vivo</li>
     * <pre>
     *                                 ●───────▶  ³
     *               ●━━━━━━━━━━━○                ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○           ●┈┈┈┈┈○          ¹
     * ◀─────────────┼───────────┼─────┼───────▶
     *               14          16    17         Android version
     * 1 - Refused
     * 2 - Opens the Language page
     * 3 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Language</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Accounts</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Accounts page
     * </pre>
     *
     *   <li><b>Accounts</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Accounts page
     * </pre>
     *
     *   <li><b>Accounts</b>: Xiaomi, with Redmi and POCO</li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Android version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Accounts</b>: Lenovo</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Not refused, but nothing opens and the call rejects
     * </pre>
     *
     *   <li><b>Accounts</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Storage</b>: every phone not listed below</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens the Storage page
     * </pre>
     *
     *   <li><b>Storage</b>: Pixel</li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ³
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○                                  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         13    14                           Android version
     * 1 - Refused
     * 2 - Opens on builds from March 2023 on. Refused on a Pixel 4 and
     *     4 XL
     * 3 - Opens the Storage page
     * </pre>
     *
     *   <li><b>Storage</b>: OnePlus</li>
     * <pre>
     *                                 ●───────▶  ³
     *               ●─────────────────○          ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────┼───────▶
     *               14                17         Android version
     * 1 - Refused
     * 2 - Tries the Storage page, then "About device". Chrome 125 and
     *     later ask before the second one, and the call resolves while
     *     they ask
     * 3 - Tries the Storage page, then "About device". Not known
     *     whether they open
     * </pre>
     *
     *   <li><b>Storage</b>: OnePlus, models for China</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Tries the Storage page, then "About device". Not known
     *     whether they open
     * </pre>
     *
     *   <li><b>Storage</b>: Oppo</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Tries the Storage page, then "About device". Chrome 125 and
     *     later ask before the second one, and the call resolves while
     *     they ask
     * </pre>
     *
     *   <li><b>Storage</b>: Oppo, models for China</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Tries the Storage page, then "About device". Not known
     *     whether they open
     * </pre>
     *
     *   <li><b>Storage</b>: Realme</li>
     * <pre>
     *               ●─────────────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Tries the Storage page, then "About device". Chrome 125 and
     *     later ask before the second one, and the call resolves while
     *     they ask
     * </pre>
     *
     *   <li><b>Storage</b>: Vivo</li>
     * <pre>
     *                                 ●───────▶  ³
     *               ●━━━━━━━━━━━○                ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○           ●┈┈┈┈┈○          ¹
     * ◀─────────────┼───────────┼─────┼───────▶
     *               14          16    17         Android version
     * 1 - Refused
     * 2 - Opens the Storage page
     * 3 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Storage</b>: Honor</li>
     * <pre>
     *                                 ●───────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○          ¹
     * ◀───────────────────────────────┼───────▶
     *                                 17         Android version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     * </ul>
     *
     * <h4>Android (Chrome 110 and later on an http page)</h4>
     * <ul>
     *   <li><b>Every pane</b></li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀─────────────○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Not refused, but nothing opens (on a Pixel with 13 the
     *     builds from March 2023 on do open)
     * 2 - Opens. A pane that the maker has closed does not, and the
     *     call rejects
     * </pre>
     * </ul>
     *
     * <h4>Firefox on Android 14 and later</h4>
     * <ul>
     *   <li><b>Panes that the maker has not closed</b></li>
     * <pre>
     *         ●━━━━━○                            ²
     * ◀┈┈┈┈┈┈┈○     ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         61    79                           Firefox version
     * 1 - Refused
     * 2 - Opens
     * </pre>
     *
     *   <li><b>Panes that the maker has closed</b></li>
     * <pre>
     *         ●─────○                            ²
     * ◀┈┈┈┈┈┈┈○     ●┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────┼─────┼─────────────────────────▶
     *         61    79                           Firefox version
     * 1 - Refused
     * 2 - Not refused, but nothing opens and the call rejects
     * </pre>
     * </ul>
     *
     * <h4>In-app browsers and other browsers on Android 14 and later</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            KakaoTalk version
     * 1 - As Chrome, but "About device" opens without a question
     * </pre>
     *
     *   <li><b>KakaoTalk, panes that the maker has closed</b></li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens. Storage and Language on Vivo 16 are refused
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            LINE version
     * 1 - As Chrome, but "About device" opens without a question
     * </pre>
     *
     *   <li><b>NAVER</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            NAVER version
     * 1 - As Chrome, but "About device" opens without a question
     * </pre>
     *
     *   <li><b>Facebook</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    593                     Facebook version
     * 1 - Refused
     * 2 - Asks, then opens. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Messenger</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    560                     Messenger version
     * 1 - Refused
     * 2 - Asks, then opens. The call resolves while it asks. From 593
     *     where it calls itself Facebook
     * </pre>
     *
     *   <li><b>Instagram</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    461                     Instagram version
     * 1 - Refused
     * 2 - Asks, then opens. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Threads</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    434                     Threads version
     * 1 - Refused
     * 2 - Asks, then opens. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Baidu</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                   15.90                    Baidu version
     * 1 - Refused
     * 2 - Opens
     * </pre>
     *
     *   <li><b>UC Browser</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            UC Browser version
     * 1 - Asks, then opens. The call resolves while it asks
     * </pre>
     *
     *   <li><b>UC Browser, panes that the maker has closed</b></li>
     * <pre>
     *               ●━━━━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈○                            ¹
     * ◀─────────────┼─────────────────────────▶
     *               14                           Android version
     * 1 - Refused
     * 2 - Opens. Storage and Language on Vivo 16 are refused
     * </pre>
     *
     *   <li><b>QQ Browser</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            QQ Browser version
     * 1 - Asks, then opens. The call resolves while it asks
     * </pre>
     *
     *   <li><b>TikTok</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            TikTok version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>WeChat</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            WeChat version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>QQ</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            QQ version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Qzone</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Qzone version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Weibo</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Weibo version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>iOS</h4>
     * <ul>
     *   <li><b>Every pane</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>Linux</h4>
     * <ul>
     *   <li><b>Every pane</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Linux version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>ChromeOS</h4>
     * <ul>
     *   <li><b>Every pane</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            ChromeOS version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * @returns Rejects with an `Error` where {@link LaunchKitUtils.canOpenSetting} is `false`, and when no settings URL opens.
     * Where the browser asks the user first, it resolves while the question is still open: README, "System settings".
     */
    setting(type: SettingType): Promise<void>;

    /**
     * Reopens a URL (default: the current page) from an in-app browser in an external one. Check
     * {@link LaunchKitUtils.canEscapeWebview} first. Routes and limits: README, "Escaping in-app browsers".
     *
     * <h4>Android</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            KakaoTalk version
     * 1 - Opens an external browser
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            LINE version
     * 1 - Opens an external browser. The call resolves at once
     * </pre>
     *
     *   <li><b>LINE, on a LIFF page</b></li>
     * <pre>
     * ◀┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            LINE version
     * 1 - Opens nothing, and the page loads again. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>LINE, in an iframe of another origin</b></li>
     * <pre>
     * ◀┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            LINE version
     * 1 - Opens nothing, and the iframe loads again. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>LINE, the same URL again within the cooldown</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                     72                     Android WebView version
     * 1 - Refused, also after a new tap
     * 2 - Opens after a new tap. Refused without one
     * </pre>
     *
     *   <li><b>NAVER</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            NAVER version
     * 1 - Opens Chrome
     * </pre>
     *
     *   <li><b>Facebook</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    507                     Facebook version
     * 1 - Refused
     * 2 - Asks, then opens Chrome. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Messenger</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    507                     Messenger version
     * 1 - Refused
     * 2 - Asks, then opens Chrome. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Instagram</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    355                     Instagram version
     * 1 - Refused
     * 2 - Asks, then opens Chrome. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Threads</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                    381                     Threads version
     * 1 - Refused
     * 2 - Asks, then opens Chrome. The call resolves while it asks
     * </pre>
     *
     *   <li><b>Other apps of Meta</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Android version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>TikTok</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            TikTok version
     * 1 - Opens Chrome from a link in a chat or a search result. From
     *     a profile or a story nothing opens, and the call rejects
     *     after 2 s
     * </pre>
     *
     *   <li><b>TikTok Lite</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            TikTok Lite version
     * 1 - Opens Chrome, also from a link in a profile
     * </pre>
     *
     *   <li><b>WeChat</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            WeChat version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>WeCom</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            WeCom version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>QQ</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            QQ version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Qzone</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Qzone version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Baidu</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Baidu version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Weibo</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Weibo version
     * 1 - Opens an external browser, and may ask which one first. The
     *     call resolves while it asks
     * </pre>
     *
     *   <li><b>Weibo, in an iframe of another origin</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Weibo version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Weibo, the same URL again within the cooldown</b></li>
     * <pre>
     *                     ●━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                      ¹
     * ◀───────────────────┼───────────────────▶
     *                     72                     Android WebView version
     * 1 - Refused, also after a new tap
     * 2 - Opens after a new tap. Refused without one
     * </pre>
     *
     *   <li><b>UC Browser</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            UC Browser version
     * 1 - Asks, then opens Chrome. The call rejects where that takes
     *     longer than 1 s
     * </pre>
     *
     *   <li><b>QQ Browser</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            QQ Browser version
     * 1 - Asks, then opens Chrome. The call rejects where that takes
     *     longer than 1 s
     * </pre>
     *
     *   <li><b>Other in-app browsers</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Android version
     * 1 - Opens Chrome where the app lets the intent out. Else the
     *     call rejects after 1 s
     * </pre>
     * </ul>
     *
     * <h4>iOS</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Opens an external browser
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Opens an external browser. The call resolves at once
     * </pre>
     *
     *   <li><b>LINE, on a LIFF page</b></li>
     * <pre>
     * ◀┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅┅▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Opens nothing, and the page loads again. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>LINE, the same URL again within the cooldown</b></li>
     * <pre>
     *                  ●━━━━━━━━━━━━━━━━━━━━━━▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                         ¹
     * ◀────────────────┼──────────────────────▶
     *                 16.4                       iOS version
     * 1 - Refused, also after a new tap
     * 2 - Opens after a new tap. Refused without one
     * </pre>
     *
     *   <li><b>NAVER, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>NAVER, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Facebook</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Messenger</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Instagram</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Threads</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Other apps of Meta</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>X, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>X, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>TikTok, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>TikTok, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Snapchat, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Snapchat, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>WeChat</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>WeCom</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>QQ, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>QQ, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Qzone, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Qzone, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Baidu, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>Baidu, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Weibo</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>UC Browser, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>UC Browser, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>QQ Browser</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     *
     *   <li><b>Other in-app browsers, https URLs</b></li>
     * <pre>
     *                        ●────────────────▶  ²
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈○                   ¹
     * ◀──────────────────────┼────────────────▶
     *                       17.3                 iOS version
     * 1 - Refused
     * 2 - Opens Safari where the app lets the address out. Else the
     *     call rejects after 3 s
     * </pre>
     *
     *   <li><b>Other in-app browsers, http URLs</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            iOS version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>Windows</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Windows version
     * 1 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Windows version
     * 1 - Not refused. Not known whether it opens. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>Other in-app browsers</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Windows version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>macOS</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            macOS version
     * 1 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            macOS version
     * 1 - Not refused. Not known whether it opens. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>Other in-app browsers</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            macOS version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>Linux</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Linux version
     * 1 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Linux version
     * 1 - Not refused. Not known whether it opens. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>Other in-app browsers</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            Linux version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * <h4>ChromeOS</h4>
     * <ul>
     *   <li><b>KakaoTalk</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            ChromeOS version
     * 1 - Not refused. Not known whether it opens
     * </pre>
     *
     *   <li><b>LINE</b></li>
     * <pre>
     * ◀───────────────────────────────────────▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            ChromeOS version
     * 1 - Not refused. Not known whether it opens. The call resolves
     *     at once
     * </pre>
     *
     *   <li><b>Other in-app browsers</b></li>
     * <pre>
     * ◀┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈▶  ¹
     * ◀───────────────────────────────────────▶
     *                                            ChromeOS version
     * 1 - Refused
     * </pre>
     * </ul>
     *
     * @returns Rejects with a {@link LaunchError}: `not-in-webview`, `not-a-web-url`, `no-escape-route`, `escape-cooldown`
     * or `escape-failed`.
     */
    escapeWebview(options?: EscapeWebviewOptions): Promise<EscapeWebviewResult>;
}

export default LaunchKitInstance

export interface EventBinding {
    configured: boolean;
    target: EventTarget;
    type: string;
}

/** How a single candidate is fired. */
export interface OpenURLBehaviour {
    // Resolve once the navigation is issued: for a store or fallback page and an escape that is not observable, never for an app.
    unverified?: boolean;
    // Fire through an anchor click instead of `location.href`: see candidateBehaviour.
    anchor?: boolean;
}

// The `filepicker()` call that has the picker where only one opens at a time: see isFirstPickerOnly.
export interface Pick {
    event: Event | null | undefined;
    // When the call was made.
    at: number;
    // Whether it got a picker as far as the browser tells: see canPickerOpen.
    sure: boolean;
    // Whether it was made without a gesture of the user: see getBlockedSeconds.
    unlikely: boolean;
    // How often a picker has taken the mouse, the focus or a key from the page since then, counted only where isPickerFocusSilent is `true`.
    left: number;
    // Whether the user has pressed the mouse or a key on the page since then, so the picker is closed. Kept where `left` is.
    touched: boolean;
    // Each ends a call that waits for this one, with an error if this one got no picker either.
    waiting: ((error?: Error) => void)[];
}

// A call of `app()` that has not settled yet.
export interface AppRun {
    promise: Promise<AppOpenedBy>;
    // Whether the page's own function `fallback` runs right now.
    fallback: boolean;
    // The event that the page was handling when that function was called.
    event: Event | null | undefined;
    // Whether another launch or a function `fallback` set it off.
    chained: boolean;
}

// A launch that fires a candidate right now.
export interface Launching {
    promise: Promise<AppOpenedBy>;
    // The call of `app()` that it belongs to, if any.
    run: AppRun | undefined;
    chained: boolean;
    // Each settles a call that the page made while it handled the kit's click.
    joined: (() => void)[];
    // Whether the page has cancelled that click after the call.
    cancelled: boolean;
}

export interface EscapeWebviewDoor {
    route: EscapeWebviewRoute;
    url: string;
    // Whether leaving can be told from staying: not where the door navigates this page to an http(s) URL or the app asks first.
    observable: boolean;
    // Whether the door navigates this page itself, so it may load again and escape again.
    reloads: boolean;
}
