import PlatformKit from "web-platform-kit";
import {createHiddenElement} from "../common/create-hidden-element";
import {getGlobal, GlobalLike, NavigatorLike} from "../common/get-global";
import {getTopmostWindow} from "../common/get-topmost-window";
import {isUserActivationActive} from "../common/page";
import {isOlder} from "../common/version";

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

// Whether `event` is one that the user makes on the page, as far as the browser tells: see isScriptClick.
export function isUserEvent(event: Event | null | undefined): boolean {
    return typeof event !== 'undefined' && event !== null && event.isTrusted !== false && /^(?:mouse|pointer|touch|key|contextmenu)|click$/.test(event.type);
}

// Whether `event` is one of a form that may still open the picker when `copy` says no.
function isFormEvent(event: Event | null | undefined): boolean {
    // Browser:     Firefox (Windows, macOS, Linux)
    // Version:     74 ≤ v < 85
    // Bug:         A choice in a `<select>` opens the picker even if the click on its list is more than 5 s ago.
    // Rationale:   Firefox takes these events for the user's, `copy` does not. Run on 74 and 84 (`change`, `submit`).
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_84_0_RELEASE/dom/base/PopupBlocker.cpp#L196-L405
    //              Own runs of 2026-12-26
    return PlatformKit.os.name !== 'android' && typeof event !== 'undefined' && event !== null && event.isTrusted && /^(?:input|change|select|submit|reset)$/.test(event.type);
}

function isOldGecko(): boolean {
    // Browser:     Pale Moon and other Goanna browsers, SeaMonkey
    // Version:     All versions
    // Bug:         They name a recent Firefox (140), but a picker opens there by the rules of Firefox before 66.
    // Rationale:   So a block is told by `DOMPopupBlocked`: see openPicker. From the source, not run.
    // Sources:     https://repo.palemoon.org/MoonchildProductions/UXP/src/branch/master/dom/html/HTMLInputElement.cpp#L761-L791
    //              https://gitlab.com/seamonkey-project/seamonkey-2.53-mozilla/-/blob/2_53_25_final/dom/html/HTMLInputElement.cpp#L714-L744
    return /(?:goanna|seamonkey)\//i.test(PlatformKit.userAgent);
}

// Whether a script of `view` may copy now: the browser fires `beforecopy` only with a gesture of the user. Nothing is copied.
function canCopy(view: Window): boolean | undefined {
    const document: Document = view.document;
    let asked: boolean = false;

    function onbeforecopy(event: Event): void {
        asked = true;
        event.preventDefault();
        event.stopImmediatePropagation();
    }

    if (typeof document.queryCommandEnabled !== 'function' || !document.queryCommandSupported('copy')) return undefined;

    view.addEventListener('beforecopy', onbeforecopy, true);

    // A selection that can be copied is allowed without the event.
    const enabled: boolean = document.queryCommandEnabled('copy');

    view.removeEventListener('beforecopy', onbeforecopy, true);

    return enabled || asked;
}

// Whether the browser is handling a gesture of the user now, `undefined` where it does not tell.
export function isGestureHandled(): boolean | undefined {
    // Browser:     Safari and other WebKit browsers; Chrome and other Chromium browsers
    // Version:     Safari ≥ 10, Chrome 48-71 (later Chrome has `navigator.userActivation`)
    // Bug:         A blocked input fires nothing, and in WebKit `navigator.userActivation` can differ from what the input allows.
    // Rationale:   `copy` is allowed on the same condition as the input. The two agreed in runs.
    // Sources:     https://github.com/WebKit/WebKit/blob/Safari-602.1.50/Source/WebCore/editing/EditorCommand.cpp#L1237-L1267
    //              https://github.com/chromium/chromium/blob/48.0.2564.82/third_party/WebKit/Source/core/editing/commands/EditorCommand.cpp#L300-L307

    // Browser:     Chrome and other Chromium browsers
    // Version:     41 ≤ v < 48
    // Bug:         Without a gesture the browser says that it has no `copy`, as if it never had one.
    // Rationale:   So having `copy` is the sign. In a user event a no is not final, as a browser may have taken `copy` out.
    // Sources:     https://github.com/chromium/chromium/blob/47.0.2526.80/third_party/WebKit/Source/core/editing/commands/EditorCommand.cpp#L1173-L1181
    //              https://chromium.googlesource.com/chromium/blink/+/refs/branch-heads/chromium/2272/Source/core/editing/EditorCommand.cpp#1173
    if (PlatformKit.engine.name === 'blink' && !isOlder(PlatformKit.engine.version, '41') && isOlder(PlatformKit.engine.version, '48')) {
        if (document.queryCommandSupported('copy')) return true;

        return isUserEvent(GLOBAL.event) ? undefined : false;
    }

    const handled: boolean | undefined = canCopy(window);

    if (handled !== false) return handled;

    // Browser:     Safari and other WebKit browsers; Chrome and other Chromium browsers
    // Version:     Safari ≥ 10, Chrome 48-71 (shadow root: Chrome 53-65)
    // Bug:         With the caret in a password field or a shadow root the answer is no despite a gesture.
    // Rationale:   A new frame has the same gesture but no caret. Run on WebView 53 and 66 and WebKit 26.3.
    // Sources:     https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.3-macOS-13.2/Source/WebCore/editing/Editor.cpp#L490-L495
    //              https://github.com/chromium/chromium/blob/65.0.3325.181/third_party/WebKit/Source/core/events/ClipboardEvent.cpp#L27-L31
    const frame: HTMLIFrameElement = createHiddenElement('iframe');
    const parent: HTMLElement = document.body || document.documentElement;

    parent.appendChild(frame);

    try {
        return frame.contentWindow === null ? undefined : canCopy(frame.contentWindow);
    } catch (_: unknown) {
        return undefined;
    } finally {
        parent.removeChild(frame);
    }
}

// Whether a file input opens its picker now, `undefined` where the browser does not tell.
// `false` is not final in Firefox to 128: see getBlockedSeconds.
export function canPickerOpen(): boolean | undefined {
    const engine: string = PlatformKit.engine.name;
    const version: string = PlatformKit.engine.version;
    const event: Event | null | undefined = GLOBAL.event;
    const type: string = typeof event === 'undefined' || event === null ? '' : event.type;
    const told: boolean = typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined';

    if (isUserActivationActive()) return true;

    // Browser:     Chrome and other Chromium browsers; Firefox; Safari and other WebKit browsers
    // Version:     Chrome v ≥ 41, Firefox v ≥ 74, Safari v ≥ 10
    // Bug:         Without a gesture the input opens no picker and fires nothing, so `filepicker()` never settled.
    // Rationale:   `navigator.userActivation` (Chrome 72, Firefox 120) or `copy` tells of a gesture. Run on both sides of the bounds.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_129_0_RELEASE/dom/html/HTMLInputElement.cpp#L686-L695
    //              Own runs of 2026-12-25 and 2026-12-26

    if (told && (engine === 'blink' || engine === 'gecko')) return false;
    // 602 is Safari 10. Chrome to 27 counts as WebKit here, and so does Internet Explorer on Windows Phone 8.1.
    if (engine === 'webKit' && isOlder(version, '602')) return undefined;
    if (engine === 'blink' || engine === 'webKit') return isGestureHandled();

    // Internet Explorer and the first Edge are not judged.
    if (engine !== 'gecko' || isOldGecko()) return true;

    // Browser:     Firefox
    // Version:     85 ≤ v < 120
    // Bug:         There is no `navigator.userActivation` to ask for a gesture.
    // Rationale:   `copy` is allowed on the condition of the input. Without the command, which a user can turn off, a user event counts.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_85_0_RELEASE/dom/html/HTMLInputElement.cpp#L667-L681
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_85_0_RELEASE/dom/base/nsContentUtils.cpp#L6790-L6798
    if (!isOlder(version, '85')) {
        const allowed: boolean | undefined = canCopy(window);

        return typeof allowed === 'undefined' && isUserEvent(event) ? true : allowed;
    }

    // Firefox opens no picker in `pointerdown`, which is not in its `dom.popup_allowed_events`. Run on 73, 74 and 84.
    if (isUserEvent(event) && type !== 'pointerdown') return true;

    // Browser:     Firefox
    // Version:     66 ≤ v < 85 (older: see openPicker)
    // Bug:         The input goes by the event being handled and lets a timer of up to 1 s after it through as well.
    // Rationale:   From 74 `copy` says yes for 5 s, so a no tells. To 73 it says no in such a timer too. Run on 73, 74 and 84.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_84_0_RELEASE/dom/html/HTMLInputElement.cpp#L632-L645
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_74_0_RELEASE/dom/base/nsContentUtils.cpp#L6598-L6606
    if (isOlder(version, '74') || isFormEvent(event)) return undefined;

    // A click in another frame counts for the input, but only the frames around that one are told of it.
    return canCopy(window) === false && canCopy(getTopmostWindow()) === false ? false : undefined;
}
