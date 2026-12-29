import PlatformKit, {type InAppBrowsers, type OS} from "web-platform-kit";
import {getMacOSVersion} from "../common/system-version";
import {joining} from "../common/text";
import {isOlder} from "../common/version";
import {isInWebview} from "../launch/can-open";
import {isLaunchError} from "../launch/errors";
import {runCandidates} from "../launch/run-candidates";
import {DEFAULT_TIMEOUT} from "../launch/timeouts";
import {AppOpenedBy} from "../types";
import {canOpenSetting} from "./can-open-setting";
import {getAndroidSettingURLs, isSettingType, MACOS_ENERGY_SAVER_URL, SETTING_URL, SettingType} from "./setting-urls";

// Whether the browser asks the user before it opens the settings, without a word to the page.
function isQuestionUnheard(tried: number): boolean {
    // Browser:     Facebook, Messenger, Instagram, Threads (Android in-app browsers), UC Browser and QQ Browser (Android)
    // Version:     Every version that opens settings
    // Bug:         Their own question is open when the time runs out, and the page hears nothing of it.
    // Rationale:   A question shown counts as opened. So nothing tells a refusal by the user, nor a pane that fails to open.
    // Sources:     Own runs of 2026-12-28 and 2026-12-29: UC Browser 15.4.1, QQ Browser 20.9.2, an app built after Facebook 593
    //              Read in Messenger 586, Instagram 461 and Threads 460
    if (PlatformKit.os.name !== 'android') return false;

    // Browser:     Chromium browsers (Android), not web views
    // Version:     Chromium ≥ 125 (125.0.6413.0 in the source)
    // Bug:         After an address that nothing opens, the next one of the same tap only shows "Continue to Settings?".
    // Rationale:   A question shown counts as opened. To 124 the next address opens at once, and the page hears of it.
    // Sources:     https://github.com/chromium/chromium/blob/125.0.6413.0/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L1111-L1116
    //              Own runs of 2026-12-29: Chrome 133 and 152
    if (tried > 1 && PlatformKit.engine.name === 'blink' && !isOlder(PlatformKit.engine.version, '125') && !isInWebview()) return true;

    const inAppBrowser: InAppBrowsers | null = PlatformKit.inAppBrowser;

    if (inAppBrowser === 'facebook' || inAppBrowser === 'instagram' || inAppBrowser === 'threads') return true;

    // Browser:     Android apps that show pages in Tencent's X5 web view
    // Version:     All versions
    // Bug:         They write "MQQBrowser/6.2 TBS/045738" though they are not QQ Browser, and no question of theirs is known.
    // Rationale:   So a name with TBS does not count. QQ Browser 20.9.2 was run and writes none.
    // Sources:     https://en.uniapp.dcloud.io/tutorial/app-android-x5.html
    return /\bucbrowser\/|\bmqqbrowser\/(?!.*\btbs\/)/i.test(PlatformKit.userAgent);
}

export function setting(type: SettingType): Promise<void> {
    const os: OS = PlatformKit.os.name;
    const version: string = PlatformKit.os.version;
    let urls: string[];

    if (!isSettingType(type)) return Promise.reject(new Error('Unknown settings pane: "' + type + '". Use a SettingType value.'));
    if (!canOpenSetting(type)) return Promise.reject(new Error('The "' + type + '" settings pane cannot be opened here. (userAgent: "' + PlatformKit.userAgent + '")'));

    if (os === 'android') {
        urls = getAndroidSettingURLs(type, version);
    } else if (os === 'windows') {
        urls = [SETTING_URL.windows[type]];
    } else if (type === 'battery' && isOlder(version, '10.11')) {
        urls = [MACOS_ENERGY_SAVER_URL];
    } else {
        // Browser:     All browsers on macOS
        // Version:     macOS < 13.0
        // Bug:         The app is still System Preferences, whose panes have other ids.
        // Rationale:   Later systems that report 10.15 get the old ids too: 13 to 26 still lead them to the new pages.
        // Sources:     https://developer.apple.com/videos/play/wwdc2022/10074/
        //              https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Ventura.md

        // Browser:     Safari, Firefox and Chromium browsers without Client Hints on macOS
        // Version:     macOS ≥ 13.0, reported as 10.15
        // Bug:         Network and Wi-Fi both claim the old id of Network, so Wi-Fi may open.
        // Rationale:   So Network gets the new id where the fonts tell 13. Read in 13.0, 14.0, 15.7.9 and 26.3, not run.
        // Sources:     `legacyBundleIdentifier` in the Info.plist of Network.appex and Wi-Fi.appex
        const current: string = type === 'network' ? getMacOSVersion() : version;

        urls = [current === '' || isOlder(current, '13.0') ? SETTING_URL.macos[type] : SETTING_URL.macos13[type]];
    }

    const candidates: [AppOpenedBy, string][] = [];

    for (let i: number = 0; i < urls.length; i++) candidates.push(['scheme', urls[i]]);

    return runCandidates(candidates, DEFAULT_TIMEOUT, undefined, 'Failed to open the "' + type + '" settings pane.').then(function (): void {
    }, function (error: unknown): void {
        // An exception, or the error of another launch that a click handler of the page has joined.
        if (!isLaunchError(error) || error.attempted[0].url !== urls[0]) throw error;

        if (isQuestionUnheard(urls.length)) return;

        throw new Error('Failed to open the "' + type + '" settings pane.\n\nAttempted URLs:\n' + joining(urls, undefined, '\n↓\n'));
    });
}
