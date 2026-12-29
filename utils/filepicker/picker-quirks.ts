import PlatformKit from "web-platform-kit";
import {getGlobal, NavigatorLike} from "../common/get-global";
import {isCrossOriginFrame} from "../common/page";
import {isOlder} from "../common/version";

const NAVIGATOR: NavigatorLike | undefined = getGlobal().navigator;

// Seconds a page stays in front before its picker counts as blocked. The slowest on a desktop took 2.6 s to open.
export const QUIET_SECONDS: number = 5;

// The same for a call without a gesture, which gets a picker only on a site that may open pop-ups. `0`: it gets none anywhere.
export function getBlockedSeconds(): number {
    // Browser:     Firefox (Windows, macOS, Linux)
    // Version:     74 ≤ v < 129
    // Bug:         Without a gesture the picker opens on a site that may open pop-ups. Only probePicker can tell such a site.
    // Rationale:   A picker took the focus in 0.1 s on Windows and Linux (its portal window may not), in 2 s or never on macOS.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_128_0_RELEASE/dom/html/HTMLInputElement.cpp#L680-L694
    //              Own runs of 2026-12-25 to 2026-12-28
    if (PlatformKit.engine.name !== 'gecko' || PlatformKit.os.name === 'android' || !isOlder(PlatformKit.engine.version, '129')) return 0;

    // The focus may be in the page around such a frame, which looks like a picker from here.
    if (isCrossOriginFrame()) return 0;

    // Where the page may keep its focus an event of the user has to tell as well: see onuser. Linux 74 waits as long.
    return isPickerFocusSilent() || isOlder(PlatformKit.engine.version, '75') ? QUIET_SECONDS : 1;
}

export function hasInputCancelEvent(): boolean {
    // Browser:     All browsers, by engine: a webview may not tell the version of its browser
    // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
    // Bug:         A file input fires nothing when the picker is closed without a choice.
    // Rationale:   Safari got `navigator.userActivation` in 16.4 too. `oncancel` on the element is older, so it is no sign.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/HTMLInputElement.json
    //              https://developer.apple.com/documentation/safari-release-notes/safari-16_4-release-notes
    const engine: string = PlatformKit.engine.name;

    if (engine === 'blink') return !isOlder(PlatformKit.engine.version, '113');
    if (engine === 'gecko') return !isOlder(PlatformKit.engine.version, '91');
    if (engine === 'webKit') return typeof NAVIGATOR !== 'undefined' && typeof NAVIGATOR.userActivation !== 'undefined';

    return false;
}

// Whether the input fires nothing when the user picks a folder and then refuses to upload it.
export function isFolderRefusalSilent(input: HTMLInputElement): boolean {
    // Browser:     Firefox (Windows, macOS, Linux)
    // Version:     v ≥ 85
    // Bug:         After a folder is picked Firefox asks to confirm the upload. A refusal fires neither `cancel` nor `change`.
    // Rationale:   No version is read, as 50 to 84 do not ask but fill `value` too. Run on all three systems.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1338637
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/widget/gtk/nsFilePicker.cpp#L519-L520
    return PlatformKit.engine.name === 'gecko' && PlatformKit.os.name !== 'android' && input.webkitdirectory;
}

// Whether the input itself tells, by `:open`, that its picker is open.
export function isPickerStateKnown(input: HTMLInputElement): boolean {
    // Browser:     Firefox (Android)
    // Version:     v ≥ 141
    // Bug:         After a folder is picked Firefox asks to confirm the upload. A refusal fires neither `cancel` nor `change`.
    // Rationale:   The input is `:open` until the folder has been read. Run on 141 and 162. To 140 no folder can be picked.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1887878
    //              Own runs of 2026-12-25
    return PlatformKit.engine.name === 'gecko' && PlatformKit.os.name === 'android' && input.webkitdirectory;
}

export function isPickerOpen(input: HTMLInputElement): boolean {
    try {
        return input.matches(':open');
    } catch (_: unknown) {
        return false;
    }
}

// Whether the files can come long after the page has its focus back. A focus without files is no cancel then.
export function canArriveLate(input: HTMLInputElement): boolean {
    // Browser:     Browsers whose file inputs fire no `cancel`: see hasInputCancelEvent
    // Version:     Chrome and Edge < 113, Firefox < 91, Safari < 16.4, IE (all)
    // Bug:         After a folder is picked Chrome and Firefox ask to confirm the upload, with the page already in focus.
    // Rationale:   Chrome asks from 66, Firefox from 85. Older ones and Safari read the folder too and are treated alike.
    // Sources:     https://chromium.googlesource.com/chromium/src/+/2a02a69e3173
    //              https://bugzilla.mozilla.org/show_bug.cgi?id=1338637
    if (input.webkitdirectory) return true;

    // Browser:     Safari (macOS)
    // Version:     v < 16.4
    // Bug:         A HEIC photo is converted after the panel has closed if `accept` names image types without HEIC.
    // Rationale:   WebKit converts from Safari 14 on, older versions are treated alike. Not run with a HEIC file.
    // Sources:     https://bugs.webkit.org/show_bug.cgi?id=213347
    return PlatformKit.engine.name === 'webKit' && PlatformKit.os.name === 'macos' && /image\/[^*]|\.(?:jp|png|gif|tif|bmp|ico|hei)/i.test(input.accept);
}

// Whether the page can get its focus back while the picker is still open.
export function isPickerFocusEarly(): boolean {
    // Browser:     Chrome, Edge and other Blink browsers (Windows)
    // Version:     v < 113, as this is only asked where a file input fires no `cancel`
    // Bug:         The page can get its `focus` back while the first picker of a session is still open.
    // Rationale:   The picker disables the window, so a mouse or key event tells that it is closed. The early focus was seen in Edge 112.
    // Sources:     https://github.com/chromium/chromium/blob/112.0.5615.137/ui/shell_dialogs/base_shell_dialog_win.cc#L62-L82
    //              Own runs of 2026-12-25
    return PlatformKit.engine.name === 'blink' && PlatformKit.os.name === 'windows';
}

// Whether of several `filepicker()` calls only the first gets a picker while that is open. The others end with it.
export function isFirstPickerOnly(): boolean {
    // Browser:     Firefox; Safari and other WebKit browsers; Chrome and other Chromium browsers
    // Version:     Firefox (all), Safari (all), Chrome and Edge v ≥ 150
    // Bug:         Of two `filepicker()` calls at once the first alone gets a picker, and the second never settled.
    // Rationale:   Firefox and Chromium spend the gesture on the first, WebKit leaves the second out. Run on Chrome 149 and 150.
    // Sources:     https://github.com/chromium/chromium/blob/150.0.7871.323/third_party/blink/renderer/core/html/forms/file_input_type.cc#L178-L188
    //              https://github.com/WebKit/WebKit/blob/releases/Apple/Safari-16.4-macOS-13.3/Source/WebKit/WebProcess/WebCoreSupport/WebChromeClient.cpp#L830-L833
    if (PlatformKit.engine.name === 'blink') return !isOlder(PlatformKit.engine.version, '150');

    // Firefox to 65, and to 128 on a site that may open windows, would open both at once. On 65.0.1 (Android) neither got its file.
    return PlatformKit.engine.name === 'gecko' || PlatformKit.engine.name === 'webKit';
}

// Whether the page may keep its focus while the picker is open. There an event of the user tells that it is closed: see onuser.
export function isPickerFocusSilent(): boolean {
    // Browser:     Firefox (macOS)
    // Version:     v < 119 on macOS 13 and older, v < 129 on macOS 10.15 and older
    // Bug:         The page fires no `blur` when the picker opens and no `focus` when it closes. `hasFocus()` stays `true`.
    // Rationale:   Newer systems say 10.15 too, so no macOS version is read. Run on 118 and 119 (11), 128 and 129 (10.15).
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_129_0_RELEASE/widget/cocoa/nsWindowMap.mm#L245-L254
    //              Own runs of 2026-12-25 and 2026-12-26
    if (PlatformKit.engine.name !== 'gecko') return false;
    if (PlatformKit.os.name === 'macos') return isOlder(PlatformKit.engine.version, '129');

    // Browser:     Firefox (Windows)
    // Version:     v < 75
    // Bug:         The page fires no `blur` when the picker opens and no `focus` when it closes. `hasFocus()` stays `true`.
    // Rationale:   Firefox holds the `blur` back and drops it. Run on 74 and 75.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_74_0_RELEASE/widget/windows/nsFilePicker.cpp#L47-L64
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_75_0_RELEASE/widget/windows/nsFilePicker.cpp
    return PlatformKit.os.name === 'windows' && isOlder(PlatformKit.engine.version, '75');
}

// Whether a page that stays in front proves that no picker is open.
export function isPickerFocused(): boolean {
    // Browser:     All browsers (Android, iOS)
    // Version:     All
    // Bug:         A picker may lie over a page that keeps its focus, such as Android's chooser.
    // Rationale:   Run on Android, iOS is treated alike. Desktop pickers took the focus, but for some portal windows on Linux.
    // Sources:     Own runs of 2026-12-25 and 2026-12-28
    return PlatformKit.os.name !== 'android' && PlatformKit.os.name !== 'ios' && !isPickerFocusSilent();
}
