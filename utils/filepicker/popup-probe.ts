import PlatformKit from "web-platform-kit";
import {createHiddenElement} from "../common/create-hidden-element";
import {isOlder} from "../common/version";
import {isPickerFocusSilent} from "./picker-quirks";

// Without a gesture Firefox lets one app link through in a frame per this time: `dom.delay.block_external_protocol_in_iframes`.
const FREE_LINK_DELAY: number = 10000;

// How often the frames are looked at, 50 ms apart: until the first answers, and from then on until the second counts as held back.
const LOOKS: number = 100;
const SECOND_LOOKS: number = 5;

// When a call was last found to have got no picker.
let blockedAt: number = 0;

// Whether two frames tell at once what became of a file input: see probePicker. `sure` is what canPickerOpen said before.
export function isPickerProbed(sure: boolean | undefined): boolean {
    // Browser:     Firefox (Windows, macOS, Linux)
    // Version:     67 ≤ v < 75, macOS 67 ≤ v < 129
    // Bug:         A blocked picker fires nothing, and the focus tells it late (Linux) or not at all: see isPickerFocusSilent.
    // Rationale:   An app link in a frame has to pass the same check. Run on 66 to 75 (Windows), 67 to 128 (macOS), 68, 74 (Linux).
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_73_0_RELEASE/docshell/base/nsDocShell.cpp#L9677-L9711
    //              Own runs of 2026-12-28
    if (PlatformKit.engine.name !== 'gecko' || PlatformKit.os.name === 'android' || isOlder(PlatformKit.engine.version, '67')) return false;

    if (!isPickerFocusSilent() && !isOlder(PlatformKit.engine.version, '75')) return false;

    // Browser:     Firefox (macOS)
    // Version:     85 ≤ v < 120, with the copy command turned off by the user: see canPickerOpen
    // Bug:         After a picker that took a gesture the frames look as if it had been blocked.
    // Rationale:   To 84 a gesture held them back too, from 85 only the time counts. In a run on 85 a picker was open.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_85_0_RELEASE/docshell/base/nsDocShell.cpp#L9911-L9953
    //              Own runs of 2026-12-28
    return sure === false || isOlder(PlatformKit.engine.version, '85');
}

// Whether a call was found blocked so lately that the frames would not answer again.
export function isBlockedLately(): boolean {
    return new Date().getTime() - blockedAt < FREE_LINK_DELAY;
}

// Tells whether the file input clicked just before got its picker. No answer if a gesture opened it or the page has just opened an app itself.
// The first frame shows an error page once in FREE_LINK_DELAY, the second only on a site that may open pop-ups, which gets its picker.
export function probePicker(listener: (opened: boolean) => void): (() => void) | undefined {
    const parent: HTMLElement = document.body || document.documentElement;
    const frames: HTMLIFrameElement[] = [];
    let looks: number = 0;
    let since: number = 0;

    function isLetThrough(frame: HTMLIFrameElement): boolean {
        try {
            return frame.contentDocument === null;
        } catch (_: unknown) {
            return true;
        }
    }

    function stop(): void {
        clearInterval(id);

        for (let i: number = 0; i < frames.length; i++) {
            if (frames[i].parentNode === parent) parent.removeChild(frames[i]);
        }

        frames.length = 0;
    }

    // A frame that the page has taken out looks like one with an error page.
    function isTakenOut(): boolean {
        return !document.documentElement.contains(frames[0]) || !document.documentElement.contains(frames[1]);
    }

    function onlook(): void {
        if (isTakenOut()) return stop();

        if (!isLetThrough(frames[0])) {
            if (++looks >= LOOKS) stop();

            return;
        }

        const opened: boolean = isLetThrough(frames[1]);

        if (!opened && since++ < SECOND_LOOKS) return;
        if (!opened) blockedAt = new Date().getTime();

        stop();
        listener(opened);
    }

    for (let i: number = 0; i < 2; i++) {
        frames[i] = createHiddenElement('iframe', false);
        frames[i].src = 'web-launch-kit-probe:' + i;
        parent.appendChild(frames[i]);
    }

    const id: ReturnType<typeof setInterval> = setInterval(onlook, 50);

    // A sandboxed page can never look into the frames. No link is answered this soon.
    if (isLetThrough(frames[0])) {
        stop();

        return undefined;
    }

    return stop;
}
