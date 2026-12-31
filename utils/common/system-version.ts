import PlatformKit, {type HighEntropyValues} from "web-platform-kit";
import {isOlder} from "./version";

// The system's version, `''` where the browser sends the same one on several and nothing tells which. Its first read can measure the fonts.
export function getSystemVersion(): string {
    return PlatformKit.os.versionAmbiguous ? '' : PlatformKit.os.version;
}

// The version by Client Hints, `''` without them.
export function getHintedVersion(): string {
    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    return values === null ? '' : values.platformVersion;
}

// The Chromium version by Client Hints, for a UA that is not the browser's own.
function getHintedChromiumVersion(): string {
    const values: HighEntropyValues | null = PlatformKit.highEntropyValues;

    if (values !== null) for (let i: number = 0; i < values.brands.length; i++) if (values.brands[i].brand === 'Chromium') return values.brands[i].version;

    return '';
}

// Whether this is Windows 10 or later. `os.version`, which can measure the fonts, is read only where the UA and the hints leave it open.
export function isWindows10OrLater(): boolean {
    const hint: string = getHintedVersion();
    const hintedChromium: string = getHintedChromiumVersion();
    const chromium: string = PlatformKit.engine.name === 'blink' ? PlatformKit.engine.version : '';
    const named: boolean = /\bwindows nt 10\./i.test(PlatformKit.userAgent);

    // Browser:     Chromium browsers
    // Version:     93 and 94 (with the flag `reduce-user-agent`), 107 to 109
    // Bug:         They can report "Windows NT 10.0" on Windows 7 to 8.1 too.
    // Rationale:   Their hints give 6.1 to 6.3 or 0.1 to 0.3. On http there are none, so `os.version` tells 8.1 by the fonts.
    // Sources:     https://github.com/chromium/chromium/blob/109.0.5414.168/components/embedder_support/user_agent_utils.cc#L196-L204
    //              https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11
    if (named && !/^(?:0|6\.[123])(?:\.|$)/.test(hint) && (hint !== '' || chromium === '' || isOlder(chromium, '107') || !isOlder(chromium, '110'))) return true;

    // Browser:     Chromium browsers with the UA of another system or browser, as `--user-agent` sets it
    // Version:     v ≥ 117
    // Bug:         Their Client Hints name Windows without its version.
    // Rationale:   They need Windows 10, so its version need not be known. Read in 117, 120 and 140.
    // Sources:     https://support.google.com/chrome/thread/185534985
    //              https://github.com/chromium/chromium/blob/120.0.6099.109/components/embedder_support/user_agent_utils.cc#L466-L477
    if (hint === '' && hintedChromium !== '' && !isOlder(hintedChromium, '117') && PlatformKit.os.version === '') return true;

    const version: string = PlatformKit.os.version;

    // `95`, `98` and `2000` rank above 10 as numbers.
    return /^\d/.test(version) && version !== '95' && version !== '98' && version !== '2000' && !isOlder(version, '10');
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

    return /^1(?:\.|$)/.test(getHintedVersion());
}
