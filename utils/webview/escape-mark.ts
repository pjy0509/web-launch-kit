import {getGlobal, GlobalLike, NavigatorLike} from "../common/get-global";

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

const ESCAPE_MARK_KEY: string = 'web-launch-kit:escaped-at';

/**
 * When this tab last escaped, and to where. Kept in `sessionStorage`, as the escape unloads the page.
 * `null` also where storage throws (some privacy settings and sandboxed frames): no cooldown there.
 */
function readEscapeMark(): {url: string; at: number} | null {
    try {
        const storage: Storage | undefined = GLOBAL.sessionStorage;

        if (typeof storage === 'undefined') return null;

        const raw: string | null = storage.getItem(ESCAPE_MARK_KEY);

        if (raw === null) return null;

        const split: number = raw.indexOf(' ');

        if (split === -1) return null;

        const at: number = parseInt(raw.substring(0, split), 10);

        return isNaN(at) ? null : {at: at, url: raw.substring(split + 1)};
    } catch (_: unknown) {
        return null;
    }
}

export function writeEscapeMark(at: number, url: string): void {
    try {
        const storage: Storage | undefined = GLOBAL.sessionStorage;

        if (typeof storage !== 'undefined') storage.setItem(ESCAPE_MARK_KEY, String(at) + ' ' + url);
    } catch (_: unknown) {
    }
}

/**
 * Whether this looks like a loop: the page escaped, landed back on itself and is escaping again on its own.
 *
 * Only the same URL within the cooldown and without a live gesture is refused. Every doubt passes.
 *
 * @param reloads - The route navigates this page itself (LINE, Weibo): a browser that cannot tell a gesture is refused too.
 */
export function isEscapeLooping(url: string, cooldown: number, reloads: boolean): boolean {
    if (cooldown <= 0) return false;
    if (typeof NAVIGATOR === 'undefined') return false;
    // Browser:     All browsers without `navigator.userActivation`
    // Version:     Chrome < 72, Firefox < 120, Safari < 16.4, IE (all), Edge ≤ 18
    // Bug:         The browser does not tell whether a gesture is live, so a loop and a reader who asks again look the same.
    // Rationale:   The kit's own choice: only LINE and Weibo refuse a repeat to the same URL within the cooldown. Not run in them.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Navigator.json
    if (typeof NAVIGATOR.userActivation === 'undefined') {
        if (!reloads) return false;
    } else if (NAVIGATOR.userActivation.isActive) return false;

    const mark: {url: string; at: number} | null = readEscapeMark();

    if (mark === null || mark.url !== url) return false;

    const since: number = new Date().getTime() - mark.at;

    return since >= 0 && since < cooldown;
}
