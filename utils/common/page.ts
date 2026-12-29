import PlatformKit from "web-platform-kit";
import {EventBinding, EventConfig, FocusEventConfig} from "../types";
import {createHiddenElement} from "./create-hidden-element";
import {DocumentLike, getGlobal, GlobalLike, NavigatorLike} from "./get-global";
import {getTopmostWindow} from "./get-topmost-window";
import {isOlder} from "./version";

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

export function isDocumentHidden(): boolean {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: DocumentLike = top.document as DocumentLike;

    if (topDocument.visibilityState === 'hidden') return true;
    // Browser:     Chrome, Opera, Samsung Internet and Android WebView (`webkit`); Firefox (`moz`)
    // Version:     Chrome 13–32, Opera 15–19 (Android 14–19), Samsung 1.x, Android < 4.4.3; Firefox 10–17
    // Bug:         The names of Page Visibility still have a prefix there.
    // Rationale:   Versions by MDN, not run. MDN names none with `ms`. `hasFocus()` is for browsers without the API.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
    if (topDocument.webkitVisibilityState === 'hidden') return true;
    if (topDocument.mozVisibilityState === 'hidden') return true;
    if (topDocument.msVisibilityState === 'hidden') return true;
    if (typeof topDocument.hidden !== 'undefined') return topDocument.hidden;
    if (typeof topDocument.webkitHidden !== 'undefined') return topDocument.webkitHidden;
    if (typeof topDocument.mozHidden !== 'undefined') return topDocument.mozHidden;
    if (typeof topDocument.msHidden !== 'undefined') return topDocument.msHidden;
    if (typeof topDocument.hasFocus === 'function') return !topDocument.hasFocus();

    return true;
}

export function dispatchClickEvent(element: HTMLElement, view: WindowProxy = GLOBAL as unknown as WindowProxy): void {
    let fake: MouseEvent;

    try {
        fake = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: view
        });
    } catch (_: unknown) {
        // Browser:     Internet Explorer; Chrome, Firefox, Safari and Opera before the constructor
        // Version:     IE (all), Chrome < 26, Firefox < 11, Safari < 7, Opera < 15 (Android < 14)
        // Bug:         `new MouseEvent()` throws, as `MouseEvent` is no constructor there.
        // Rationale:   First versions by MDN. `createEvent`, used instead, is in IE from 9.
        // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/MouseEvent.json
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
        fake = (GLOBAL.document as Document).createEvent('MouseEvents');

        fake.initMouseEvent('click', true, true, view, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
    }

    element.dispatchEvent(fake);
}

export function hasFocus(document: Document): boolean {
    // Browser:     Opera on Presto
    // Version:     Opera < 15, Opera for Android < 14
    // Bug:         There is no `document.hasFocus`, so the page counts as without focus and is given it again.
    // Rationale:   First versions by MDN 5.0.0, not run. MDN 8.1.14 names Chrome 34 instead of 1.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/Document.json
    if (typeof document.hasFocus === 'function') return document.hasFocus();
    return false;
}

function focus(target: WindowProxy | HTMLOrSVGElement): void {
    try {
        target.focus({preventScroll: true});
    } catch (_: unknown) {
        try {
            target.focus();
        } catch (_: unknown) {
        }
    }
}

export function restoreFocus(): boolean {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;

    focus(top);

    if (hasFocus(topDocument)) return true;
    // A script in <head> runs before there is a body to give the focus to.
    if (topDocument.body === null) return false;

    const hadBodyTabIndex: boolean = topDocument.body.hasAttribute('tabindex');

    if (!hadBodyTabIndex) topDocument.body.setAttribute('tabindex', '-1');

    focus(topDocument.body);

    if (!hadBodyTabIndex) topDocument.body.removeAttribute('tabindex');

    if (hasFocus(topDocument)) return true;

    let input: HTMLInputElement | undefined = undefined;

    try {
        input = createHiddenElement('input');

        if (typeof input === 'undefined') return false;

        input.type = 'text';
        input.readOnly = true;

        topDocument.body.appendChild(input);

        focus(input);

        try {
            input.select();
        } catch (_: unknown) {
        }

        if (hasFocus(topDocument)) return true;
    } catch (_: unknown) {
    } finally {
        if (typeof input !== 'undefined' && input !== null) {
            try {
                input.blur();
            } catch (_: unknown) {
            }

            try {
                topDocument.body.removeChild(input);
            } catch (_: unknown) {
            }
        }
    }

    return hasFocus(topDocument);
}

export function resolveFocusEventConfig(): FocusEventConfig {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;

    // Browser:     Cordova apps, whatever the system
    // Version:     All versions
    // Bug:         `pause` and `resume` on the document tell that the app goes to the background and comes back.
    // Rationale:   Cordova documents both for Android and iOS only, and does not say if `blur` and `focus` would do.
    // Sources:     https://cordova.apache.org/docs/en/latest/cordova/events/events.html
    if (typeof GLOBAL.cordova !== 'undefined') {
        return {
            focus: {
                target: topDocument,
                type: 'resume',
            },
            blur: {
                target: topDocument,
                type: 'pause',
            },
            visibilitychange: {}
        };
    } else if (PlatformKit.os.name === 'ios') {
        // Browser:     All browsers on iOS
        // Version:     iOS ≥ 8.0
        // Bug:         `pagehide` is reported not to come on an app switch, and `blur` also comes for a dialog of Safari.
        // Rationale:   From WebKit 600.1.4 (iOS 8.0) a page counts as hidden while Safari is in the background.
        // Sources:     https://github.com/WebKit/WebKit/blob/safari-600.1.4-branch/Source/WebKit2/UIProcess/ios/PageClientImplIOS.mm#L178-L181
        //              https://stackoverflow.com/a/25047854
        if (!isOlder(PlatformKit.os.version, '8.0')) {
            return {
                focus: {},
                blur: {},
                visibilitychange: {
                    target: topDocument,
                    type: 'visibilitychange',
                }
            };
        } else {
            // Browser:     All browsers on iOS
            // Version:     iOS < 8.0
            // Bug:         No `visibilitychange` on an app switch: iOS 6.1 and older lack it, iOS 7 does not fire it. `pagehide` comes.
            // Rationale:   Reported on iOS 5 and 6, read in the code of 7.1. Not run.
            // Sources:     https://stackoverflow.com/q/11795864
            //              Own reading of iOS 7.1, 2026-12-28
            return {
                focus: {
                    target: top,
                    type: 'pageshow',
                },
                blur: {
                    target: top,
                    type: 'pagehide',
                },
                visibilitychange: {}
            }
        }
    } else if (typeof (GLOBAL.document as Document).addEventListener === 'function') {
        return {
            focus: {
                target: top,
                type: 'focus',
            },
            blur: {
                target: top,
                type: 'blur',
            },
            visibilitychange: {
                target: topDocument,
                type: 'visibilitychange',
            }
        };
    } else {
        // Browser:     Internet Explorer
        // Version:     v ≤ 8
        // Bug:         There is no `addEventListener`, only `attachEvent`.
        // Rationale:   MDN has `addEventListener` from IE 9. Below the kit's floor: IE 8 cannot parse the getters in the bundle.
        // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/EventTarget.json
        //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/functions.json
        return {
            focus: {
                target: topDocument,
                type: 'focus',
            },
            blur: {
                target: topDocument,
                type: 'blur',
            },
            visibilitychange: {
                target: topDocument,
                type: 'visibilitychange',
            }
        }
    }
}

export function resolveEventBinding(config: EventConfig): EventBinding {
    return {
        configured: typeof config.target !== 'undefined' && typeof config.type !== 'undefined',
        target: config.target as EventTarget,
        type: config.type as string,
    };
}

export function isUserActivationActive(): boolean {
    // Browser:     Browsers without `navigator.userActivation`
    // Version:     Chrome < 72, Firefox < 120, Safari < 16.4, IE (all), Edge ≤ 18
    // Bug:         They do not tell whether the page was touched, so it counts as untouched.
    // Rationale:   First versions by MDN, whose list has no IE.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/UserActivation.json
    return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined' && NAVIGATOR.userActivation.isActive;
}

/**
 * Whether this document has ever been activated.
 * A page may keep the activation of the page before it on the same origin (Chrome from 142).
 *
 * A hint for choosing the route, never a verdict on whether to try.
 * Not polyfilled: a click listener cannot see an activation kept from the page before.
 */
export function isUserActivationSticky(): boolean {
    // See isUserActivationActive.
    return typeof NAVIGATOR !== 'undefined'
        && typeof NAVIGATOR.userActivation !== 'undefined'
        && typeof NAVIGATOR.userActivation.hasBeenActive !== 'undefined'
        && NAVIGATOR.userActivation.hasBeenActive;
}

// A `top` of another origin can be compared but not read, so getTopmostWindow() gives this window instead.
export function isCrossOriginFrame(): boolean {
    return typeof GLOBAL.top !== 'undefined' && GLOBAL.top !== null && GLOBAL.top !== GLOBAL.window && getTopmostWindow() !== GLOBAL.top;
}

// Whether the user has left the page, as for a picker that is open.
export function isPageLeft(): boolean {
    const topDocument: Document = getTopmostWindow().document;

    // Opera on Presto has no `document.hasFocus`: see hasFocus.
    return isDocumentHidden() || typeof topDocument.hasFocus === 'function' && !hasFocus(topDocument);
}
