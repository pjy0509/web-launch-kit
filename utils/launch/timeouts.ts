import PlatformKit from "web-platform-kit";
import {isTikTokAndroid} from "../common/in-app-browser";
import {isFirefoxAndroid} from "../common/version";

// Browser:     All browsers on Android
// Version:     All versions
// Bug:         No event tells that an app is missing, so a page still there after this time tries the next candidate.
// Rationale:   No measurement behind 1000; browser-deeplink waits as long. Too short in some runs on a busy emulator.
// Sources:     https://github.com/hampusohlsson/browser-deeplink/blob/master/browser-deeplink.js#L40
const ANDROID_DEFAULT_TIMEOUT: number = 1000;

// Browser:     Firefox (Android)
// Version:     111 ≤ v
// Bug:         Firefox asks before it opens an app, and the page is not told. From 112 "Always" ends that in normal tabs.
// Rationale:   No measurement behind 2000. A later answer still opens the app. To 110 only private tabs ask.
// Sources:     https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L107
//              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L164-L166
const ANDROID_PROMPT_TIMEOUT: number = 2000;

// Browser:     All browsers on iOS
// Version:     All versions
// Bug:         The page hears of the app switch late: a shorter time would fire the next candidate while the app opens.
// Rationale:   callapp-lib waits as long. The slowest iPhone hid the page after 1113 ms, busy simulators after 1.5–2.5 s.
// Sources:     https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L22
//              Own runs of 2026-12-25
export const IOS_DEFAULT_TIMEOUT: number = 2000;

// Browser:     All webviews on iOS, in `escapeWebview()` only
// Version:     All versions
// Bug:         The page may hear of the switch to Safari after IOS_DEFAULT_TIMEOUT, so an escape that worked was rejected.
// Rationale:   Up to 2.5 s in the iOS 26.2 simulator. Not measured on an iPhone.
// Sources:     None found
const IOS_ESCAPE_TIMEOUT: number = 3000;

// Browser:     TikTok, TikTok Lite (Android in-app browsers), in `escapeWebview()` only
// Version:     All versions
// Bug:         TikTok does not pause its web view (read in 46.9.3), so the page hears late of an app that opens over it.
// Rationale:   With Chrome closed before, 1.2 to 1.7 s after the tap (11 runs, emulator). 2000 leaves a little more.
// Sources:     Own runs of 2026-12-28 and 2026-12-29 in apps built after TikTok's code
const TIKTOK_ESCAPE_TIMEOUT: number = 2000;

// Browser:     All browsers on Windows, macOS and the rest; `setting()` on every system
// Version:     All versions
// Bug:         No event tells that an app is missing, so a page still there after this time tries the next candidate.
// Rationale:   No measurement behind 750. Two public detectors wait 1000 and 2000 ms.
// Sources:     https://github.com/ismailhabib/custom-protocol-detection/blob/master/protocolcheck.js
//              https://github.com/vireshshah/custom-protocol-check/blob/master/README.md
export const WINDOWS_DEFAULT_TIMEOUT: number = 750;

export const MACOS_DEFAULT_TIMEOUT: number = 750;

export const DEFAULT_TIMEOUT: number = 750;

export function getDefaultTimeout(): number {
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

export function getEscapeTimeout(): number {
    if (PlatformKit.os.name === 'ios') return IOS_ESCAPE_TIMEOUT;

    return isTikTokAndroid() ? TIKTOK_ESCAPE_TIMEOUT : getDefaultTimeout();
}
