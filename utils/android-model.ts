import PlatformKit from "web-platform-kit";
import {getGlobal, NavigatorLike} from "./get-global";

// Not in the DOM types: the part of `navigator.userAgentData` read here.
interface UserAgentDataLike {
    getHighEntropyValues?(hints: string[]): Promise<{ model?: string }>;
}

interface NavigatorWithUserAgentData extends NavigatorLike {
    userAgentData?: UserAgentDataLike;
}

const NAVIGATOR: NavigatorWithUserAgentData | undefined = getGlobal().navigator;

// The phone's model by its Client Hints: `''` where it is not told, `null` until the browser answers. Asked only where the user agent hides it.
let ANDROID_MODEL: string | null = '';

function getStatedAndroidModel(): string {
    // Browser:     Chromium browsers (Chrome from 110) and Firefox on Android
    // Version:     All versions
    // Bug:         The user agent has "K", "Mobile" or "Tablet" where others have the model, as in "Android 10; K" and "Android 13; Mobile".
    // Rationale:   Chromium tells the model by its Client Hints instead (see readAndroidModel), Firefox not at all.
    // Sources:     https://www.chromium.org/updates/ua-reduction/
    //              https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/User-Agent/Firefox

    // Browser:     HeyTapBrowser (Oppo, OnePlus, Realme), UC Browser, Phoenix and HiBrowser on Android
    // Version:     All versions
    // Bug:         A language stands between the version and the model, as in "Android 14; es-es; 2409BRN2CY".
    // Rationale:   Skipped, else it would be taken for the model. From published user agents; these browsers were not run.
    // Sources:     https://deviceatlas.com/blog/mobile-browser-user-agent-strings
    const matched: RegExpExecArray | null = /android [\d.]+; (?:[a-z]{2}(?:[-_][a-z]{2})?; )?([^;)]+?)(?: build\/[^;)]*)?[;)]/i.exec(PlatformKit.userAgent);

    return matched === null || /^(?:k|mobile|tablet)$/i.test(matched[1]) ? '' : matched[1];
}

export function readAndroidModel(): void {
    if (PlatformKit.os.name !== 'android' || getStatedAndroidModel() !== '') return;
    if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.userAgentData === 'undefined' || typeof NAVIGATOR.userAgentData.getHighEntropyValues === 'undefined') return;

    ANDROID_MODEL = null;

    NAVIGATOR.userAgentData.getHighEntropyValues(['model']).then(function (values: { model?: string }): void {
        ANDROID_MODEL = values.model || '';
    }, function (): void {
        ANDROID_MODEL = '';
    });
}

export function getAndroidModel(): string | null {
    return getStatedAndroidModel() || ANDROID_MODEL;
}

// The model names below are from Google's list of devices, read on 2026-12-24: https://storage.googleapis.com/play_public/supported_devices.csv
// A function knows only the form of name it describes. Other models of the same maker, such as LE2113 of an older OnePlus, get `false`.

// The OnePlus phones among the models in CPH, which Oppo uses too: all 59 of the list. One that came later is taken for an Oppo.
const ONEPLUS_CPH_MODEL: RegExp = /^cph(?:23(?:81|99)|24(?:0[19]|1[13579]|23|4[79]|5[19]|6[57]|87|9[13])|25(?:1[35]|51|73|8[135])|26(?:0[59]|1[139]|21|4[579]|5[35]|6[13]|91)|27(?:0[79]|1[79]|23|4[579]|6[79]|71|9[35])|280[57]|29(?:43|55|71|93))$/i;

export function isOnePlusModel(model: string): boolean {
    return ONEPLUS_CPH_MODEL.test(model);
}

// CPH and digits. The list gives them to Oppo and OnePlus alone.
export function isOppoModel(model: string): boolean {
    return /^cph\d/i.test(model) && !isOnePlusModel(model);
}

// RMX and digits. The list gives them to Realme and Oppo.
export function isRealmeModel(model: string): boolean {
    return /^rmx\d/i.test(model);
}

// V2 and three digits. The list gives them to Vivo alone, iQOO and Jovi included.
export function isVivoModel(model: string): boolean {
    return /^v2\d{3}(?!\d)/i.test(model);
}

// 2, three to seven digits and a letter, also with an M before: Redmi and POCO included, and 14 devices of other brands.
export function isXiaomiModel(model: string): boolean {
    // Browser:     Mi Browser on Android
    // Version:     All versions
    // Bug:         The user agent has the phone's name in place of the model, as in "Xiaomi 13T Pro".
    // Rationale:   So the names Xiaomi, Redmi, POCO and Mi count too. From published user agents; this browser was not run.
    // Sources:     https://deviceatlas.com/blog/mobile-browser-user-agent-strings
    return /^(?:m?2\d{3,7}[a-z]|(?:xiaomi|redmi|poco|mi) )/i.test(model);
}

export function isPixelModel(model: string): boolean {
    return /^pixel /i.test(model);
}

// Pixel 4 and 4 XL, not 4a.
export function isPixel4Model(model: string): boolean {
    return /^pixel 4(?: xl)?$/i.test(model);
}
