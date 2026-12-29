import PlatformKit, {type InAppBrowsers} from "web-platform-kit";
import {getGlobal, GlobalLike} from "../common/get-global";
import {getTopmostWindow, isTopmostWindowForeign} from "../common/get-topmost-window";
import {FACEBOOK_PATTERN, INSTAGRAM_PATTERN, isInAppBrowserSince, isTikTokAndroid, MESSENGER_PATTERN, THREADS_PATTERN} from "../common/in-app-browser";
import {appendURLParameter, escapeURIComponentString} from "../common/text";
import {isOlder} from "../common/version";
import {canOpenIntent, canOpenScheme, isInWebview, isPartnerAppOnly} from "../launch/can-open";
import {createIntentURL} from "../launch/intent-url";
import {EscapeWebviewDoor, EscapeWebviewRoute} from "../types";

const GLOBAL: GlobalLike = getGlobal();

// In-app browsers that ask the user before they hand an intent to Chrome, each let through from the version given.
const ASKING_IN_APP_BROWSERS: [RegExp, string][] = [
    [FACEBOOK_PATTERN, '507.0'],
    [MESSENGER_PATTERN, '507.0'],
    [INSTAGRAM_PATTERN, '355.0'],
    [THREADS_PATTERN, '381.0'],
];

function isWebKitBeforeSafari173(): boolean {
    // Browser:     Web views of iPad apps, which call themselves a Mac without a Safari version
    // Version:     iPadOS < 17.3
    // Bug:         The user agent has no iPadOS version, so it does not tell that `x-safari-https://` is not there yet.
    // Rationale:   WebKit took `nonce` off the prototype of `<style>` for 17.3. Run: there on 17.0 and 17.2, gone on 18.0.
    // Sources:     https://github.com/WebKit/WebKit/blob/WebKit-7617.1.17.10.9/Source/WebCore/html/HTMLStyleElement.idl
    //              https://github.com/WebKit/WebKit/blob/WebKit-7617.2.4.10.8/Source/WebCore/html/HTMLStyleElement.idl
    return typeof GLOBAL.HTMLStyleElement !== 'undefined' && Object.prototype.hasOwnProperty.call(GLOBAL.HTMLStyleElement.prototype, 'nonce');
}

function canOpenXSafari(url: string): boolean {
    // On macOS the scheme opens Safari too, but the kit does not use it there.
    if (PlatformKit.os.name !== 'ios') return false;

    // Browser:     All webviews on iOS
    // Version:     iOS < 17.3
    // Bug:         `x-safari-https://` opens nothing: Safari does not register this undocumented scheme yet.
    // Rationale:   Safari's Info.plist lacks it in 17.2.1 and has it in 17.3. Runs on both sides agree.
    // Sources:     https://updates.cdn-apple.com/2023FallFCS/fullrestores/052-15716/DAB13739-FDF4-40A6-A729-4EFC82A0DF48/iPhone15,4_17.2.1_21C66_Restore.ipsw
    //              https://updates.cdn-apple.com/2024WinterFCS/fullrestores/042-81307/7362516A-77F8-4F0A-BA70-83F2AE6325BC/iPhone15,4_17.3_21D50_Restore.ipsw
    if (isOlder(PlatformKit.os.version, '17.3')) return false;
    if (PlatformKit.os.version === '' && isWebKitBeforeSafari173()) return false;

    // Browser:     All webviews on iOS
    // Version:     All versions (run up to iOS 27.2)
    // Bug:         `x-safari-http://` opens nothing: Safari registers `x-safari-https` alone.
    // Rationale:   Not turned into `https:`, as nothing says that the server answers there.
    // Sources:     https://updates.cdn-apple.com/2024WinterFCS/fullrestores/042-81307/7362516A-77F8-4F0A-BA70-83F2AE6325BC/iPhone15,4_17.3_21D50_Restore.ipsw
    if (/^http:/i.test(url)) return false;

    // Browser:     Facebook and Messenger, which web-platform-kit reads as one, Instagram, Threads (iOS in-app browsers)
    // Version:     All versions (reported from Instagram 417, on Facebook 550 and on Threads from 2026-03)
    // Bug:         A link or a location change to `x-safari-https://` is dropped silently, so it only burns the timeout.
    // Rationale:   Instagram 410 and Facebook 543 still opened it, but no version is read here.
    // Sources:     https://github.com/shalanah/inapp-debugger/issues/16
    //              https://github.com/shalanah/inapp-debugger/blob/656028aba4/README.md
    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    if (inAppBrowser === 'facebook' || inAppBrowser === 'instagram' || inAppBrowser === 'threads') return false;

    return canOpenScheme();
}

export function canEscapeWebview(): boolean {
    if (!isInWebview()) return false;

    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    // The system is not read, so a KakaoTalk or LINE user agent on Windows or macOS gives `true` too.
    if (inAppBrowser === 'kakaotalk' || inAppBrowser === 'line') return true;

    if (PlatformKit.os.name === 'android') return typeof createAndroidDoor(getTopmostWindow().location.href) !== 'undefined';
    if (PlatformKit.os.name === 'ios') return canOpenXSafari(getTopmostWindow().location.href);

    // Browser:     All other webviews on Windows, macOS and every other system
    // Version:     All versions
    // Bug:         The kit has no way out of them.
    // Rationale:   Two schemes were found, neither run from a webview: `microsoft-edge:` and, on macOS, `x-safari-https://`.
    // Sources:     https://textslashplain.com/2022/07/18/edge-url-schemes
    //              https://christiantietze.de/posts/2023/05/safari-for-mac-url-scheme/
    return false;
}

// LINE and Weibo may load the page again with their parameter, taken out here so that isEscapeLooping sees the same URL.
export function stripEscapeParameter(url: string, route: EscapeWebviewRoute): string {
    if (route !== 'line' && route !== 'weibo') return url;

    // Weibo reads the first value alone (`Uri.getQueryParameter`), so another one that the URL has already goes too.
    const pattern: RegExp = route === 'line' ? /^openExternalBrowser=1$/ : /^sinainternalbrowser(?:=|$)/;
    const index: number = url.indexOf('#');
    const base: string = index === -1 ? url : url.substring(0, index);
    const hash: string = index === -1 ? '' : url.substring(index);
    const mark: number = base.indexOf('?');

    if (mark === -1) return url;

    const parameters: string[] = base.substring(mark + 1).split('&');
    const kept: string[] = [];

    for (let i: number = 0; i < parameters.length; i++) {
        if (!pattern.test(parameters[i])) kept.push(parameters[i]);
    }

    const query: string = kept.join('&');

    return base.substring(0, mark) + (query === '' ? '' : '?' + query) + hash;
}

function createAndroidDoor(url: string): EscapeWebviewDoor | undefined {
    // Browser:     Weibo (Android in-app browser)
    // Version:     All versions
    // Bug:         An intent is dropped. An address with `sinainternalbrowser=external` opens in the browser that the user picks.
    // Rationale:   Read in 16.6.3 of Google Play alone, not run. An app that ignores it loads the page again: not confirmed.
    // Sources:     Own reading of 2026-12-28
    if (isPartnerAppOnly()) {
        // Browser:     All webviews on Android, here Weibo
        // Version:     All versions
        // Bug:         A web view tells its app of an http(s) address in the page itself alone, not in a frame.
        // Rationale:   In a frame of another origin the page around cannot be moved, so the frame would load again, nothing more.
        // Sources:     https://github.com/chromium/chromium/blob/140.0.7339.80/android_webview/renderer/aw_content_renderer_client.cc
        if (isTopmostWindowForeign()) return undefined;

        return {route: 'weibo', url: appendURLParameter(stripEscapeParameter(url, 'weibo'), 'sinainternalbrowser=external'), observable: false, reloads: true};
    }

    // Browser:     All other webviews on Android
    // Version:     All versions
    // Bug:         An intent without a package may open any app that claims the domain, the hosting app too.
    // Rationale:   So Chrome is named, without a fallback to this page: that looped in the field (commit e6d30d1).
    // Sources:     https://developer.android.com/about/versions/12/behavior-changes-all
    //              https://developer.android.com/reference/android/content/Intent#setPackage(java.lang.String)
    const intent: string = createIntentURL(url, 'com.android.chrome');

    // Browser:     Facebook, Messenger, Instagram, Threads (Android in-app browsers)
    // Version:     Facebook and Messenger 507, Instagram 355, Threads 381 or later
    // Bug:         The app asks first, unheard by the page. Messenger 481 and Threads 355 drop the intent in silence.
    // Rationale:   By default Messenger calls itself Facebook, so Facebook is refused to 506, though 481 asks. Read, not run.
    // Sources:     Own reading of 2026-12-28 and 2026-12-29. Not read: Facebook 482 to 592, Messenger 482 to 506,
    //              Instagram to 354 and 356 to 460, Threads 356 to 380
    const asking: boolean | undefined = isInAppBrowserSince(ASKING_IN_APP_BROWSERS);

    if (typeof asking !== 'undefined') return asking ? {route: 'intent', url: intent, observable: false, reloads: false} : undefined;

    // Browser:     TikTok, TikTok Lite (Android in-app browsers)
    // Version:     All versions
    // Bug:         TikTok (46.9.3, 47.7.2) opens Chrome from a chat or a search result, but not from a profile or a story.
    // Rationale:   The page cannot tell these apart, so it is tried. Lite 47.8.2 opens it from a profile too. Read, not run.
    // Sources:     Own reading of 2026-12-28
    if (isTikTokAndroid() || canOpenIntent()) return {route: 'intent', url: intent, observable: true, reloads: false};

    return undefined;
}

export function createEscapeWebviewDoor(url: string): EscapeWebviewDoor | undefined {
    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    // Browser:     KakaoTalk (Android and iOS in-app browser)
    // Version:     All versions
    // Bug:         Links open in KakaoTalk's own browser. `kakaotalk://web/openExternal` hands the URL to an external one.
    // Rationale:   Not documented by Kakao. Reported to work, but a link fired without a tap stayed in KakaoTalk (2026-08).
    // Sources:     https://burndogfather.com/271
    //              https://devtalk.kakao.com/t/branch/151358
    if (inAppBrowser === 'kakaotalk') return {route: 'kakaotalk', url: 'kakaotalk://web/openExternal?url=' + escapeURIComponentString(url), observable: true, reloads: false};

    // Browser:     LINE (Android and iOS in-app browser)
    // Version:     All versions
    // Bug:         Links open in LINE's own browser. With `openExternalBrowser=1` the URL opens in an external one.
    // Rationale:   Documented by LINE. An app that ignores the parameter loads the page too, so the escape is never confirmed.
    // Sources:     https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#opening-url-in-external-browser
    if (inAppBrowser === 'line') return {route: 'line', url: appendURLParameter(stripEscapeParameter(url, 'line'), 'openExternalBrowser=1'), observable: false, reloads: true};

    if (PlatformKit.os.name === 'android') return createAndroidDoor(url);

    // `x-safari-` goes before the whole URL, `https:` included.
    if (PlatformKit.os.name === 'ios' && canOpenXSafari(url)) return {route: 'x-safari', url: 'x-safari-' + url, observable: true, reloads: false};

    return undefined;
}
