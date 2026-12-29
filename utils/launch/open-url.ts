import PlatformKit from "web-platform-kit";
import EventKit from "web-event-kit";
import {createHiddenElement} from "../common/create-hidden-element";
import {getGlobal, GlobalLike} from "../common/get-global";
import {getTopmostWindow} from "../common/get-topmost-window";
import {dispatchClickEvent, hasFocus, isDocumentHidden, isUserActivationActive, isUserActivationSticky, resolveEventBinding, resolveFocusEventConfig, restoreFocus} from "../common/page";
import {decodeASCII} from "../common/text";
import {EventBinding, FocusEventConfig, OpenURLBehaviour} from "../types";

const GLOBAL: GlobalLike = getGlobal();

export let DEBUG: boolean = false;

export function setDebug(value: boolean): void {
    DEBUG = value;
}

const SCRIPT_URL_PATTERN: RegExp = /^(?:javascript|vbscript|data):/i;

// A URL that runs script instead of opening something, here or in the browser an `intent:` hands it to.
// URL parsers skip control characters and spaces before the scheme, tabs and line breaks inside it: all are dropped first.
export function isScriptURL(url: string): boolean {
    const target: string = url.replace(/[\u0000-\u0020]+/g, '');

    if (!/^intent:/i.test(target)) return SCRIPT_URL_PATTERN.test(target);

    // Android opens the decoded `scheme=` + ':' + what follows `intent:`, or without a `scheme=` only the latter.
    // https://developer.android.com/reference/android/content/Intent#parseUri(java.lang.String,%20int)
    const clauses: string[] = target.substring(target.lastIndexOf('#') + 1).split(';');
    let hasScheme: boolean = false;

    for (let i: number = 0; i < clauses.length; i++) {
        if (clauses[i].indexOf('scheme=') !== 0) continue;
        if (SCRIPT_URL_PATTERN.test(decodeASCII(clauses[i].substring(7)) + ':')) return true;

        hasScheme = true;
    }

    return !hasScheme && SCRIPT_URL_PATTERN.test(target.substring(7));
}

function isNudgeHarmful(): boolean {
    // Browser:     All Blink browsers and WebViews on Android
    // Version:     Chrome ≥ 28, WebView ≥ 30 (Android 4.4)
    // Bug:         The iframe opens the app a second time from a WebView, and closes the incognito prompt from Chrome 111.
    // Rationale:   Blink opens the app from the navigation alone. Run from WebView 53, not at the lower end.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/main/browsers/chrome_android.json
    //              https://developer.android.com/about/versions/kitkat

    // Browser:     Firefox (Android)
    // Version:     All versions
    // Bug:         To 84 the iframe opens the app a second time. In a private tab of 79 and 80 it can crash Firefox.
    // Rationale:   From 85 an address from an iframe that nobody tapped opens nothing, so no version needs the iframe.
    // Sources:     https://github.com/mozilla-mobile/android-components/blob/v70.0.20/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksInterceptor.kt#L78-L79
    //              Own runs of 2026-12-25
    return PlatformKit.os.name === 'android' && (PlatformKit.engine.name === 'blink' || PlatformKit.engine.name === 'gecko');
}

// The address without what URL parsers drop: blanks and control characters before it, tabs and line breaks anywhere.
function cleanURL(url: string): string {
    return url.replace(/^[\u0000-\u0020]+|[\t\n\r]+/g, '');
}

// Whether the address names an app. A path or a web address would load in the hidden iframe as well as in the page.
function isAppURL(url: string): boolean {
    return /^(?!https?:)[a-z][a-z\d+.-]*:/i.test(cleanURL(url));
}

// Whether the hidden iframe opens the address of an app alone, without a navigation of the page.
function isIframeEnough(): boolean {
    // Browser:     Safari (macOS)
    // Version:     v ≥ 10
    // Bug:         Safari asks before every app since macOS 10.12.2, and twice if page and iframe both fire.
    // Rationale:   The iframe alone asks once. The event that tells if a `frame-src` stopped it is from 10. Not run on 10.0.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/SecurityPolicyViolationEvent.json
    //              Own runs of 2026-12-25
    return PlatformKit.os.name === 'macos' && PlatformKit.browser.name === 'safari' && typeof GLOBAL.SecurityPolicyViolationEvent !== 'undefined';
}

// Whether a `securitypolicyviolation` event is about this address in an iframe.
function isFrameBlocked(event: Event, url: string): boolean {
    if (!('violatedDirective' in event) || !('blockedURI' in event)) return false;
    if (!/^(?:frame|child|default)-src/.test(String(event.violatedDirective))) return false;

    // A policy that only reports lets the iframe through.
    if ('disposition' in event && event.disposition === 'report') return false;

    // Safari 11.1 gives "maps://" for `maps://…`, 15.6 and 27 give "null". Without the slashes, from the source: the bare scheme.
    // https://github.com/WebKit/WebKit/blob/WebKit-7624.1.16.11.4/Source/WebCore/page/csp/ContentSecurityPolicy.cpp#L858-L889
    const blocked: string = String(event.blockedURI).toLowerCase();
    const scheme: string = cleanURL(url).split(':')[0].toLowerCase();

    return blocked === 'null' || blocked === '' || blocked.indexOf(scheme) === 0;
}

// Whether the page loses its focus, and stays visible, while the browser asks "Open in …?".
function isQuestionBlurring(): boolean {
    // Browser:     Safari (iOS)
    // Version:     All versions
    // Bug:         "Open in …?" and the alert for an invalid address leave the page visible, so the time ran out.
    // Rationale:   Both take the focus and hand it back with the answer. From the source no `blur` comes before iOS 12.2.
    // Sources:     https://github.com/WebKit/WebKit/commit/2747cb6c4cb69c1cbdb7a1b78022e2211f974f0e
    //              Own runs of 2026-12-25
    return PlatformKit.os.name === 'ios' && PlatformKit.browser.name === 'safari';
}

export function openURL(tried: number, url: string, timeout: number, behaviour: OpenURLBehaviour = {}): Promise<void> {
    if (isScriptURL(url)) return Promise.reject();

    const unverified: boolean = behaviour.unverified === true;
    const anchor_: boolean = behaviour.anchor === true;
    const nudge: boolean = isAppURL(url) && !anchor_ && !isNudgeHarmful();
    const config: FocusEventConfig = resolveFocusEventConfig();
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;
    // A script in <head> runs before there is a body to put the iframe in.
    let framed: boolean = nudge && topDocument.body !== null && isIframeEnough();
    let anchor: HTMLAnchorElement | undefined = undefined;
    let iframe: HTMLIFrameElement | undefined = undefined;

    function open(): void {
        // Browser:     Cordova apps (Android and iOS)
        // Version:     All versions
        // Bug:         An address opened without `_system` stays in the app.
        // Rationale:   Cordova documents `_system` as the system's web browser, without a word on custom schemes. Not run.
        // Sources:     https://cordova.apache.org/docs/en/latest/reference/cordova-plugin-inappbrowser/
        if (typeof GLOBAL.cordova !== 'undefined' && GLOBAL.cordova !== null) {
            if (typeof GLOBAL.cordova.InAppBrowser !== 'undefined') {
                // Needs `cordova plugin add cordova-plugin-inappbrowser`.
                GLOBAL.cordova.InAppBrowser.open(url, '_system');
            } else if (typeof GLOBAL.open === 'function') {
                GLOBAL.open(url, '_system');
            }

            return;
        }

        // `location.href` or an anchor click: no source or run shows a browser that lets only one through without a gesture.
        if (framed) {
            // The iframe below opens it.
        } else if (topDocument.body === null || (!anchor_ && (isUserActivationActive() || isUserActivationSticky() || tried === 0))) {
            // Without a body there is no place for an anchor either.
            top.location.href = url;
        } else {
            try {
                anchor = createHiddenElement('a');
                anchor.href = url;
                topDocument.body.appendChild(anchor);

                dispatchClickEvent(anchor, top);
            } catch (_: unknown) {
            } finally {
                if (typeof anchor !== 'undefined') {
                    try {
                        topDocument.body.removeChild(anchor);
                    } catch (_: unknown) {
                    }
                }
            }
        }

        // Browser:     Every browser but Blink and Gecko on Android: see isNudgeHarmful
        // Version:     All versions
        // Bug:         The navigation above may be ignored, so a custom scheme is fired once more in a hidden iframe.
        // Rationale:   On record only Safari from 10 on macOS needs it (see isIframeEnough). No measurement behind 500.
        // Sources:     https://web.archive.org/web/20150203031713/https://developer.chrome.com/multidevice/android/intents
        if (!nudge) return;

        try {
            iframe = createHiddenElement('iframe');
            iframe.src = url;
            topDocument.body.appendChild(iframe);

            // The question belongs to this iframe, so the iframe stays until the user has answered.
            if (framed) return;

            setTimeout(function (): void {
                if (typeof iframe !== 'undefined') {
                    try {
                        topDocument.body.removeChild(iframe);
                    } catch (_: unknown) {
                    }
                }
            }, 500);

            return;
        } catch (_: unknown) {
        }
    }

    if (unverified) {
        return new Promise<void>(function (resolve: () => void, reject: () => void): void {
            try {
                open();
                resolve();
            } catch (_: unknown) {
                reject();
            }
        });
    }

    return new Promise<void>(function (resolve: () => void, reject: () => void): void {
        // A launch from the DevTools console leaves the page without focus. Only the developer can hand it back, by pressing resume.
        if (DEBUG) debugger;

        const blurBinding: EventBinding = resolveEventBinding(config.blur);
        const focusBinding: EventBinding = resolveEventBinding(config.focus);
        const visibilityBinding: EventBinding = resolveEventBinding(config.visibilitychange);
        const blurring: boolean = isQuestionBlurring();
        // In a frame of the same origin the question takes the focus from the frame's own window, and `top` hears nothing.
        const inner: WindowProxy | undefined = (framed || blurring) && GLOBAL.window !== top ? GLOBAL.window : undefined;
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        let probe: HTMLIFrameElement | undefined;
        let left: boolean = false;
        let blocked: boolean = false;
        let resolved: boolean = false;

        function startTimer(): void {
            timeoutId = setTimeout(ontimeout, timeout);
        }

        function stopTimer(): void {
            if (typeof timeoutId === 'undefined') return;

            clearTimeout(timeoutId);

            timeoutId = undefined;
        }

        function removeProbe(): void {
            if (typeof probe === 'undefined') return;

            probe.onload = null;

            try {
                topDocument.body.removeChild(probe);
            } catch (_: unknown) {
            }

            probe = undefined;
        }

        function cleanup(): void {
            stopTimer();
            removeProbe();

            try {
                if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onblur);
                if (focusBinding.configured) EventKit.remove(focusBinding.target, focusBinding.type, onfocus);
                if (visibilityBinding.configured) EventKit.remove(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                if (navigationPagehide) EventKit.remove(top, 'pagehide', onpagehide);
                if (framed) EventKit.remove(topDocument, 'securitypolicyviolation', onviolation);
                if (blurring) EventKit.remove(top, 'blur', onquestion);
                if (blurring) EventKit.remove(top, 'focus', onanswer);

                if (typeof inner !== 'undefined') {
                    EventKit.remove(inner, 'blur', blurring ? onquestion : onblur);
                    EventKit.remove(inner, 'focus', blurring ? onanswer : onfocus);
                }
            } catch (_: unknown) {
                // cross-origin window
            }

            if (typeof anchor !== 'undefined') {
                try {
                    topDocument.body.removeChild(anchor);
                } catch (_: unknown) {
                }
            }

            if (typeof iframe !== 'undefined') {
                try {
                    topDocument.body.removeChild(iframe);
                } catch (_: unknown) {
                }
            }
        }

        function done(success: boolean): void {
            if (resolved) return;

            resolved = true;

            cleanup();
            if (success) resolve();
            else reject();
        }

        function ontimeout(): void {
            timeoutId = undefined;

            if (!framed) return done(false);

            if (blocked) {
                navigate();
                startTimer();

                return;
            }

            // Browser:     Safari (macOS)
            // Version:     v > 14.1, at the latest from 15.6
            // Bug:         While Safari asks, the page gets no event and keeps its focus, so the time runs out.
            // Rationale:   An iframe made now loads only once no question is open. A `frame-src` does not stop `srcdoc`.
            // Sources:     https://github.com/WebKit/WebKit/blob/WebKit-7624.1.16.11.4/Source/WebCore/page/csp/ContentSecurityPolicyDirectiveList.cpp#L346-L349
            //              Own runs of 2026-12-25
            try {
                probe = createHiddenElement('iframe');
                probe.onload = function (): void {
                    done(false);
                };

                try {
                    probe.srcdoc = '<!doctype html>';
                } catch (_: unknown) {
                    // `require-trusted-types-for 'script'` refuses a plain string here.
                    probe.src = 'data:text/html,';
                }

                topDocument.body.appendChild(probe);
            } catch (_: unknown) {
                done(false);
            }
        }

        function navigate(): void {
            framed = false;
            top.location.href = url;
        }

        // The page's own `frame-src` keeps the scheme out of the iframe, so the page opens the address itself.
        function onviolation(event: Event): void {
            if (!isFrameBlocked(event, url)) return;

            EventKit.remove(topDocument, 'securitypolicyviolation', onviolation);

            // Browser:     Safari (macOS)
            // Version:     v < 15
            // Bug:         The event does not tell a policy that only reports from one that blocks the iframe.
            // Rationale:   If the iframe got through, the question ends the time. If the time runs out, the page opens the address.
            // Sources:     https://github.com/WebKit/WebKit/blob/safari-611-branch/Source/WebCore/dom/SecurityPolicyViolationEvent.idl
            //              https://github.com/WebKit/WebKit/blob/safari-612-branch/Source/WebCore/dom/SecurityPolicyViolationEvent.idl
            if ('disposition' in event) navigate();
            else blocked = true;
        }

        function onquestion(event: Event): void {
            const blurred: WindowProxy = typeof inner !== 'undefined' && event.target === inner ? inner : top;
            const element: Element | null = blurred.document.activeElement;

            // The user has tapped into a frame of the page, such as a video: nothing is asked, and no `focus` would follow.
            // `document.hasFocus()` does not tell the two apart: on iOS 14.1 it stays `true` under the alert.
            if (left || (element !== null && /^i?frame$/i.test(element.tagName))) return;

            stopTimer();
        }

        function onanswer(): void {
            if (!left && typeof timeoutId === 'undefined') startTimer();
        }

        function onblur(): void {
            left = true;

            stopTimer();
            removeProbe();

            if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onblur);
            if (focusBinding.configured) EventKit.add(focusBinding.target, focusBinding.type, onfocus);
            if (typeof inner !== 'undefined' && !blurring) EventKit.add(inner, 'focus', onfocus);
        }

        function onfocus(): void {
            done(true);
        }

        function onvisibilitychange(): void {
            if (isDocumentHidden()) onblur();
            else onfocus();
        }

        function onpagehide(): void {
            done(true);
        }

        const navigationPagehide: boolean = config.blur.type !== 'pagehide';

        startTimer();

        if (blurBinding.configured) EventKit.add(blurBinding.target, blurBinding.type, onblur);
        if (visibilityBinding.configured) EventKit.add(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
        if (navigationPagehide) EventKit.add(top, 'pagehide', onpagehide);
        if (framed) EventKit.add(topDocument, 'securitypolicyviolation', onviolation);

        if (!hasFocus(topDocument)) restoreFocus();

        // After restoreFocus(), which moves the focus itself.
        if (blurring) EventKit.add(top, 'blur', onquestion);
        if (blurring) EventKit.add(top, 'focus', onanswer);
        if (typeof inner !== 'undefined') EventKit.add(inner, 'blur', blurring ? onquestion : onblur);
        if (typeof inner !== 'undefined' && blurring) EventKit.add(inner, 'focus', onanswer);

        try {
            open();
        } catch (_: unknown) {
            done(false);
        }
    });
}
