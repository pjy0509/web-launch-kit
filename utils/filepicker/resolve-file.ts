import PlatformKit from "web-platform-kit";
import EventKit from "web-event-kit";
import {getGlobal, GlobalLike} from "../common/get-global";
import {getTopmostWindow} from "../common/get-topmost-window";
import {dispatchClickEvent, isDocumentHidden, isPageLeft, isUserActivationActive, resolveEventBinding, resolveFocusEventConfig} from "../common/page";
import {isArray, isDOMException, isHTMLInputElementLike, isPromise} from "../common/type-guards";
import {isOlder} from "../common/version";
import {EventBinding, FocusEventConfig, Pick} from "../types";
import {fileListToArray, isFileSystemDirectoryHandle, walk} from "./files";
import {canPickerOpen, isGestureHandled, isUserEvent} from "./gesture";
import {isBlockedLately, isPickerProbed, probePicker} from "./popup-probe";
import {canArriveLate, getBlockedSeconds, hasInputCancelEvent, isFirstPickerOnly, isFolderRefusalSilent, isPickerFocusEarly, isPickerFocused, isPickerFocusSilent, isPickerOpen, isPickerStateKnown, QUIET_SECONDS} from "./picker-quirks";

const GLOBAL: GlobalLike = getGlobal();

// Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
// Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
// Bug:         The focus comes back after a choice as well as after a cancel, so the input is read this much later.
// Rationale:   No measurement behind 1000.
// Sources:     https://stackoverflow.com/a/34663616
const CANCEL_DELAY: number = 1000;

// How long after a call its picker may still be on its way to the screen. A double click is over by then.
const PICKER_OPENING: number = 1000;

// Two calls less than this apart are made by one script: the user cannot have clicked in between.
const SAME_MOMENT: number = 50;

// A page left later than this after the call is not left for the picker. The slowest measured on a desktop took 2.6 s to open.
const SLOWEST_PICKER: number = 3000;

// A picker that closes under the mouse gives the page `mouseleave` and `mouseenter` within this time: 0.06 to 0.3 s in runs.
const CLOSING_PICKER: number = 500;

// The calls that wait in a browser whose file inputs do not tell of a cancel. Each ends its own call.
const UNTOLD_CALLS: (() => void)[] = [];

// The calls that wait for getBlockedSeconds. Each refuses its own when a later call may be made in a gesture: none is open then.
const BLOCKED_CALLS: (() => void)[] = [];

// Browser:     Safari
// Version:     v ≥ 16.4
// Bug:         A file input that nothing holds is garbage-collected while its picker is open, and its listeners with it.
// Rationale:   Before 16.4 the listeners for the focus hold the input. Seen on 16.5.1.
// Sources:     https://github.com/WebKit/WebKit/blob/WebKit-7615.1.26.11.23/Source/WebCore/bindings/js/JSNodeCustom.cpp#L70-L85
//              Own runs of 2026-12-25
const OPEN_INPUTS: HTMLInputElement[] = [];

// The call that a new one may have to wait for.
let PICK: Pick | null = null;

// When a file input of `filepicker()` last got its files.
let CHANGED_AT: number = 0;

// Ends the wait of the last call for a late `DOMPopupBlocked`, which names no input: see openPicker.
let UNTOLD_PICKER: (() => void) | null = null;

function isMouseEvent(event: Event): event is MouseEvent {
    return 'clientX' in event;
}

function isKeyboardEvent(event: Event): event is KeyboardEvent {
    return 'keyCode' in event;
}

// Shift, Ctrl, Alt, Caps Lock and the Windows or Command key, which the user may hold down while going from one window to another.
function isModifierKey(event: KeyboardEvent): boolean {
    return /^(?:16|17|18|20|91|92|93|224|225)$/.test(String(event.keyCode));
}

// Whether a pop-up of the page itself was blocked. A file input names no address.
function isPopupOfPage(event: Event): boolean {
    return 'popupWindowURI' in event && event.popupWindowURI !== null;
}

// Whether a new call gets no picker because `pick` has it: a second call on one click, a double click, a tap on a label,
// a timer while the picker is open. `sure` is what canPickerOpen says of the new call.
function isPickerTaken(pick: Pick, sure: boolean | undefined): boolean {
    const event: Event | null | undefined = GLOBAL.event;
    const passed: number = new Date().getTime() - pick.at;
    // Where the page may keep its focus, the picker counts as open until the user touches the page: see onuser.
    const open: boolean = isPageLeft() || isPickerFocusSilent() && passed >= PICKER_OPENING && !pick.touched;

    if (isUserEvent(event) && event === pick.event) return true;

    // The user may have acted since that call, and could not with a picker open.
    if (pick.unlikely && sure !== false) return false;

    // That call may have got no picker, so a new one tries for itself, unless what held for that call holds for the new one too.
    if (!pick.sure && (sure === true || passed >= SAME_MOMENT || isUserEvent(event))) {
        // Two calls without a gesture would both open a picker on a site that may: see getBlockedSeconds.
        return !isUserEvent(event) && sure !== true && (open || pick.unlikely && passed < PICKER_OPENING);
    }

    return passed < PICKER_OPENING || !isUserEvent(event) && open;
}

// Opens the picker. `listener` is called where Firefox tells what became of it.
function openPicker(input: HTMLInputElement, listener: (opened: boolean) => void): void {
    const gecko: boolean = PlatformKit.engine.name === 'gecko';

    // Browser:     Safari and other WebKit browsers
    // Version:     v ≥ 16.4, the first with `navigator.userActivation`
    // Bug:         In a timer 1 s or more after the user's click, a click on the input opens no picker.
    // Rationale:   `showPicker()` goes by `navigator.userActivation`, which is still active then. Run on 16.5.1 and 27.
    // Sources:     https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.4-macOS-13.3/Source/WebCore/html/HTMLInputElement.cpp#L1262-L1285
    //              https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.4-macOS-13.3/Source/WebCore/page/DOMTimer.cpp#L308
    if (PlatformKit.engine.name === 'webKit' && isUserActivationActive() && isGestureHandled() !== true && typeof input.showPicker === 'function') {
        input.showPicker();

        return;
    }

    let told: boolean = false;
    let returned: boolean = false;

    function tell(opened: boolean): void {
        if (told) return;

        told = true;
        if (UNTOLD_PICKER === waited) UNTOLD_PICKER = null;
        EventKit.remove(document, 'DOMPopupBlocked', onblocked);
        listener(opened);
    }

    function waited(): void {
        tell(true);
    }

    function onblocked(event: Event): void {
        // One that comes later may be of the page itself.
        if (!returned || !isPopupOfPage(event)) tell(false);
    }

    // Browser:     Firefox
    // Version:     v < 66
    // Bug:         Without a gesture of the user the input opens no picker and fires nothing.
    // Rationale:   The document hears `DOMPopupBlocked`: from 25 before the click returns, to 24 up to 50 ms later. Run on 21, 22, 24, 65.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_65_0_RELEASE/dom/html/HTMLInputElement.cpp#L720-L723
    //              https://hg.mozilla.org/releases/mozilla-release/file/FIREFOX_25_0_RELEASE/content/html/content/src/HTMLInputElement.cpp#l551
    if (UNTOLD_PICKER !== null) UNTOLD_PICKER();

    EventKit.add(document, 'DOMPopupBlocked', onblocked);

    // Browser:     Firefox
    // Version:     v < 22
    // Bug:         A click event made by a script opens no picker.
    // Rationale:   `click()` does. Run on 21 and 22 (macOS).
    // Sources:     https://hg.mozilla.org/releases/mozilla-release/file/FIREFOX_22_0_RELEASE/content/html/content/src/HTMLInputElement.cpp#l2815
    //              Own runs of 2026-12-28
    if (gecko && isOlder(PlatformKit.engine.version, '22')) input.click();
    else dispatchClickEvent(input);

    returned = true;

    if (gecko && isOlder(PlatformKit.engine.version, '25')) {
        if (told) return;

        UNTOLD_PICKER = waited;
        setTimeout(waited, PICKER_OPENING);
    } else if (gecko && isOlder(PlatformKit.engine.version, '66')) {
        tell(true);
    } else {
        EventKit.remove(document, 'DOMPopupBlocked', onblocked);
    }
}

function createGestureError(): Error {
    const message: string = 'Must be handling a user gesture to show a file picker.';

    // Browser:     Chrome, Firefox, Safari
    // Version:     Chrome < 46, Firefox < 37, Safari < 10.1
    // Bug:         `DOMException` is there but cannot be constructed.
    // Rationale:   Found by trying. The bounds are from MDN.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/DOMException.json
    try {
        return new DOMException(message, 'SecurityError');
    } catch (_: unknown) {
        const error: Error = new Error(message);

        error.name = 'SecurityError';

        return error;
    }
}

function removeItem<T>(list: T[], item: T): void {
    for (let i: number = list.length - 1; i >= 0; i--) {
        if (list[i] === item) list.splice(i, 1);
    }
}

// Each call may take itself out of the list, so a copy is run through.
function endAll(calls: ((error?: Error) => void)[], error?: Error): void {
    const all: ((error?: Error) => void)[] = calls.slice();

    for (let i: number = 0; i < all.length; i++) all[i](error);
}

// What a disabled window does not get: see isPickerFocusEarly and isPickerFocusSilent.
const USER_EVENTS: string[] = ['mousemove', 'mousedown', 'touchstart', 'keydown'];

const KEY_EVENTS: string[] = ['keydown', 'keyup', 'contextmenu'];

export function resolveFile(module: HTMLInputElement | Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>): Promise<File[]> {
    const top: WindowProxy = getTopmostWindow();
    const topDocument: Document = top.document;
    const config: FocusEventConfig = resolveFocusEventConfig();
    // An event of the user inside a frame is not heard by the page around it.
    const pages: Document[] = topDocument === document ? [document] : [topDocument, document];

    function listen(types: string[], listener: (event: Event) => void, capture: boolean): void {
        for (let i: number = 0; i < pages.length; i++) {
            for (let j: number = 0; j < types.length; j++) EventKit.add(pages[i], types[j], listener, capture);
        }
    }

    function unlisten(types: string[], listener: (event: Event) => void, capture: boolean): void {
        for (let i: number = 0; i < pages.length; i++) {
            for (let j: number = 0; j < types.length; j++) EventKit.remove(pages[i], types[j], listener, capture);
        }
    }

    function resolveFileSystemHandle(module: Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>, resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        module
            .then(function (result: FileSystemDirectoryHandle | FileSystemFileHandle[]) {
                if (isArray(result)) {
                    const handles: Promise<File>[] = [];

                    for (let i: number = 0; i < result.length; i++) handles[i] = result[i].getFile();

                    return Promise
                        .all(handles)
                        .then(resolve)
                        .catch(reject);
                } else if (isFileSystemDirectoryHandle(result)) {
                    return walk(result, result.name)
                        .then(resolve)
                        .catch(reject);
                }
            })
            .catch(function (error: unknown): void {
                if (isDOMException(error) && error.name === 'AbortError') return resolve([]);

                reject(error);
            });
    }

    function resolveInput(module: HTMLInputElement, resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        const focusBinding: EventBinding = resolveEventBinding(config.focus);
        const blurBinding: EventBinding = resolveEventBinding(config.blur);
        const visibilityBinding: EventBinding = resolveEventBinding(config.visibilitychange);
        let watchId: ReturnType<typeof setInterval> | undefined;
        let closedId: ReturnType<typeof setTimeout> | undefined;
        let quietId: ReturnType<typeof setInterval> | undefined;
        let userId: ReturnType<typeof setTimeout> | undefined;
        // The seconds that the page has yet to stay in front, whether it has been there since the call, and whether it was left from there.
        let rest: number = QUIET_SECONDS;
        let front: boolean = false;
        let away: boolean = false;
        let escaping: boolean = false;
        // Whether the page has got a `keydown` since the call.
        let pressed: boolean = false;
        let unprobe: (() => void) | undefined;
        // The last `mouseleave` that was taken for the picker's, and when it came.
        let leftBy: MouseEvent | undefined;
        let leftAt: number = 0;
        // The pickers before this one that have yet to give the page its focus back, and when one last did.
        let before: number = 0;
        let passed: number = 0;
        const pick: Pick = {event: GLOBAL.event, at: new Date().getTime(), sure: false, unlikely: false, left: 0, touched: false, waiting: []};
        let resolved: boolean = false;

        function done(success: boolean): void {
            if (resolved) return;

            resolved = true;
            cleanup();

            const files: File[] = success ? fileListToArray(module.files) : [];

            function settle(): void {
                if (PICK === pick) PICK = null;

                resolve(files);
                endAll(pick.waiting);
            }

            // Browser:     Safari and other WebKit browsers
            // Version:     v ≥ 16.4; from 26 on iOS alone, after a file is chosen
            // Bug:         A `filepicker()` call in `change` or `cancel` got no picker, as WebKit still counts the last one as open.
            // Rationale:   WebKit is done with the picker once the event is over. No version is read, as the wait harms none.
            // Sources:     https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.4-macOS-13.3/Source/WebKit/WebProcess/WebPage/WebPage.cpp#L5122-L5138
            //              https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17.10.8/Source/WebKit/WebProcess/WebPage/WebPage.cpp#L6558-L6576
            if (PlatformKit.engine.name === 'webKit') setTimeout(settle, 0);
            else settle();
        }

        // The browser opened no picker.
        function fail(): void {
            if (resolved) return;
            resolved = true;
            cleanup();

            const error: Error = createGestureError();

            if (PICK === pick) PICK = null;

            reject(error);
            endAll(pick.waiting, error);
        }

        // No picker is open. Without a gesture, one that the page was never left for has not been there: see getBlockedSeconds.
        function finish(): void {
            if (pick.unlikely && !away) fail();
            else done(false);
        }

        // Runs once a second. The page is in front for as long as no picker is open: see isPickerFocused.
        function onquiet(): void {
            // Firefox opens a picker also while it reads the folder of another one.
            if (isReading() || !pick.unlikely && isBehindFolder()) return;

            if (!isPageLeft()) {
                front = true;

                if (--rest <= 0) fail();
            } else if (hasInputCancelEvent()) {
                // The user may have gone somewhere else. A picker tells its end by itself here, so the page is waited for once more.
                if (front) away = true;

                rest = pick.unlikely && !away ? blocked + 1 : QUIET_SECONDS;
            } else if (front) {
                // This may be the picker. From here on the focus that comes back, or a click on the page, tells its end.
                away = true;
                unquiet();
            }
        }

        // The picker can come and the focus be back between two looks at the page: see isPickerFocusEarly.
        function onblur(): void {
            if (!pick.unlikely) return unquiet();

            onceLeft(function (): void {
                away = true;
                rest = QUIET_SECONDS;

                if (!hasInputCancelEvent()) unquiet();
            });
        }

        // The window fires `blur` also when the focus goes to a frame of the page, which stays in front then. 100 is only to let it settle.
        function onceLeft(listener: () => void): void {
            setTimeout(function (): void {
                if (!resolved && isPageLeft()) listener();
            }, 100);
        }

        function unquiet(): void {
            if (typeof quietId === 'undefined') return;

            clearInterval(quietId);
            quietId = undefined;

            if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onblur);
        }

        function onfocus(): void {
            // The page was not left for the picker yet, so onquiet goes on. A chosen file is given its CANCEL_DELAY.
            if (pick.unlikely && !away) {
                rest = blocked + 1;

                return;
            }

            unquiet();

            if (isFocusOfEarlier()) return;
            if (!isPickerFocusEarly()) return onclosed();

            listen(USER_EVENTS, onclosed, true);
        }

        // Whether the focus that comes back now is of a picker before this one.
        function isFocusOfEarlier(): boolean {
            // Browser:     Chrome and other Chromium browsers; Firefox (Android)
            // Version:     Chrome < 113, Firefox < 91, as this is only asked where a file input fires no `cancel`
            // Bug:         The focus of a picker that closed was taken for the end of the next one, whose file was lost.
            // Rationale:   Each earlier picker is given one focus, which comes up to CANCEL_DELAY before or after its files.
            // Sources:     Own runs of 2026-12-25
            if (PlatformKit.os.name !== 'android') return false;

            const now: number = new Date().getTime();

            // The focus and the visibility of one picker come one after the other.
            if (now - passed < CANCEL_DELAY) return true;

            const changed: boolean = now - CHANGED_AT < CANCEL_DELAY;

            // This call was made when the picker before it had brought its files.
            const after: boolean = changed && CHANGED_AT <= pick.at;

            if (!after && (before === 0 || !changed && OPEN_INPUTS[0] === module)) return false;

            passed = now;
            if (before > 0) before--;

            return true;
        }

        function onclosed(): void {
            unlisten(USER_EVENTS, onclosed, true);

            // This may be the focus of an earlier picker: Chromium to 149 opens the pickers of several calls one after the other.
            const sure: boolean = isFirstPickerOnly() && !isOpening();

            if (typeof closedId !== 'undefined') clearTimeout(closedId);

            closedId = setTimeout(function (): void {
                if (module.value.length > 0) done(true);
                else if (sure || !isPageLeft() && !isBehindFolder()) finish();
            }, CANCEL_DELAY);
        }

        // Whether the picker may not be on the screen yet.
        function isOpening(): boolean {
            return new Date().getTime() - pick.at < PICKER_OPENING;
        }

        // Whether an earlier call may still be reading its folder. Chromium opens the next picker only after that.
        function isBehindFolder(): boolean {
            for (let i: number = 0; i < OPEN_INPUTS.length && OPEN_INPUTS[i] !== module; i++) {
                if (canArriveLate(OPEN_INPUTS[i])) return true;
            }

            return false;
        }

        function onvisibilitychange(): void {
            if (!isDocumentHidden()) onfocus();
        }

        // Whether the focus or mouse has gone elsewhere than to the picker. A mouse that the user takes off the page is past its edge.
        function isLeftForOther(event: Event): boolean {
            if (isMouseEvent(event)) return event.clientX < 0 || event.clientY < 0 || event.clientX >= top.innerWidth || event.clientY >= top.innerHeight;

            return new Date().getTime() - pick.at >= SLOWEST_PICKER;
        }

        // The picker takes the focus or the mouse of the page, or disables the page below it.
        function onleave(event: Event): void {
            if (PICK !== pick || isLeftForOther(event)) return;
            if (pick.unlikely && !isMouseEvent(event)) return onceLeft(leave);

            if (isMouseEvent(event)) {
                leftBy = event;
                leftAt = new Date().getTime();
            }

            leave();
        }

        function leave(): void {
            away = true;
            pick.left++;
            pick.touched = false;
        }

        // Browser:     Firefox (Windows, macOS): see isPickerFocusSilent
        // Version:     Windows v < 75, macOS v < 91 (the first with `cancel`), for a folder v < 129
        // Bug:         After a click on Cancel the page on macOS gets no `mousemove` until the mouse is moved again.
        // Rationale:   It gets `mouseleave` and `mouseenter` at one point. `mouseenter` alone came with the panel open too. Run on 73, 84.
        // Sources:     Own runs of 2026-12-25 and 2026-12-28
        function onenter(event: Event): void {
            if (typeof leftBy === 'undefined' || !isMouseEvent(event) || isCancelTold()) return;
            if (event.clientX !== leftBy.clientX || event.clientY !== leftBy.clientY) return;

            if (new Date().getTime() - leftAt < CLOSING_PICKER) onuser(event);
        }

        // An event of the user tells that no picker is open: see isPickerFocusSilent.
        function onuser(event: Event): void {
            if (event.isTrusted === false) return;
            if (event.type !== 'mousemove' && event.type !== 'mouseenter') pick.touched = true;
            if (typeof userId !== 'undefined') return;

            const earlier: number = pick.left;
            const passed: number = new Date().getTime() - pick.at;

            userId = setTimeout(function (): void {
                userId = undefined;

                // The picker has only opened now, or the files are on their way.
                if (pick.left !== earlier || isPageLeft() || isReading()) return;

                if (pick.left > 0 && !isCancelTold() && passed >= SLOWEST_PICKER) return done(false);

                // Nothing tells that the picker has been there, so it is given time to open.
                if (passed < QUIET_SECONDS * 1000) return;

                if (pick.sure) done(false);
                else fail();
            }, CANCEL_DELAY);
        }

        // Browser:     Firefox (Windows, macOS): see isPickerFocusSilent
        // Version:     Windows v < 75, macOS v < 91 (the first with `cancel`), for a folder v < 129
        // Bug:         A cancel by key fires nothing. The next event of the user came too late to tell it from a blocked picker.
        // Rationale:   The picker gets the `keydown`, the page only the `keyup`. Run on 73, 74 (Windows), Escape on 84 (macOS) too.
        // Sources:     Own runs of 2026-12-26 and 2026-12-28
        function onkey(event: Event): void {
            const menu: boolean = event.type === 'contextmenu';

            if (event.isTrusted === false || !menu && !isKeyboardEvent(event)) return;

            if (!menu && isKeyboardEvent(event) && event.keyCode !== 27) {
                // Return may have been on Cancel or on Open, so the user's next event tells: see onuser.
                if (event.type === 'keydown') pressed = true;
                else if (!pressed && !isOpening() && !isReading() && !isModifierKey(event) && (pick.sure || typeof unprobe !== 'undefined' && !isBlockedLately())) leave();

                return;
            }

            const own: boolean = escaping;

            // A menu over the page takes the `keydown` that closes it as well.
            escaping = menu || event.type === 'keydown';

            // After the event, as a call that the page makes then is not made in a gesture.
            if (!escaping && !own && !isOpening() && !isReading()) setTimeout(finish, 0);
        }

        // Whether the input itself tells each way in which its picker can close.
        function isCancelTold(): boolean {
            return hasInputCancelEvent() && !isFolderRefusalSilent(module);
        }

        // Firefox fills in `value` before the page goes on, so an empty one is a refusal. A filled one is waited for.
        function onfolderfocus(): void {
            const sure: boolean = !isOpening();

            setTimeout(function (): void {
                if (module.value.length === 0 && (sure || !isPageLeft())) finish();
            }, CANCEL_DELAY);
        }

        // No timer runs from the end of the picker to `change`, so an input that is no longer open and has no `value` was refused.
        function onwatch(): void {
            if (!isPickerOpen(module) && module.value.length === 0) done(false);
        }

        // Whether the files are still on their way: Firefox fills in the path of a folder before it reads the folder.
        function isReading(): boolean {
            return module.value.length > 0;
        }

        // A click that a script makes does not mean that the picker is closed.
        function onclick(event: Event): void {
            if (event.isTrusted !== false && !isReading()) finish();
        }

        function oncancel(): void {
            done(false);
        }

        function end(): void {
            if (!isOpening() && !isReading()) finish();
        }

        function refuse(): void {
            if (!isReading() && !away) fail();
        }

        // Firefox has told what became of this call.
        function ontold(opened: boolean): void {
            if (!opened) return fail();

            pick.sure = true;
            pick.unlikely = false;
            unquiet();
            removeItem(BLOCKED_CALLS, refuse);
        }

        // Asked before the picker is opened, as opening takes the gesture.
        const sure: boolean | undefined = canPickerOpen();

        if (PICK !== null && isFirstPickerOnly() && isPickerTaken(PICK, sure)) {
            PICK.waiting.push(function (error?: Error): void {
                if (typeof error === 'undefined') resolve([]);
                else reject(error);
            });

            return;
        }

        const blocked: number = sure === false ? getBlockedSeconds() : QUIET_SECONDS;

        // Without a gesture the frames would not answer again so soon, and the answer would be the same.
        if (blocked === 0 || sure === false && isPickerProbed(sure) && isBlockedLately()) return reject(createGestureError());

        pick.unlikely = sure === false;

        if (!pick.unlikely) endAll(BLOCKED_CALLS);

        // The user asks for a new picker, so the earlier ones are closed. Without a user event it may wait behind them: see onclosed.
        if (!pick.unlikely && (isFirstPickerOnly() || isUserEvent(GLOBAL.event))) endAll(UNTOLD_CALLS);

        PICK = pick;

        module.onchange = function (): void {
            CHANGED_AT = new Date().getTime();
            done(true);
        };

        // Browser:     Firefox
        // Version:     91 ≤ v < 117
        // Bug:         The input fires `cancel`, but a function assigned to `oncancel` is never called.
        // Rationale:   Firefox has `oncancel` from 117. On 91.1.0 a listener was called.
        // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1834141
        EventKit.add(module, 'cancel', oncancel);

        // If silent, a focus may come while the picker is still open, as the user returns from another app, so only onuser tells.
        const silent: boolean = isPickerFocusSilent();

        if (isFolderRefusalSilent(module) && !silent) EventKit.add(focusBinding.target, focusBinding.type, onfolderfocus);

        if (pick.unlikely) BLOCKED_CALLS.push(refuse);

        if (!hasInputCancelEvent()) {
            UNTOLD_CALLS.push(end);

            module.onclick = function (): void {
                if (!canArriveLate(module) && !silent) {
                    if (focusBinding.configured) EventKit.add(focusBinding.target, focusBinding.type, onfocus);
                    if (visibilityBinding.configured) EventKit.add(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                }

                // Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
                // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
                // Bug:         The click that called `filepicker()`, or the second of a double click, may still come and count as a cancel.
                // Rationale:   No measurement behind PICKER_OPENING: it only has to outlast those clicks.
                // Sources:     None found
                setTimeout(function (): void {
                    // Another `filepicker()` call or a quick file may have ended this one by now.
                    if (resolved) return;

                    listen(['click'], onclick, false);
                }, PICKER_OPENING);
            }
        }

        function cleanup(): void {
            removeItem(UNTOLD_CALLS, end);
            removeItem(BLOCKED_CALLS, refuse);
            removeItem(OPEN_INPUTS, module);

            if (typeof watchId !== 'undefined') clearInterval(watchId);
            if (typeof closedId !== 'undefined') clearTimeout(closedId);
            if (typeof userId !== 'undefined') clearTimeout(userId);
            unquiet();
            if (typeof unprobe !== 'undefined') unprobe();

            try {
                EventKit.remove(module, 'cancel', oncancel);
                if (focusBinding.configured) EventKit.remove(focusBinding.target, focusBinding.type, onfocus);
                if (focusBinding.configured) EventKit.remove(focusBinding.target, focusBinding.type, onfolderfocus);
                if (visibilityBinding.configured) EventKit.remove(visibilityBinding.target, visibilityBinding.type, onvisibilitychange);
                unlisten(['click'], onclick, false);

                EventKit.remove(topDocument.documentElement, 'mouseleave', onleave);
                EventKit.remove(topDocument.documentElement, 'mouseenter', onenter);
                if (blurBinding.configured) EventKit.remove(blurBinding.target, blurBinding.type, onleave);
                unlisten(USER_EVENTS, onclosed, true);
                unlisten(USER_EVENTS, onuser, true);
                unlisten(KEY_EVENTS, onkey, true);
            } catch (_) {
            }
        }

        // Where one picker opens at a time none waits behind another.
        before = isFirstPickerOnly() ? 0 : OPEN_INPUTS.length;
        front = !isPageLeft();
        rest = blocked;

        OPEN_INPUTS.push(module);

        openPicker(module, ontold);

        if (resolved) return;

        const gecko: boolean = PlatformKit.engine.name === 'gecko';
        // Firefox 25 to 65 would have told a block: see openPicker.
        const opened: boolean = sure === true || gecko && !isOlder(PlatformKit.engine.version, '25') && isOlder(PlatformKit.engine.version, '66');

        // Where a browser does not tell, an event of the user is taken for a gesture. Firefox tells: see canPickerOpen.
        pick.sure = opened || !gecko && isUserEvent(GLOBAL.event);

        if (!opened && isPickerProbed(sure)) unprobe = probePicker(ontold);

        // Browser:     Firefox; Chrome and other Chromium browsers; Safari (Windows, macOS, Linux)
        // Version:     Firefox 66 ≤ v < 129 (see getBlockedSeconds), Chrome < 46, Safari < 10
        // Bug:         Without a gesture the input may open no picker and nothing tells it, so `filepicker()` never settled.
        // Rationale:   A desktop picker takes the page's focus, or at least the user's events. Counts where probePicker gets no answer.
        // Sources:     Own runs of 2026-12-25 to 2026-12-28
        if (!opened && isPickerFocused()) {
            quietId = setInterval(onquiet, 1000);

            if ((pick.unlikely || !hasInputCancelEvent()) && blurBinding.configured) EventKit.add(blurBinding.target, blurBinding.type, onblur);
        }

        if (silent && (!opened || !isCancelTold())) {
            EventKit.add(topDocument.documentElement, 'mouseleave', onleave);
            EventKit.add(topDocument.documentElement, 'mouseenter', onenter);

            // Firefox drops the `blur` of a picker on Windows, so there it is of something else: see isPickerFocusSilent.
            if (blurBinding.configured && PlatformKit.os.name !== 'windows') EventKit.add(blurBinding.target, blurBinding.type, onleave);
            if (!isCancelTold()) listen(KEY_EVENTS, onkey, true);

            // The click that called `filepicker()` may still be on its way: see PICKER_OPENING.
            setTimeout(function (): void {
                if (resolved) return;

                listen(USER_EVENTS, onuser, true);
            }, PICKER_OPENING);
        }

        // An input that is not open by now was not allowed to open its picker. 100 is only how late a refusal may be noticed.
        if (isPickerStateKnown(module) && isPickerOpen(module)) watchId = setInterval(onwatch, 100);
    }

    return new Promise(function (resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        if (isPromise(module)) return resolveFileSystemHandle(module, resolve, reject);
        else if (isHTMLInputElementLike(module)) return resolveInput(module, resolve, reject);
        else reject(new TypeError('resolveFile expects an HTMLInputElement or a file-system handle Promise, but received: ' + Object.prototype.toString.call(module)));
    });
}
