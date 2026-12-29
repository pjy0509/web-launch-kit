import PlatformKit, {type Browsers, type OS} from "web-platform-kit";
import {isOlder} from "../common/version";

export function canOpenIntent(): boolean {
    // Browser:     All browsers on every system but Android
    // Version:     All versions
    // Bug:         `intent:` is the URL form of an Android intent. Of the other systems only ChromeOS takes it.
    // Rationale:   Chrome documents it for Android alone. ChromeOS takes it too (from the source, not run), but has no options here.
    // Sources:     https://developer.chrome.com/docs/android/intents
    //              https://github.com/chromium/chromium/blob/140.0.7339.80/chrome/browser/chromeos/arc/arc_external_protocol_dialog.cc#L679-L684
    if (PlatformKit.os.name !== 'android') return false;

    const browser: Browsers = PlatformKit.browser.name;
    const version: string = PlatformKit.browser.version;

    // Browser:     Samsung Internet
    // Version:     17.0.1.69 ≤ v < 17.0.7.34 (never matches: the user agent says `17.0` alone)
    // Bug:         An `intent://` link with `target=_blank` leaves an empty tab behind. Reported on 17.0.1.69.
    // Rationale:   Off: `location.href`, which the kit uses, left no tab on four 17.0 builds. The upper bound is native-fn's.
    // Sources:     https://web.archive.org/web/20221003115030/https://forum.developer.samsung.com/t/chrome-intent-scheme/20237
    // if (browser === 'samsung' && PlatformKit.compareVersion(version, '17.0.1.69') >= 0 && PlatformKit.compareVersion(version, '17.0.7.34') < 0) return false;

    // Browser:     Firefox (Android); an old Firefox Focus matches too
    // Version:     v < 41.0
    // Bug:         `intent://` links open nothing: Intent URIs are not handled yet.
    // Rationale:   New in the 41.0 release notes. The author of the patch says that such links did nothing before.
    // Sources:     https://www.firefox.com/en-US/firefox/android/41.0/releasenotes/
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=851693#c37
    if (browser === 'firefox' && isOlder(version, '41.0')) return false;

    // Browser:     Firefox (Android)
    // Version:     80.0 ≤ v < 82.0
    // Bug:         An intent with `package=` opens Google Play for an installed app whose filter names a scheme alone.
    // Rationale:   The scheme opens the app. The bug was seen on 80.1.3. 81 was not run, but by the source 81.1.0 has the fix.
    // Sources:     https://github.com/mozilla-mobile/android-components/commit/cf408af371de721fb67231cdae02e3fe5ea5094f
    //              https://github.com/mozilla-mobile/fenix/blob/v81.1.0/buildSrc/src/main/java/AndroidComponents.kt#L6
    if (browser === 'firefox' && PlatformKit.compareVersion(version, '80.0') >= 0 && PlatformKit.compareVersion(version, '82.0') < 0) return false;

    // Browser:     Opera (Android); Opera Touch matches too
    // Version:     v < 14.0
    // Bug:         An `intent://` link opens an installed app, but its web fallback is unknown: a missing one shows an error.
    // Rationale:   Read in 12.1.9, not run. 14 is the first Opera on Chromium; up to 37.0 a missing app shows an error page too.
    // Sources:     https://web.archive.org/web/20201129184242/https://dev.opera.com/blog/opera-14-for-android-is-out/
    //              Own reading of Opera 12.1.9 and 14 to 37.0, 2026-12-28
    if (browser === 'opera' && isOlder(version, '14.0')) return false;

    // Browser:     WeChat, QQ, Qzone, Baidu, Weibo (Android in-app browsers)
    // Version:     All versions
    // Bug:         These in-app browsers block app launches, or keep them for apps on a whitelist.
    // Rationale:   `intent:` is listed as failing in WeChat, untested in the others, so a declared Weibo partner gets its scheme alone.
    // Sources:     https://segmentfault.com/a/1190000017488991
    //              https://github.com/shalanah/inapp-debugger/blob/656028aba4/README.md
    if (isFullyBlockedInAppBrowser() || isPartnerAppOnly()) return false;

    // Browser:     Facebook, Messenger, Instagram, TikTok, TikTok Lite (Android in-app browsers)
    // Version:     All versions
    // Bug:         An `intent://` link opens the app after a question the page cannot hear. TikTok drops it on some pages.
    // Rationale:   Read in Facebook 481, 593, Instagram 355, 461, Messenger 481 (drops it) to 586, TikTok 47.7.2. Not run.
    // Sources:     https://github.com/shalanah/inapp-debugger/issues/11#issuecomment-2472050698
    //              Own reading of the apps, 2026-12-28
    return !(/(?:fban\/fbios|fb_iab\/fb4a)(?!.+fbav)|;fbav\/[\w.]+;/i.test(PlatformKit.userAgent) || /instagram[\/ ][-\w.]+/i.test(PlatformKit.userAgent) || /musical_ly(?:.+app_?version\/|_)[\w.]+/i.test(PlatformKit.userAgent) || /ultralite app_version\/[\w.]+/i.test(PlatformKit.userAgent));
}

export function canOpenUniversal(assumeAllowedInApp: boolean = false): boolean {
    // Browser:     All browsers on iOS; every other system is refused with them
    // Version:     iOS < 9.0; on other systems all versions
    // Bug:         Before iOS 9 a universal link is an ordinary web link: it opens the site in Safari, never the app.
    // Rationale:   Apple brought universal links with iOS 9. The options of the other systems have no `universal`.
    // Sources:     https://web.archive.org/web/20151230163719/https://developer.apple.com/library/ios/documentation/General/Conceptual/AppSearch/UniversalLinks.html
    if (PlatformKit.os.name !== 'ios' || isOlder(PlatformKit.os.version, '9.0')) return false;

    // Browser:     Weibo (iOS in-app browser)
    // Version:     All versions
    // Bug:         Universal links do not open the app.
    // Rationale:   Said by the maintainer of callapp-lib. That a declared partner may use them is from its code alone.
    // Sources:     https://github.com/suanmei/callapp-lib/issues/67#issuecomment-654792397
    //              https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L195-L214
    if (isPartnerAppOnly() && !assumeAllowedInApp) return false;

    const userAgent: string = PlatformKit.userAgent;

    // Browser:     WeChat (iOS in-app browser); WeCom matches too
    // Version:     v < 7.0.5
    // Bug:         Universal links do not open the app.
    // Rationale:   7.0.5 is reported to let them through again. Up to 6.6.1 they are refused without a source.
    // Sources:     https://juejin.cn/post/6844903941159780360
    //              https://docs.jiguang.cn/jmlink/client/iOS/ios_faq
    const wechat: RegExpMatchArray | null = userAgent.match(/micromessenger\/(\d+(?:\.\d+)*)/i);

    if (wechat !== null && PlatformKit.compareVersion(wechat[1], '7.0.5') < 0) return false;

    // Browser:     QQ (iOS in-app browser), QQ Browser and UC Browser (iOS)
    // Version:     All versions
    // Bug:         Universal links are reported not to open the app.
    // Rationale:   Reports disagree for all three: blocked in those of 2017 to 2020, working in later and undated ones.
    // Sources:     https://harttle.land/2017/12/24/launch-app-from-browser.html
    //              https://github.com/zhuanzhuanfe/call-app/blob/master/README.md
    if (/ qq\/[\d.]+/i.test(userAgent) || /m?qqbrowser\/[\d.]+/i.test(userAgent) || /ucbrowser\/[\d.]+/i.test(userAgent)) return false;

    // Browser:     Qzone (iOS in-app browser)
    // Version:     All versions
    // Bug:         Universal links are taken to be blocked.
    // Rationale:   callapp-lib fires the scheme instead and gives no reason. No other report was found.
    // Sources:     https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L209-L211
    return !/qzone\/.*_qz_[\d.]+/i.test(userAgent);
}

export function canOpenScheme(assumeAllowedInApp: boolean = false): boolean {
    const os: OS = PlatformKit.os.name;

    if (os === 'android') return !isFullyBlockedInAppBrowser() && (!isPartnerAppOnly() || assumeAllowedInApp);

    // Browser:     WeChat (iOS in-app browser); WeCom matches too
    // Version:     All versions
    // Bug:         Custom schemes open nothing. For apps or sites on WeChat's own whitelist the sources disagree.
    // Rationale:   WeChat documents its own open tag as the way. QQ and QQ Browser pass, though reports have schemes failing there.
    // Sources:     https://developers.weixin.qq.com/doc/oplatform/Mobile_App/WeChat_H5_Launch_APP.html
    //              https://github.com/suanmei/callapp-lib/issues/63#issuecomment-517688339
    if (os === 'ios') return !/micromessenger\/[\w.]+/i.test(PlatformKit.userAgent) && (!isPartnerAppOnly() || assumeAllowedInApp);

    // Browser:     All browsers on Windows, macOS and every other system
    // Version:     All versions
    // Bug:         None known: no report of an in-app browser there that blocks custom schemes is on record.
    // Rationale:   Not reached today: the kit asks this on Android and iOS only.
    // Sources:     None found
    return true;
}

function isFullyBlockedInAppBrowser(): boolean {
    // Browser:     WeChat, QQ, Qzone, Baidu (Android in-app browsers)
    // Version:     All versions
    // Bug:         App launches are blocked, except for apps or sites on a whitelist.
    // Rationale:   WeChat and Baidu are reported, Qzone is from the code of callapp-lib alone, reports on QQ disagree.
    // Sources:     https://suanmei.github.io/2018/08/23/h5_call_app/
    //              https://github.com/suanmei/callapp-lib/blob/1dcd4ca51e5e156d7a50da36e85a2bfb9a9e9d8d/src/index.ts#L227-L233
    if (PlatformKit.os.name !== 'android') return false;

    const userAgent: string = PlatformKit.userAgent;

    return /micromessenger\/[\w.]+/i.test(userAgent) || / qq\/[\d.]+/i.test(userAgent) || /qzone\/.*_qz_[\d.]+/i.test(userAgent) || /baiduboxapp\/[\d.]+/i.test(userAgent);
}

export function isPartnerAppOnly(): boolean {
    // Browser:     Weibo (iOS and Android in-app browser)
    // Version:     All versions
    // Bug:         Schemes open an app only where Weibo has the app or the page's domain on its whitelist.
    // Rationale:   Said by callapp-lib's maintainer. No way for a page to tell was found, hence `assumeAllowedInApp`.
    // Sources:     https://github.com/suanmei/callapp-lib/issues/17#issuecomment-453128016
    return /weibo.*weibo__[\d.]+/i.test(PlatformKit.userAgent);
}

export function isInWebview(): boolean {
    return PlatformKit.inAppBrowser !== null || PlatformKit.webview;
}
