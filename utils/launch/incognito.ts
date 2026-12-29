import PlatformKit from "web-platform-kit";
import {getGlobal, GlobalLike, NavigatorLike} from "../common/get-global";
import {isCrossOriginFrame} from "../common/page";
import {isFirefoxAndroid, isOlder} from "../common/version";
import {isInWebview} from "./can-open";

const GLOBAL: GlobalLike = getGlobal();
const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

// Whether this is an incognito tab of Chrome or a private tab of Firefox. Asked only where one of the two functions below
// is `true`, and `false` until the browser answers.
export let INCOGNITO: boolean = false;

// Whether the next address would cover or close Chrome's "Leave Incognito mode?" prompt before the user answers it.
export function isIncognitoPromptLost(): boolean {
    const version: string = PlatformKit.browser.version;

    // Browser:     Every browser but Chrome (Android), and WebViews
    // Version:     All versions
    // Bug:         The versions below come from Chrome's source and do not hold for these.
    // Rationale:   No WebView follows an intent's fallback. Whale counts as Chrome (run), so do Yandex (asks nothing), Brave, Vivaldi.
    // Sources:     Own runs of 2026-12-23 and 2026-12-28
    if (PlatformKit.os.name !== 'android' || PlatformKit.browser.name !== 'chrome' || isInWebview()) return false;

    // Browser:     Chrome (Android)
    // Version:     44 ≤ v < 117 (44.0.2395.0 and 117.0.5890.0 in the source)
    // Bug:         The incognito prompt sends no `blur`, so the next address is fired too and, from 111, closes the prompt.
    // Rationale:   Declining opens the fallback from 44; from 117 the prompt takes the focus. Run on 43, 44, 78 to 117.
    // Sources:     https://chromium.googlesource.com/chromium/src/+/31be329e261b
    //              https://chromium.googlesource.com/chromium/src/+/b5256e2bc923
    if (isOlder(version, '44') || !isOlder(version, '117')) return false;

    // Browser:     Chrome (Android), a page in an iframe whose top page is of another origin
    // Version:     v < 111 (to 111.0.5537.0 in the source)
    // Bug:         An intent from such an iframe opens no web page fallback for a missing app, so the next address is needed.
    // Rationale:   From 111 the next address would close the prompt. Run on 110 and 111.
    // Sources:     https://chromium.googlesource.com/chromium/src/+/9655c8b26d71
    //              https://github.com/chromium/chromium/blob/111.0.5563.116/components/external_intents/android/java/src/org/chromium/components/external_intents/InterceptNavigationDelegateImpl.java#L345-L347
    return !(isCrossOriginFrame() && isOlder(version, '111'));
}

// Whether `market://`, fired after the address of an app, takes the place of Firefox's question for that app.
export function isPrivateQuestionLost(): boolean {
    // Browser:     Firefox (Android), private tabs
    // Version:     44 ≤ v < 111
    // Bug:         Firefox asks before it opens the app, and `market://` a second later makes that one for Google Play.
    // Rationale:   Up to 43 it does not ask, from 111 it drops an address that comes while it asks. Run on 58 to 111, not on 43, 44.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1173147
    //              https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L112-L118
    //              https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L60-L71
    return isFirefoxAndroid('44.0') && !isFirefoxAndroid('111.0');
}

export function readIncognito(): void {
    if (isPrivateQuestionLost()) return readPrivate();

    // Browser:     Chrome (Android)
    // Version:     44 ≤ v < 79 (115343360), 79 ≤ v < 117 (2000000000)
    // Bug:         No API is made to tell an incognito tab. Its sign is less storage, but a small data partition looks the same.
    // Rationale:   To 78 incognito gets 110 MiB at most, from 87 on 5–6.67% of the memory. A normal tab gets 60% of the disk from 79.
    // Sources:     https://github.com/chromium/chromium/blob/86.0.4240.281/storage/browser/quota/quota_settings.cc#L36-L61
    //              https://chromium.googlesource.com/chromium/src/+/1e9a49aa0ebe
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

function readPrivate(): void {
    // Browser:     Firefox (Android)
    // Version:     44 ≤ v < 111
    // Bug:         No API tells a private tab. Its sign is that IndexedDB refuses every request with `InvalidStateError`.
    // Rationale:   Read in each version 44–68 and 79–110. It works on http pages too, where no other sign was found from 79 on.
    //              Not from 115 on, which has IndexedDB in private tabs. With all cookies blocked every tab counts as normal.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_44_0b11_RELEASE/dom/indexedDB/ActorsParent.cpp#L19697-L19700
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_110_0_RELEASE/dom/indexedDB/ActorsParent.cpp#L15430-L15438
    try {
        if (typeof GLOBAL.indexedDB === 'undefined') return;

        // To delete a database that does not exist makes nothing; to open one would.
        const request: IDBOpenDBRequest = GLOBAL.indexedDB.deleteDatabase('web-launch-kit');

        request.onerror = function (event: Event): void {
            INCOGNITO = request.error !== null && request.error.name === 'InvalidStateError';
            // Else it reaches `window.onerror` of the page to 57.
            event.preventDefault();
        };
    } catch (_: unknown) {
    }
}
