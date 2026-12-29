import {type OS} from "web-platform-kit";
import {appendURLParameter, escapeURIComponentString} from "../common/text";
import {resolveRegion} from "./resolve-region";

export function createAppStoreURL(id: string, os: Exclude<OS, 'unknown' | 'linux'>, storeParams?: Record<string, string>): string {
    switch (os) {
        case 'android':
            // Browser:     All browsers on Android
            // Version:     All versions
            // Bug:         `market:` opens the Play Store app, where an https Play link may open in the browser.
            // Rationale:   From an archived Android page, which gives `market:` for links in apps and https for web sites.
            // Sources:     https://web.archive.org/web/20140218151021/http://developer.android.com/distribute/googleplay/promote/linking.html
            return appendStoreParams('market://details?id=' + id, storeParams);
        case 'ios':
            // Browser:     All browsers on iOS
            // Version:     All versions
            // Bug:         `itms-apps:` opens the App Store app without a stop at a web page.
            // Rationale:   Not run, and no Apple page was found. Chromium for iOS counts `itms-apps:` as an App Store scheme.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/ios/chrome/browser/shared/model/url/url_util.mm#L122
            return appendStoreParams('itms-apps://itunes.apple.com/app/id' + id + '?mt=8', storeParams);
        case 'windows':
            // Browser:     All browsers on Windows
            // Version:     All versions; documented for Windows 10 and 11
            // Bug:         `ms-windows-store:` opens the page of the product in the Microsoft Store app.
            // Rationale:   Recommended by Microsoft. The forms by package family name and app id are deprecated.
            // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-store-app
            return appendStoreParams('ms-windows-store://pdp/?ProductId=' + id, storeParams);
        case 'macos':
            // Browser:     All browsers on macOS
            // Version:     All versions
            // Bug:         `macappstore:` opens the App Store app.
            // Rationale:   `mt=12` means a Mac app, by a Stack Overflow answer. The App Store of macOS 26.3 registers the scheme.
            // Sources:     https://stackoverflow.com/a/5656762
            //              https://stackoverflow.com/a/6774015
            return appendStoreParams('macappstore://itunes.apple.com/app/id' + id + '?mt=12', storeParams);
        default:
            return os satisfies never;
    }
}

export function createWebStoreURL(id: string, os: Exclude<OS, 'unknown' | 'linux'>, language?: string, country?: string, storeParams?: Record<string, string>): string {
    const resolved: string | undefined = resolveRegion(language, country);
    const countryPath: string = typeof resolved !== 'undefined' ? resolved.toLowerCase() + '/' : '';
    let url: string;

    // Browser:     All browsers on Android, iOS, Windows and macOS
    // Version:     All versions
    // Bug:         Each system's store has a web address of its own.
    // Rationale:   Google and Microsoft document theirs. No official page on `hl`, `gl` or `l` was found.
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

export function appendStoreParams(url: string, params?: Record<string, string>): string {
    if (typeof params === 'undefined') return url;

    for (const key in params) {
        if (Object.prototype.hasOwnProperty.call(params, key) && typeof params[key] === 'string') {
            url = appendURLParameter(url, escapeURIComponentString(key) + '=' + escapeURIComponentString(params[key]));
        }
    }

    return url;
}
