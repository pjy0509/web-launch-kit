import PlatformKit from "web-platform-kit";
import {getAndroidModel, isChineseOppoModel, isOnePlusModel, isOppoModel, isOppoTabletModel, isRealmeModel} from "../common/android-model";
import {isOlder} from "../common/version";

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

// Whether a pane opens is for `canOpenSetting()` to say. `setting()` picks the table by version.
export const SETTING_URL: Record<'android' | 'windows' | 'macos' | 'macos13', Record<SettingType, string>> = {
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
        // Browser:     All browsers on Windows
        // Version:     Windows 10 and 11
        // Bug:         `ms-settings:system` is known from Windows 11 24H2 on. Before, Settings opened on its first page.
        // Rationale:   So the first page is asked for everywhere. Read in the Settings app of 1507 to 25H2.
        // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings
        general: 'ms-settings:',
        network: 'ms-settings:network',
        display: 'ms-settings:display',
        appearance: 'ms-settings:colors',
        accessibility: 'ms-settings:easeofaccess',
        // Browser:     All browsers on Windows
        // Version:     Windows 10
        // Bug:         `ms-settings:batterysaver` opens the first page of Settings on a PC without a battery.
        // Rationale:   "Power & sleep" opens on every PC. On Windows 11 both are the same page. Read, not run.
        // Sources:     https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings
        battery: 'ms-settings:powersleep',
        datetime: 'ms-settings:dateandtime',
        language: 'ms-settings:regionlanguage',
        accounts: 'ms-settings:emailandaccounts',
        storage: 'ms-settings:storagesense',
    },
    macos: {
        // Browser:     All browsers on macOS
        // Version:     macOS 10.10 to 12, and later ones whose version is not told
        // Bug:         From 13 on the old ids of General and Storage lead nowhere. The other old ids still lead to a page.
        // Rationale:   So both have the id of 13. System Preferences shows all panes for one it does not know. Read, not run.
        // Sources:     https://github.com/bvanpeski/SystemPreferences/blob/main/macos_preferencepanes-Ventura.md
        general: 'x-apple.systempreferences:com.apple.systempreferences.GeneralSettings',
        network: 'x-apple.systempreferences:com.apple.preference.network',
        display: 'x-apple.systempreferences:com.apple.preference.displays',
        appearance: 'x-apple.systempreferences:com.apple.preference.general',
        accessibility: 'x-apple.systempreferences:com.apple.preference.universalaccess',
        battery: 'x-apple.systempreferences:com.apple.preference.battery',
        datetime: 'x-apple.systempreferences:com.apple.preference.datetime',
        language: 'x-apple.systempreferences:com.apple.Localization',
        accounts: 'x-apple.systempreferences:com.apple.preferences.internetaccounts',
        storage: 'x-apple.systempreferences:com.apple.settings.Storage',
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

// "Battery optimization", for phones that close the battery screen when a browser opens it.
const ANDROID_BATTERY_OPTIMIZATION_URL: string = 'intent:#Intent;action=android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS;end';

// "About device", for phones whose storage screen is closed to browsers.
const ANDROID_DEVICE_INFO_URL: string = 'intent:#Intent;action=android.settings.DEVICE_INFO_SETTINGS;end';

// The Battery pane of macOS 10.10.
export const MACOS_ENERGY_SAVER_URL: string = 'x-apple.systempreferences:com.apple.preference.energysaver';

// The addresses to try in turn. A second one follows for the storage of three makers alone.
export function getAndroidSettingURLs(type: SettingType, version: string): string[] {
    const model: string = getAndroidModel() || '';

    // Browser:     All browsers on phones of OnePlus, Oppo and Realme
    // Version:     Android ≥ 14
    // Bug:         The storage screen is closed to browsers.
    // Rationale:   "About device" shows it, so it follows. Run on 14 to 16, read in 17 of Oppo and Realme.
    // Sources:     Own runs of 2026-12-24 and 2026-12-29
    //              https://dumps.tadiphone.dev/dumps/oppo/op5e8bl1
    if (type === 'storage' && (isOnePlusModel(model) || isOppoModel(model) || isRealmeModel(model) || isOppoTabletModel(model) || isChineseOppoModel(model)) && !isOlder(version, '14')) {
        // Browser:     UC Browser (Android)
        // Version:     All versions
        // Bug:         It asks before every address, and the page hears nothing, so the next one would come under the question.
        // Rationale:   It opens the closed storage screen too, so that address is enough. Read in 15.4.1, not run.
        // Sources:     Own reading of 2026-12-28
        if (/\bucbrowser\//i.test(PlatformKit.userAgent)) return [SETTING_URL.android[type]];

        return [SETTING_URL.android[type], ANDROID_DEVICE_INFO_URL];
    }

    // Browser:     All browsers on phones of Oppo and Realme
    // Version:     Android 14
    // Bug:         The battery screen slides in and closes at once, so the promise resolves with nothing left open.
    // Rationale:   "Battery optimization" stays open, and from 15 the battery screen does too. Run on both makers.
    // Sources:     Own runs of 2026-12-24
    if (type === 'battery' && (isOppoModel(model) || isRealmeModel(model)) && !isOlder(version, '14') && isOlder(version, '15')) return [ANDROID_BATTERY_OPTIMIZATION_URL];

    return [SETTING_URL.android[type]];
}

export function isSettingType(type: SettingType): boolean {
    return Object.prototype.hasOwnProperty.call(SETTING_URL.android, type);
}
