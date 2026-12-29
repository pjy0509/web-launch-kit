import PlatformKit, {type HighEntropyValues} from "web-platform-kit";
import {getGlobal, NavigatorLike} from "./get-global";

const NAVIGATOR: NavigatorLike | undefined = getGlobal().navigator;

// Until then a model may still be told. `true` at once without Client Hints, as in Firefox and on a plain http page.
let CLIENT_HINTS_SETTLED: boolean = typeof NAVIGATOR === 'undefined' || !('userAgentData' in NAVIGATOR);

function getStatedAndroidModel(): string {
    // Browser:     Chromium browsers (Chrome from 110) and Firefox on Android
    // Version:     All versions
    // Bug:         The user agent has "K", "Mobile" or "Tablet" where others have the model, as in "Android 10; K".
    // Rationale:   Chromium tells the model by its Client Hints instead (see getAndroidModel), Firefox not at all.
    // Sources:     https://www.chromium.org/updates/ua-reduction/
    //              https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/User-Agent/Firefox

    // Browser:     HeyTapBrowser, UC Browser, Phoenix and HiBrowser on Android
    // Version:     All versions
    // Bug:         A language stands between the version and the model, as in "Android 14; es-es; 2409BRN2CY".
    // Rationale:   Skipped, else it would be taken for the model. UC Browser was run, the others are from published user agents.
    // Sources:     https://deviceatlas.com/blog/mobile-browser-user-agent-strings
    //              Own run of UC Browser 15.4.1, 2026-12-29
    const matched: RegExpExecArray | null = /android [\d.]+; (?:[a-z]{2}(?:[-_][a-z]{2})?; )?([^;)]+?)(?: build\/[^;)]*)?[;)]/i.exec(PlatformKit.userAgent);

    return matched === null || /^(?:k|mobile|tablet)$/i.test(matched[1]) ? '' : matched[1];
}

export function awaitAndroidModel(): void {
    PlatformKit.whenReady(function (): void {
        CLIENT_HINTS_SETTLED = true;
    });
}

// `''` if not told, `null` if it may still be. Read at every call, as in "Desktop site" the hints can come after `ready`.
export function getAndroidModel(): string | null {
    const stated: string = getStatedAndroidModel();

    if (stated !== '') return stated;

    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    if (values !== null) return values.model;

    return CLIENT_HINTS_SETTLED ? '' : null;
}

// Names from Google's list of devices, read on 2026-12-24.
// https://storage.googleapis.com/play_public/supported_devices.csv

// All 59 OnePlus phones among the CPH models, which Oppo uses too. One that came later is taken for an Oppo.
const ONEPLUS_CPH_MODEL: RegExp = /^cph(?:23(?:81|99)|24(?:0[19]|1[13579]|23|4[79]|5[19]|6[57]|87|9[13])|25(?:1[35]|51|73|8[135])|26(?:0[59]|1[139]|21|4[579]|5[35]|6[13]|91)|27(?:0[79]|1[79]|23|4[579]|6[79]|71|9[35])|280[57]|29(?:43|55|71|93))$/i;

// Also IV, KB, LE, MT or NE, 2 and three digits, as in LE2113: the phones from the 8T to the 10. The list gives them to OnePlus alone.
export function isOnePlusModel(model: string): boolean {
    return ONEPLUS_CPH_MODEL.test(model) || /^(?:iv|kb|le|mt|ne)2\d{2}[1-9]$/i.test(model);
}

// Phones for China, as in PJD110 and PGEM10, and those of OnePlus that end in 0, as in LE2110. The list gives them to Oppo and OnePlus alone.
export function isChineseOppoModel(model: string): boolean {
    return /^(?:p[a-z]{2}(?:1[1-5]|[mt]\d)|(?:kb|le|mt|ne)2\d{2})0$/i.test(model);
}

// CPH and digits, which OnePlus has too, and in Japan OPG07 or A501OP. The list gives them to Oppo and OnePlus alone.
export function isOppoModel(model: string): boolean {
    return /^(?:cph\d|opg\d{2}$|a\d0\dop$)/i.test(model) && !isOnePlusModel(model);
}

// OPD2 and three digits, as in OPD2402. The list gives them to Oppo and OnePlus alone, which nothing tells apart.
export function isOppoTabletModel(model: string): boolean {
    return /^opd2\d{3}$/i.test(model);
}

// RMX and digits, on tablets RMP. The list gives them to Realme and Oppo.
export function isRealmeModel(model: string): boolean {
    return /^rm[xp]\d/i.test(model);
}

// V2 and three digits. The list gives them to Vivo alone, iQOO and Jovi included.
export function isVivoModel(model: string): boolean {
    return /^v2\d{3}(?!\d)/i.test(model);
}

// 2, three to seven digits and a letter, also with an M before. The list has 14 devices of other brands among them.
// Since the Xiaomi 17T also as in M610BB, in Japan XIG07 or A402XM: Xiaomi and Redmi alone.
export function isXiaomiModel(model: string): boolean {
    // Browser:     Mi Browser on Android
    // Version:     All versions
    // Bug:         The user agent has the phone's name in place of the model, as in "Xiaomi 13T Pro".
    // Rationale:   So the names Xiaomi, Redmi, POCO and Mi count too. From published user agents, not run.
    // Sources:     https://deviceatlas.com/blog/mobile-browser-user-agent-strings
    return /^(?:m?2\d{3,7}[a-z]|m\d{3}[a-f]{2}$|xig\d{2}$|a\d0\dxm$|(?:xiaomi|redmi|poco|mi) )/i.test(model);
}

// Three letters, perhaps a digit, and a name such as NX9 or AN00. The list has 22 devices of other brands among them, all far older than Android 14.
export function isHonorModel(model: string): boolean {
    // Browser:     All browsers on Android
    // Version:     All versions
    // Bug:         Other makers use such names too, as Newland does with NLS-N7, which gets Android 15.
    // Rationale:   So eight first letters of others are left out, which no Honor or Huawei has. The other makers' rest is too old.
    // Sources:     https://storage.googleapis.com/play_public/supported_devices.csv
    //              https://www.newland-id.com/en/newland-emea-mobilecomputers-aer-android-roadmap-copy/
    return /^(?!nls|gas|blk|aix|kaz|dcg|hpp|gne)[a-z]{3}\d?-(?:a?[nl]|[nl]x)\d/i.test(model);
}

export function isPixelModel(model: string): boolean {
    return /^pixel /i.test(model);
}

// Pixel 4 and 4 XL, not 4a.
export function isPixel4Model(model: string): boolean {
    return /^pixel 4(?: xl)?$/i.test(model);
}
