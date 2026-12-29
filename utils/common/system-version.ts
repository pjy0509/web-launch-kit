import PlatformKit, {type HighEntropyValues} from "web-platform-kit";
import {isOlder} from "./version";

type MeasureText = (font: string, text: string) => number;

// The first character is drawn from that version on (10.15 and older draw the last one). The second, of the same block, is in no font.
const MACOS_CHARACTERS: [string, string, string][] = [
    ['13.0', '\uD838\uDD00' /* 𞄀 */, '\uD838\uDD2D' /* 𞄭 */],
    ['12.0', '\uD807\uDD60' /* 𑵠 */, '\uD807\uDD66' /* 𑵦 */],
    ['11.0', '\uD83A\uDD00' /* 𞤀 */, '\uD83A\uDD4C' /* 𞥌 */],
    ['10.15', '\uD808\uDF99' /* 𒎙 */, '\uD808\uDF9A' /* 𒎚 */],
];

const MACOS_FONT: string = '72px Arial';

// Wide and narrow letters, so that two fonts or weights hardly ever give the same width.
const WINDOWS_TEXT: string = 'mmmmwwwwaaaaeeee';

// The width of a text by a canvas that is never shown, or `null` without a canvas. Its first use took 0.04 to 0.4 s.
function getMeasureText(): MeasureText | null {
    try {
        const context: CanvasRenderingContext2D | null = document.createElement('canvas').getContext('2d');

        if (!context) return null;

        return function (font: string, text: string): number {
            // Browser:     Firefox
            // Version:     v < 104
            // Bug:         In a frame that is `display: none` a canvas throws as soon as its font is set.
            // Rationale:   Every text is as wide then, which tells nothing. Read in 87, 102, 103 and 104, not run.
            // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_102_0_RELEASE/dom/canvas/CanvasRenderingContext2D.cpp
            try {
                context.font = font;

                return context.measureText(text).width;
            } catch (_: unknown) {
                return 0;
            }
        };
    } catch (_: unknown) {
        return null;
    }
}

// `''` if not told. 13 and every later version are '13.0' where the browser hides them.
export function getMacOSVersion(): string {
    const version: string = PlatformKit.os.version;

    // Browser:     Safari and Firefox (87+) on macOS, Chromium browsers (90+) without Client Hints
    // Version:     macOS ≥ 10.15
    // Bug:         They report 10.15 on every later macOS, though the settings panes that open differ.
    // Rationale:   The system's fonts tell. Run on 10.15 to 14 in all three, and in private windows of Safari and Firefox.
    // Sources:     https://bugs.webkit.org/show_bug.cgi?id=216593
    //              Own runs of 2026-12-29
    if (isOlder(version, '10.15') || !isOlder(version, '11.0')) return version;

    // Browser:     Chromium browsers on https
    // Version:     93 ≤ v ≤ 128
    // Bug:         None: a 10.15 in the Client Hints is a real one.
    // Rationale:   So nothing has to be measured. 129 needs macOS 11, and before 93 the hint was "10_15_7" on every later macOS.
    // Sources:     https://github.com/chromium/chromium/blob/93.0.4577.82/components/embedder_support/user_agent_utils.cc
    //              https://github.com/chromium/chromium/blob/92.0.4515.159/content/common/user_agent.cc#L148
    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    if (values !== null && /^10\.15(?:\.|$)/.test(values.platformVersion)) return version;

    const measureText: MeasureText | null = getMeasureText();

    // A browser that gives every text the same width tells nothing.
    if (measureText === null || measureText(MACOS_FONT, 'M') === measureText(MACOS_FONT, MACOS_CHARACTERS[0][2])) return '';

    for (let i: number = 0; i < MACOS_CHARACTERS.length; i++) {
        if (measureText(MACOS_FONT, MACOS_CHARACTERS[i][1]) !== measureText(MACOS_FONT, MACOS_CHARACTERS[i][2])) return MACOS_CHARACTERS[i][0];
    }

    // Browser:     Firefox (macOS) with `privacy.resistFingerprinting`
    // Version:     v < 115
    // Bug:         It hides the fonts of all four characters.
    // Rationale:   So the version is not told, though the one of 10.15 is there. Read in its font lists of 87 to 115, not run.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FIREFOX_114_0_RELEASE/gfx/thebes/StandardFonts-macos.inc
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_115_0_RELEASE/gfx/thebes/StandardFonts-macos.inc
    return '';
}

// Whether this is Windows 10 for certain. `false` on 11, and where it is not told.
export function isWindows10(): boolean {
    if (PlatformKit.os.name !== 'windows' || PlatformKit.os.version !== '10') return false;

    // Browser:     Edge 12 to 18
    // Version:     Windows 10
    // Bug:         None: this Edge was never made for Windows 11.
    // Rationale:   Its engine is enough, so nothing has to be measured. Microsoft ended it in March 2021, before 11 came.
    // Sources:     https://learn.microsoft.com/en-us/lifecycle/announcements/edge-legacy-eos-details
    if (PlatformKit.engine.name === 'edgeHtml') return true;

    // Browser:     Chromium browsers on https
    // Version:     v ≥ 95
    // Bug:         Before 95 `platformVersion` is 10 on Windows 11 too. From 95 on 11 gives 13 or more.
    // Rationale:   Run on 94, 95 and 159. Until the answer is in, and on http, the fonts below decide.
    // Sources:     https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11
    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    if (values !== null && values.platformVersion !== '' && PlatformKit.engine.name === 'blink' && !isOlder(PlatformKit.engine.version, '95.0')) return true;

    const measureText: MeasureText | null = getMeasureText();

    if (measureText === null) return false;

    const missing: number = measureText('100px monospace', WINDOWS_TEXT);

    // Browser:     Firefox, Internet Explorer, and Chromium browsers without Client Hints on Windows
    // Version:     Windows 10 and 11
    // Bug:         They report "Windows NT 10.0" on both.
    // Rationale:   Segoe UI Variable came with 11. Firefox hides it in private windows, Sitka Text not: from 11 it has a semibold.
    // Sources:     https://learn.microsoft.com/en-us/typography/fonts/windows_11_font_list
    //              Own runs of 2026-12-29
    if (measureText('100px "Segoe UI Variable Text",monospace', WINDOWS_TEXT) !== missing) return false;
    if (measureText('100px "Sitka Text",monospace', WINDOWS_TEXT) === missing) return false;

    return measureText('600 100px "Sitka Text",monospace', WINDOWS_TEXT) === measureText('700 100px "Sitka Text",monospace', WINDOWS_TEXT);
}

// Whether this is the first Windows 10, of July 2015, for certain.
export function isWindows1507(): boolean {
    if (PlatformKit.os.name !== 'windows') return false;

    // Browser:     Edge 12, and Chromium browsers (95 to 161) on https
    // Version:     Windows 10 1507
    // Bug:         Firefox, Internet Explorer and Chromium browsers on http do not tell the build.
    // Rationale:   Edge 12 came with this build alone, and Chromium gives 1 for it and 2 for 1511. Read, not run.
    // Sources:     https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11
    //              https://learn.microsoft.com/en-us/previous-versions/windows/desktop/legacy/dn904497(v=vs.85)
    //              https://en.wikipedia.org/wiki/Microsoft_Edge_Legacy
    if (/\bedge\/12\./i.test(PlatformKit.userAgent)) return true;

    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    return values !== null && /^1(?:\.|$)/.test(values.platformVersion);
}
