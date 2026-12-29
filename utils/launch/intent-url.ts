import PlatformKit from "web-platform-kit";
import {decodeASCII, escapeURIComponentString} from "../common/text";
import {isFirefoxAndroid, isOlder} from "../common/version";
import {IntentInfo} from "../types";

// Whether an intent must not carry a web page as its `S.browser_fallback_url`.
export function isIntentFallbackUnsafe(): boolean {
    // Browser:     Firefox (Android)
    // Version:     79 ≤ v
    // Bug:         With "Open links in apps" off, the default up to 134, the fallback opens although the app is installed.
    // Rationale:   With "Ask", the default from 135, Play comes first for a missing app. The scheme opens the app with every setting.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L116-L120
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L176-L202
    return isFirefoxAndroid('79.0');
}

// Takes the web page out of an intent to run it alone, and `package=`, with which Firefox opens Google Play for a missing app.
// The package stays if the page is that app's on Google Play. An intent for a web address stays whole, or any browser takes it.
export function cutIntentFallback(intent: string): string {
    const parsed: IntentInfo = parseIntentURL(intent);

    if (typeof parsed.fallback === 'undefined' || /^intent:https?:|;scheme=https?;/i.test(intent)) return intent;

    const index: number = intent.indexOf('#Intent;');
    const play: RegExpExecArray | null = /^https?:\/\/play\.google\.com\/store\/apps\/details\?(?:(?:hl|gl)=[^&]*&)*id=([^&#]+)(?:&(?:hl|gl)=[^&#]*)*$/i.exec(parsed.fallback);

    return intent.substring(0, index) + intent.substring(index).replace(play !== null && play[1] === parsed.packageName ? /;S\.browser_fallback_url=[^;]*/g : /;(?:S\.browser_fallback_url|package)=[^;]*/g, '');
}

export function isIntentCrash(intent: string): boolean {
    // Browser:     Firefox (Android)
    // Version:     v < 61
    // Bug:         An intent with no data, no `package=` and no http(s) fallback crashes Firefox where no app takes it.
    // Rationale:   58.0.2 and 59.0 crashed on Android 9. The rest is from the source, where 48–50 do not crash.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_58_0_2_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java#L578
    //              https://github.com/mozilla-firefox/firefox/blob/FENNEC_61_0_RELEASE/mobile/android/base/java/org/mozilla/gecko/IntentHelper.java
    return isFirefoxAndroid() && isOlder(PlatformKit.browser.version, '61.0') && /^intent:#Intent;/i.test(intent) && !/;(?:scheme|package)=|;S\.browser_fallback_url=http/i.test(intent);
}

// Whether the intent opens just what the scheme opens: the same address, no condition but its package and the category BROWSABLE.
// Only a lower-case `scheme=` counts: Android tells the cases apart, and the URL Standard lower-cases that of a bare address.
export function isIntentOfScheme(intent: string, scheme: string): boolean {
    return parseIntentURL(intent).scheme === parseIntentURL(createIntentURL(scheme)).scheme
        && /#Intent;(?:(?:scheme=[a-z][a-z\d+.\-]*|package=[^;]*|action=android\.intent\.action\.VIEW|category=android\.intent\.category\.(?:BROWSABLE|DEFAULT)|S\.[^;]*);)*end;?$/.test(intent);
}

export function parseIntentURL(intent: string): IntentInfo {
    const parsed: IntentInfo = {};
    const split: string[] = intent.split('#Intent;');

    if (split.length !== 2) return parsed;

    const rest: string = split[0].replace(/^intent:/i, '');
    const parameterString: string = split[1].replace(/;?end\s*$/i, '');
    const parameters: string[] = parameterString.split(';');
    const extras: Record<string, string> = {};

    for (let i: number = 0; i < parameters.length; i++) {
        const part: string = parameters[i];
        const index: number = part.indexOf('=');

        if (index !== -1) extras[part.substring(0, index)] = part.substring(index + 1);
    }

    if (typeof extras['scheme'] !== 'undefined') {
        parsed.scheme = decodeASCII(extras['scheme']) + ':' + (rest.length > 0 ? rest : '//');
    }

    if (typeof extras['package'] !== 'undefined') parsed.packageName = decodeASCII(extras['package']);

    if (typeof extras['S.browser_fallback_url'] !== 'undefined') {
        let fallback: string = extras['S.browser_fallback_url'];

        try {
            fallback = decodeURIComponent(fallback);
        } catch (_: unknown) {
            fallback = decodeASCII(fallback);   // A page whose address is not in UTF-8.
        }

        if (/^https?:\/\//i.test(fallback)) parsed.fallback = fallback;
    }

    return parsed;
}

export function createIntentURL(scheme: string, packageName?: string, fallback?: string): string {
    // Android rebuilds the URL as `scheme` + ':' + what follows `intent:`, so only the scheme is cut off.
    const index: number = scheme.indexOf(':');
    const prefix: string = index === -1 ? scheme : scheme.substring(0, index);

    let intent: string = 'intent:' + (index === -1 ? '//' : scheme.substring(index + 1));

    intent += '#Intent;scheme=' + prefix + ';' + 'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;';

    if (typeof packageName !== 'undefined') intent += 'package=' + packageName + ';';
    if (typeof fallback === 'string') intent += 'S.browser_fallback_url=' + escapeURIComponentString(fallback) + ';';

    return intent + 'end';
}
