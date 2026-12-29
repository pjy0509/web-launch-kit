import PlatformKit, {type OS} from "web-platform-kit";
import {isWebURL, stripURL} from "../common/text";
import {isFirefoxAndroid} from "../common/version";
import {canOpenIntent, canOpenScheme, canOpenUniversal} from "../launch/can-open";
import {createLaunchError} from "../launch/errors";
import {INCOGNITO, isPrivateQuestionLost} from "../launch/incognito";
import {createIntentURL, cutIntentFallback, isIntentCrash, isIntentFallbackUnsafe, isIntentOfScheme, parseIntentURL} from "../launch/intent-url";
import {getDefaultTimeout, IOS_DEFAULT_TIMEOUT, MACOS_DEFAULT_TIMEOUT, WINDOWS_DEFAULT_TIMEOUT} from "../launch/timeouts";
import {AppOpenedBy, AppOpenOptions, IntentInfo, URLStringOrFallback} from "../types";
import {getProductId, getTrackId} from "./get-id";
import {appendStoreParams, createAppStoreURL, createWebStoreURL} from "./store-url";

export interface ResolvedOptions {
    candidates: [AppOpenedBy, URLStringOrFallback][];
    timeout: number;
    // Android's package name, given or parsed out of `intent`, for detectInstalled.
    packageName?: string;
}

// Whether one of the candidates is an address that asks for an app: an intent or a scheme, not a web page or a function.
function hasAppAddress(candidates: [AppOpenedBy, URLStringOrFallback][]): boolean {
    for (let i: number = 0; i < candidates.length; i++) {
        const url: URLStringOrFallback = candidates[i][1];

        if (typeof url === 'string' && !isWebURL(url)) return true;
    }

    return false;
}

export function resolveOptions(option: AppOpenOptions): ResolvedOptions {
    const resolved: [AppOpenedBy, URLStringOrFallback][] = [];
    const os: OS = PlatformKit.os.name;

    // Browser:     All browsers on Linux (ChromeOS, Tizen, webOS, KaiOS) and on an unknown system
    // Version:     All versions
    // Bug:         `AppOpenOptions` has no block for them, so no candidate can be built.
    // Rationale:   web-platform-kit calls them `linux` from 0.0.6, `unknown` before.
    // Sources:     Commit 5c0423e of this repository
    if (os === 'unknown' || os === 'linux') throw createLaunchError('unsupported-os', 'Cannot resolve app open options: unsupported or undetected OS. (userAgent: "' + PlatformKit.userAgent + '")', []);

    // common
    let scheme: string | undefined;
    let fallback: URLStringOrFallback | undefined;
    let allowAppStore: boolean | undefined;
    let allowWebStore: boolean | undefined;
    let allowScheme: boolean;
    let assumeAllowedInApp: boolean;
    let timeout: number | undefined;
    let language: string | undefined;
    let country: string | undefined;

    // android
    let intent: string | undefined;
    let packageName: string | undefined;
    let allowIntent: boolean = true;
    let skipScheme: boolean = false;
    let skipAppStore: boolean = false;

    // ios & macos
    let bundleId: string | undefined;
    let trackId: string | undefined;

    // ios
    let universal: string | undefined;

    // windows
    let packageFamilyName: string | undefined;
    let productId: string | undefined;

    // every store URL
    let storeParams: Record<string, string> | undefined;

    switch (os) {
        case 'android':
            if (typeof option.android === 'undefined') return {candidates: [], timeout: 0};

            // A private tab in which `market://` would be asked for in place of the app.
            const isPrivateTab: boolean = isPrivateQuestionLost() && INCOGNITO;

            allowIntent = option.android.allowIntent !== false;
            intent = stripURL(option.android.intent);
            scheme = stripURL(option.android.scheme);
            fallback = stripURL(option.android.fallback);
            packageName = option.android.packageName;
            assumeAllowedInApp = option.android.assumeAllowedInApp === true;
            allowAppStore = option.android.allowAppStore;
            allowWebStore = option.android.allowWebStore;
            allowScheme = canOpenScheme(assumeAllowedInApp);
            timeout = option.android.timeout;
            language = option.android.language;
            country = option.android.country;
            storeParams = option.android.storeParams;

            // intent ⭢ scheme / packageName / fallback
            if (typeof intent !== 'undefined' && (typeof scheme === 'undefined' || typeof packageName === 'undefined' || typeof fallback === 'undefined')) {
                const parsed: IntentInfo = parseIntentURL(intent);

                if (typeof parsed.scheme !== 'undefined' && typeof scheme === 'undefined') scheme = parsed.scheme;
                if (typeof parsed.packageName !== 'undefined' && typeof packageName === 'undefined') packageName = parsed.packageName;
                if (typeof parsed.fallback !== 'undefined' && typeof fallback === 'undefined') fallback = parsed.fallback;
            }

            // scheme / packageName / fallback ⭢ intent

            // Browser:     All browsers on Android (the bug was read in Chrome and Firefox)
            // Version:     All versions (Chrome read at 44, 57 and 133; Firefox from 41.0)
            // Bug:         An intent with `package=` and no http(s) fallback opens Google Play for a missing app, even with stores off.
            // Rationale:   So the package is named only where Play or an http(s) fallback is wanted.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L1091-L1118
            //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_162_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L162-L169

            // Browser:     All browsers on Android (the bug was read in Chrome)
            // Version:     All versions (read at 44, 57 and 133)
            // Bug:         An `S.browser_fallback_url` that is not http(s) is dropped, so Play is named by its https page.
            // Rationale:   From 57 Chrome opens the Play app from that page, in incognito not on 85–91.
            // Sources:     https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L564-L568
            //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/external_intents/android/java/src/org/chromium/components/external_intents/ExternalNavigationHandler.java#L630-L642

            // Browser:     Firefox (Android)
            // Version:     44 ≤ v
            // Bug:         As fallback, Play's page opens as a web page: without the app in 44–50, 57–68, 82–134, with it in 79–132.
            // Rationale:   Without the page Firefox opens Play itself (not 133). 41–43 keep it, or they crash if Play is missing (source, not run).
            // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_41_0b10_RELEASE/mobile/android/base/IntentHelper.java#L204
            //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX-ANDROID_133_0_RELEASE/mobile/android/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksUseCases.kt#L123-L127
            if (allowIntent && typeof scheme !== 'undefined' && typeof intent === 'undefined') {
                if (typeof fallback === 'string' && isWebURL(fallback)) {
                    // The URL Standard lower-cases the scheme of a bare address, so one with a capital opens its app only from an intent.
                    if (!isIntentFallbackUnsafe() || isWebURL(scheme)) intent = createIntentURL(scheme, packageName, fallback);
                    else if (/^[^:]*[A-Z]/.test(scheme)) intent = createIntentURL(scheme);
                } else if (typeof packageName !== 'undefined' && typeof fallback === 'undefined' && (allowAppStore || allowWebStore)) {
                    // The Play app that Firefox opens by itself gets no `storeParams`. To 68 the page carries them, from 79 the store candidates do,
                    // so the package is left out. A web address keeps it, as any browser would take the address otherwise,
                    // and so does a private tab without Play's page, where `market://` is left out and nothing else leads to Play.
                    const hasStoreParams: boolean = appendStoreParams('', storeParams) !== '';
                    const named: string = createIntentURL(scheme, packageName);
                    const isNamed: boolean = !hasStoreParams || isWebURL(scheme) || (isPrivateTab && !allowWebStore && isIntentOfScheme(named, scheme));

                    if (isFirefoxAndroid(hasStoreParams ? '79.0' : '44.0')) intent = isNamed ? named : createIntentURL(scheme);
                    else intent = createIntentURL(scheme, packageName, createWebStoreURL(packageName, os, language, country, storeParams));
                } else {
                    intent = createIntentURL(scheme);
                }
            } else if (typeof intent !== 'undefined' && isIntentFallbackUnsafe()) {
                intent = cutIntentFallback(intent);
            }

            if (typeof timeout === 'undefined') timeout = getDefaultTimeout();

            if (allowIntent && typeof intent !== 'undefined' && canOpenIntent() && !isIntentCrash(intent)) {
                const extras: string = intent.substring(intent.indexOf('#Intent;'));
                const hasFallback: boolean = /;S\.browser_fallback_url=http/i.test(extras);
                const appScheme: string | undefined = typeof scheme !== 'undefined' && allowScheme && !isWebURL(scheme) ? scheme : undefined;

                // A scheme that no app opens shows an error page in Firefox: always in 41–47, in 51–68 when fired a second after the tap.
                skipScheme = typeof appScheme !== 'undefined' && isFirefoxAndroid() && isIntentOfScheme(intent, appScheme);

                const hasOtherScheme: boolean = typeof appScheme !== 'undefined' && !skipScheme;

                // Browser:     Firefox (Android)
                // Version:     59 ≤ v < 69 and 79 ≤ v
                // Bug:         59–68: a scheme after the intent may show an error page. 79+: the intent's web page may open despite the app.
                // Rationale:   So the intent is left out and the scheme runs at once. 41–58 keep the old order, the intent first.
                // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_68_11_0_RELEASE/mobile/android/components/ContentDispatchChooser.js#L107-L114
                //              https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L116-L120
                if (!hasOtherScheme || !(isFirefoxAndroid('79.0') ? hasFallback : isFirefoxAndroid('59.0'))) {
                    resolved.push(['intent', intent]);

                    // Browser:     Firefox (Android)
                    // Version:     41 ≤ v (asks in a private tab from 44, in a normal one from 111)
                    // Bug:         Firefox may ask before it opens an app. The next app address covers or replaces that question, or is dropped.
                    // Rationale:   So a scheme with the intent's address is left out, and to 110 `market://` where Firefox opens Play itself,
                    //              in a private tab also where the intent carries a web page.
                    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1173147
                    //              https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L107
                    skipAppStore = isFirefoxAndroid() && !isFirefoxAndroid('111.0') && !hasOtherScheme && /;package=/.test(extras) && (!hasFallback || isPrivateTab);
                }
            }

            if (typeof scheme !== 'undefined' && allowScheme && !skipScheme) resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);

            // After an app address, Play's page opens behind the question and leaves it up (not in 79–110 with "Open links in apps" on).
            // Without `allowWebStore`, `market://` stays as the only way to a missing app.
            if (isPrivateTab && allowWebStore && hasAppAddress(resolved)) skipAppStore = true;

            if (typeof packageName !== 'undefined') {
                if (allowAppStore && allowScheme && !skipAppStore) resolved.push(['store', createAppStoreURL(packageName, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(packageName, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout, packageName: packageName};
        case 'ios':
            if (typeof option.ios === 'undefined') return {candidates: [], timeout: 0};

            universal = stripURL(option.ios.universal);
            scheme = stripURL(option.ios.scheme);
            fallback = stripURL(option.ios.fallback);
            bundleId = option.ios.bundleId;
            trackId = option.ios.trackId;
            assumeAllowedInApp = option.ios.assumeAllowedInApp === true;
            allowAppStore = option.ios.allowAppStore;
            allowWebStore = option.ios.allowWebStore;
            allowScheme = canOpenScheme(assumeAllowedInApp);
            timeout = option.ios.timeout;
            language = option.ios.language;
            country = option.ios.country;
            storeParams = option.ios.storeParams;

            // The lookup blocks the main thread, so it runs only when a store candidate can use it.
            if (typeof bundleId !== 'undefined' && typeof trackId === 'undefined' && ((allowAppStore && allowScheme) || allowWebStore)) trackId = getTrackId(bundleId);

            if (typeof timeout === 'undefined') timeout = IOS_DEFAULT_TIMEOUT;

            if (typeof universal !== 'undefined' && canOpenUniversal(assumeAllowedInApp)) resolved.push(['universal', universal]);
            if (typeof scheme !== 'undefined' && allowScheme) resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof trackId !== 'undefined') {
                if (allowAppStore && allowScheme) resolved.push(['store', createAppStoreURL(trackId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(trackId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
        case 'windows':
            if (typeof option.windows === 'undefined') return {candidates: [], timeout: 0};

            scheme = stripURL(option.windows.scheme);
            fallback = stripURL(option.windows.fallback);
            packageFamilyName = option.windows.packageFamilyName;
            productId = option.windows.productId;
            allowAppStore = option.windows.allowAppStore;
            allowWebStore = option.windows.allowWebStore;
            timeout = option.windows.timeout;
            language = option.windows.language;
            country = option.windows.country;
            storeParams = option.windows.storeParams;

            if (typeof packageFamilyName !== 'undefined' && typeof productId === 'undefined' && (allowAppStore || allowWebStore)) productId = getProductId(packageFamilyName, language, country);

            if (typeof timeout === 'undefined') timeout = WINDOWS_DEFAULT_TIMEOUT;

            if (typeof scheme !== 'undefined') resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof productId !== 'undefined') {
                if (allowAppStore) resolved.push(['store', createAppStoreURL(productId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(productId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
        case 'macos':
            if (typeof option.macos === 'undefined') return {candidates: [], timeout: 0};

            scheme = stripURL(option.macos.scheme);
            fallback = stripURL(option.macos.fallback);
            bundleId = option.macos.bundleId;
            trackId = option.macos.trackId;
            allowAppStore = option.macos.allowAppStore;
            allowWebStore = option.macos.allowWebStore;
            timeout = option.macos.timeout;
            language = option.macos.language;
            country = option.macos.country;
            storeParams = option.macos.storeParams;

            if (typeof bundleId !== 'undefined' && typeof trackId === 'undefined' && (allowAppStore || allowWebStore)) trackId = getTrackId(bundleId);

            if (typeof timeout === 'undefined') timeout = MACOS_DEFAULT_TIMEOUT;

            if (typeof scheme !== 'undefined') resolved.push(['scheme', scheme]);
            if (typeof fallback !== 'undefined') resolved.push(['fallback', fallback]);
            if (typeof trackId !== 'undefined') {
                if (allowAppStore) resolved.push(['store', createAppStoreURL(trackId, os, storeParams)]);
                if (allowWebStore) resolved.push(['store', createWebStoreURL(trackId, os, language, country, storeParams)]);
            }

            return {candidates: resolved, timeout: timeout};
    }
}
