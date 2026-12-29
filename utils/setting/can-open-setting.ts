import PlatformKit, {type OS} from "web-platform-kit";
import {getAndroidModel, isHonorModel, isOnePlusModel, isOppoModel, isOppoTabletModel, isPixel4Model, isPixelModel, isRealmeModel, isVivoModel, isXiaomiModel} from "../common/android-model";
import {FACEBOOK_PATTERN, INSTAGRAM_PATTERN, isInAppBrowserSince, MESSENGER_PATTERN, THREADS_PATTERN} from "../common/in-app-browser";
import {getMacOSVersion, isWindows10, isWindows1507} from "../common/system-version";
import {isFirefoxAndroid, isOlder} from "../common/version";
import {canOpenIntent} from "../launch/can-open";
import {isSettingType, SettingType} from "./setting-urls";

// In-app browsers that open a settings address although `canOpenIntent()` refuses them, each from the version given.
const SETTING_IN_APP_BROWSERS: [RegExp, string][] = [
    [FACEBOOK_PATTERN, '593.0'],
    [MESSENGER_PATTERN, '560.0'],
    [INSTAGRAM_PATTERN, '461.0'],
    [THREADS_PATTERN, '434.0'],
    [/\bbaiduboxapp\/([\d.]+)/i, '15.90'],
];

function canOpenSettingIntent(): boolean {
    // Browser:     Facebook, Messenger, Instagram, Threads and Baidu (Android in-app browsers)
    // Version:     Facebook 593, Messenger 560 (593 if it calls itself FB4A), Instagram 461, Threads 434 and Baidu 15.90 or later
    // Bug:         In Facebook 481, Instagram 355, Messenger 533 and Threads 408 an error page takes the place of the page.
    // Rationale:   Each is the lowest version read that opens settings. Facebook was run as an own app built after 593.
    // Sources:     Own reading of 2026-12-28 and 2026-12-29. Not read: Facebook 482 to 592, Instagram 356 to 460, Baidu before 15.90
    const opens: boolean | undefined = isInAppBrowserSince(SETTING_IN_APP_BROWSERS);

    if (typeof opens !== 'undefined') return opens;

    // Browser:     TikTok, the build for Asia (Android in-app browser)
    // Version:     All versions
    // Bug:         A settings address has no slashes, so it is handed on as plain data and opens nothing.
    // Rationale:   `canOpenIntent()` refuses the global build alone. 22 of 22 opened nothing in an own app built after its code.
    // Sources:     Own runs of 2026-12-28 (46.9.3)
    if (/\btrill_[\d.]+/i.test(PlatformKit.userAgent)) return false;

    return canOpenIntent();
}

function canOpenAndroidSetting(version: string): boolean {
    // Browser:     Firefox (Android)
    // Version:     v < 61 and 79 ≤ v
    // Bug:         An intent without data, as every settings address is, opens nothing from 79 and can crash Firefox to 60.
    // Rationale:   Firefox does not tell the model, so to 60 a pane that the maker has closed would be asked for and crash it.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L183
    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_58_0_2_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java#L578
    if (!canOpenSettingIntent() || isFirefoxAndroid('79.0') || (isFirefoxAndroid() && isOlder(PlatformKit.browser.version, '61.0'))) return false;

    // Browser:     Chromium browsers on Android (Chrome from 110)
    // Version:     Android "10", as in "Android 10; K" (a real 10 is "10.0.0" once Client Hints are read)
    // Bug:         They write this 10 on every phone, so refusing it would refuse a newer Android as well.
    // Rationale:   So 10 counts as unknown and passes. Firefox 61–68 and a user agent with a model are believed.
    // Sources:     https://www.chromium.org/updates/ua-reduction/
    //              web-platform-kit 0.0.8, JSDoc of `ready`
    if (version === '10' && PlatformKit.browser.name !== 'firefox' && !/android 10(?!; k\b)/i.test(PlatformKit.userAgent)) return true;

    // Browser:     All browsers on Android
    // Version:     Android < 13, and 13 on every phone but a Pixel
    // Bug:         No settings screen is marked BROWSABLE, which Chrome and Firefox ask of every `intent:` link.
    // Rationale:   Read in releases from 4.0.3 to android-13.0.0_r31. Run with Chrome, nothing opened on 10 to 13.
    // Sources:     https://android.googlesource.com/platform/packages/apps/Settings/+/refs/tags/android-13.0.0_r31/AndroidManifest.xml
    //              https://android.googlesource.com/platform/packages/apps/Settings/+/9cf026692bd1e062e9d67f7b61e33136247014d7
    if (!isOlder(version, '14')) return true;
    if (isOlder(version, '13')) return false;

    // Browser:     All browsers on Pixel phones
    // Version:     Android 13, builds of 2023-03 and later
    // Bug:         The version alone would refuse them, though these builds mark all nine screens.
    // Rationale:   No browser tells the build, so the model decides. Pixel 4 and 4 XL got none. The opening is known from the source alone.
    // Sources:     https://source.android.com/docs/setup/reference/build-numbers
    //              https://android.googlesource.com/platform/packages/apps/Settings/+/refs/tags/android-13.0.0_r32/AndroidManifest.xml
    const model: string | null = getAndroidModel();

    // A model not told yet (`null`) passes. One that is never told, as in Firefox, is refused.
    return model === null || (isPixelModel(model) && !isPixel4Model(model));
}

function isAndroidSettingClosed(type: SettingType, version: string): boolean {
    const model: string = getAndroidModel() || '';

    if (isOlder(version, '14')) return false;

    // Browser:     All browsers on Vivo phones
    // Version:     Android 16
    // Bug:         The storage screen is closed to browsers. The language screen closes as soon as a browser has opened it.
    // Rationale:   Run on one phone, others may differ. The general settings lead to both, but that is for the caller to choose.
    // Sources:     Own runs of 2026-12-24
    if ((type === 'storage' || type === 'language') && isVivoModel(model) && !isOlder(version, '16') && isOlder(version, '17')) return true;

    // Browser:     KakaoTalk (Android in-app browser) and UC Browser (Android)
    // Version:     All versions
    // Bug:         None: they start the address without BROWSABLE, the mark that the makers' closed screens lack.
    // Rationale:   So those are not closed there. Read, not run. What closes the storage of Vivo 16 is not known, so it stays refused.
    // Sources:     Own reading of KakaoTalk 26.11.1 and UC Browser 15.4.1, 2026-12-28
    if (PlatformKit.inAppBrowser === 'kakaotalk' || /\bucbrowser\//i.test(PlatformKit.userAgent)) return false;

    // Browser:     All other browsers on Honor phones
    // Version:     Android 14 to 16
    // Bug:         Every settings screen is closed to browsers.
    // Rationale:   Read in builds of four phones, not run. Huawei uses such names too, but its phones say Android 12 or lower.
    // Sources:     https://dumps.tadiphone.dev/dumps/honor/rea
    //              https://www.gsmarena.com/huawei_pura_80_ultra-review-2863p4.php
    if (isHonorModel(model) && isOlder(version, '17')) return true;

    // Browser:     All other browsers on phones of OnePlus, Oppo, Realme and Vivo
    // Version:     Android 14 to 17 on Oppo and Realme, 14 to 16 on OnePlus, 14 and 15 on Vivo
    // Bug:         The general settings are closed to browsers, so nothing opens.
    // Rationale:   Run on 14 to 16, read in 17 of Oppo and Realme and in 15 of a tablet. No other address leads there.
    // Sources:     https://dumps.tadiphone.dev/dumps/oneplus/op5d35l1
    //              https://dumps.tadiphone.dev/dumps/oppo/op5e8bl1
    //              https://dumps.tadiphone.dev/dumps/vivo/v2308
    if (type === 'general' && (isOppoModel(model) || isRealmeModel(model)) && isOlder(version, '18')) return true;
    if (type === 'general' && (isOnePlusModel(model) || isOppoTabletModel(model)) && isOlder(version, '17')) return true;
    if (type === 'general' && isVivoModel(model) && isOlder(version, '16')) return true;

    // Browser:     All other browsers on phones of Xiaomi (Redmi and POCO included)
    // Version:     Android 14 to 17
    // Bug:         The accounts screen is closed to browsers.
    // Rationale:   Run on 14 to 16, read in 17. The general settings lead to it, but that is for the caller to choose.
    // Sources:     https://dumps.tadiphone.dev/dumps/xiaomi/venice
    //              https://github.com/specters312/specters312.github.io/blob/main/data/xiaomi-activity-intents.json
    //              Own runs of 2026-12-24
    return type === 'accounts' && isXiaomiModel(model) && isOlder(version, '18');
}

function canOpenWindowsSetting(type: SettingType, version: string): boolean {
    // Browser:     All browsers on Windows
    // Version:     Windows < 10, a version not told, and every one given as a name (such as XP or NT x.x)
    // Bug:         Microsoft documents `ms-settings:` for Windows 10 and names no such page for an older Windows on a PC.
    // Rationale:   `95`, `98` and `2000` rank above 10 as numbers, so they are refused by name.
    // Sources:     https://learn.microsoft.com/en-us/previous-versions/windows/apps/dn741261(v=win.10)
    //              https://www.iana.org/assignments/uri-schemes/prov/ms-settings
    if (version.length === 0) return false;

    if (/^\d/.test(version) === false) return false;
    if (version === '95' || version === '98' || version === '2000') return false;

    if (PlatformKit.compareVersion(version, '10') < 0) return false;

    // Browser:     All browsers on Windows
    // Version:     Windows 10 (accessibility), Windows 10 1507 (network)
    // Bug:         These builds do not know the address, so Settings opens on its first page.
    // Rationale:   Read in the Settings app of 1507 to 25H2, not run. Where the version is not told the pane is let through.
    // Sources:     https://support.microsoft.com/en-us/kb/5060726
    //              https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings
    if (type === 'accessibility') return !isWindows10();
    if (type === 'network') return !isWindows1507();

    return true;
}

function canOpenMacOSSetting(type: SettingType): boolean {
    // Browser:     All browsers on macOS
    // Version:     macOS < 10.10
    // Bug:         The scheme `x-apple.systempreferences:` does not exist yet.
    // Rationale:   Two third-party sources date the scheme to 10.10. No source from Apple was found.
    // Sources:     https://stackoverflow.com/a/24703872
    //              https://www.mbsplugins.de/archive/2020-04-05/MacOS_System_Preference_Links/monkeybreadsoftware_blog_xojo
    if (isOlder(PlatformKit.os.version, '10.10')) return false;
    if (type === 'general' || type === 'accessibility') return true;

    // Browser:     All browsers on macOS
    // Version:     macOS 10.10 to 12
    // Bug:         These panes do not open by address, so System Preferences shows all panes.
    // Rationale:   Read in its files of 10.10 to 12, not run. Where the version is not told the pane is let through.
    // Sources:     https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Monterey.md
    const version: string = getMacOSVersion();

    if (type === 'appearance' || type === 'storage') return !isOlder(version, '13.0');
    if (isOlder(version, '10.11')) return true;
    if (type === 'battery') return !isOlder(version, '11.0');
    if (type === 'language') return !isOlder(version, '12.0');

    return !isOlder(version, '13.0');
}

export function canOpenSetting(type: SettingType): boolean {
    const os: OS = PlatformKit.os.name;
    const version: string = PlatformKit.os.version;

    if (!isSettingType(type)) return false;

    // Browser:     All browsers on Linux (ChromeOS, Tizen, webOS, KaiOS) and on an unknown system
    // Version:     All versions
    // Bug:         `SETTING_URL` has no table for them.
    // Rationale:   Whether any of them has a URL for its settings was not looked into.
    // Sources:     Commit 5c0423e of this repository

    // Browser:     All browsers on iOS
    // Version:     All versions
    // Bug:         No public URL opens any of the panes offered here.
    // Rationale:   The documented URLs open the calling app's own page and, from iOS 18.3, the choice of default apps.
    // Sources:     https://developer.apple.com/documentation/uikit/uiapplication/opensettingsurlstring
    return !(
        os === 'unknown'
        || os === 'linux'
        || (os === 'android' && (!canOpenAndroidSetting(version) || isAndroidSettingClosed(type, version)))
        || os === 'ios'
        || (os === 'windows' && !canOpenWindowsSetting(type, version))
        || (os === 'macos' && !canOpenMacOSSetting(type))
    );
}
