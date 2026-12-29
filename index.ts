import packageJSON from "./package.json" with {type: 'json'};
import {app} from "./utils/app/open-app";
import {getProductIdAsync, getTrackIdAsync} from "./utils/app/get-id";
import {awaitAndroidModel} from "./utils/common/android-model";
import {getGlobal, NavigatorLike} from "./utils/common/get-global";
import {mail, message, telephone} from "./utils/contact";
import {filepicker} from "./utils/filepicker/open-filepicker";
import {canOpenIntent, canOpenUniversal} from "./utils/launch/can-open";
import {isIncognitoPromptLost, isPrivateQuestionLost, readIncognito} from "./utils/launch/incognito";
import {DEBUG, setDebug} from "./utils/launch/open-url";
import {map} from "./utils/map";
import {canOpenSetting} from "./utils/setting/can-open-setting";
import {setting} from "./utils/setting/open-setting";
import {SettingType} from "./utils/setting/setting-urls";
import LaunchKitInstance, {UserActivationState} from "./utils/types";
import {canEscapeWebview} from "./utils/webview/escape-door";
import {escapeWebview} from "./utils/webview/escape-webview";

const NAVIGATOR: NavigatorLike | undefined = getGlobal().navigator;

const LaunchKit: LaunchKitInstance = {
    SettingType: SettingType,
    version: packageJSON.version,

    get debug(): boolean {
        return DEBUG;
    },

    set debug(value: boolean) {
        setDebug(value === true);
    },

    utils: {
        get canOpenIntent(): boolean {
            return canOpenIntent();
        },

        get canOpenUniversal(): boolean {
            return canOpenUniversal();
        },

        canOpenSetting(type: SettingType): boolean {
            return canOpenSetting(type);
        },

        get canEscapeWebview(): boolean {
            return canEscapeWebview();
        },

        get userActivation(): UserActivationState {
            // See isUserActivationActive.
            if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.userActivation === 'undefined') return 'unknown';
            if (NAVIGATOR.userActivation.isActive) return 'active';

            return NAVIGATOR.userActivation.hasBeenActive ? 'sticky' : 'none';
        },

        getTrackId: getTrackIdAsync,
        getProductId: getProductIdAsync,
    },

    app: app,
    telephone: telephone,
    message: message,
    mail: mail,
    map: map,
    filepicker: filepicker,
    setting: setting,
    escapeWebview: escapeWebview,
};

// Asked before the first tap too, as an answer that comes after the first timeout is too late.
if (isIncognitoPromptLost() || isPrivateQuestionLost()) readIncognito();

awaitAndroidModel();

export {SettingType};
export type {
    OpenPickerStartIn,
    AppOpenedBy,
    LaunchErrorCode,
    EscapeWebviewRoute,
    UserActivationState,
    EscapeWebviewResult,
    LaunchAttempt,
    LaunchError,
    AppInfo,
    AndroidAppInfo,
    IOSAppInfo,
    WindowsAppInfo,
    MacOSAppInfo,
    AppOpenOptions,
    TelephoneOptions,
    MessageOptions,
    MailOptions,
    FilepickerOptions,
    MapOptions,
    EscapeWebviewOptions,

} from "./utils/types";
export {default as LaunchKitInstance} from "./utils/types"

export default LaunchKit;
