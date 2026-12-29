import PlatformKit from "web-platform-kit";
import {createHiddenElement} from "./create-hidden-element";
import {DocumentLike, getGlobal} from "./get-global";

// 66 zero bytes in base64. With the four characters before them: version (1 byte), signature (64), payload length (4).
const TOKEN_REST: string = new Array(89).join('A');

const TOKENS_PER_BATCH: number = 40;

// On the older builds three rounds were wrong 6 times in 10,984, four to eight never.
const MAX_ROUNDS: number = 8;

// Browser:     Samsung Internet
// Version:     17.0.1.69 ≤ v < 17.0.7.34 below this time, 17.0.7.34 above it
// Bug:         Only the time of a batch tells whether signatures are checked: a page gets no answer to a token.
// Rationale:   Milliseconds for 40 tokens: usually 0.2 without a check, 0.9 and more with one. Load only adds time.
// Sources:     Own runs of 2026-12-24
const BATCH_LIMIT: number = 0.6;

let CHECKS_SIGNATURES: boolean | undefined;

function checksTokenSignatures(document: Document): boolean {
    const frame: HTMLIFrameElement = createHiddenElement('iframe', false);
    let unsigned: number = Infinity;
    let signed: number = Infinity;

    // A document keeps its tokens, so a throwaway one gets them. In a sandbox without `allow-same-origin` it is out of reach.
    document.documentElement.appendChild(frame);

    const owner: Document = frame.contentDocument || document;
    const meta: HTMLMetaElement = owner.createElement('meta');

    function measure(version: string): number {
        const start: number = performance.now();

        // Two tokens in turn, so that no engine can skip an unchanged value.
        for (let i: number = 0; i < TOKENS_PER_BATCH; i++) meta.content = version + (i % 2 === 0 ? 'AA' : 'AB') + TOKEN_REST;

        return performance.now() - start;
    }

    meta.httpEquiv = 'origin-trial';
    owner.head.appendChild(meta);

    for (let round: number = 0; round < MAX_ROUNDS && signed >= BATCH_LIMIT; round++) {
        // Version 0 is refused before the signature, version 2 has it checked.
        unsigned = Math.min(unsigned, measure('AA'));
        signed = Math.min(signed, measure('Ag'));
    }

    owner.head.removeChild(meta);
    document.documentElement.removeChild(frame);

    return signed >= BATCH_LIMIT && signed > unsigned * 2 + 0.3;
}

/**
 * Whether this is Samsung Internet 17.0.1.69 ≤ v < 17.0.7.34, which the user agent does not tell.
 *
 * Not called anywhere yet. The first call on a 17.0 build holds the main thread:
 * 4 ms and more on an emulator, up to 2.8 s under heavy load. The answer is kept for the page.
 */
export function isEarlySamsungInternet17(): boolean {
    // Browser:     Samsung Internet
    // Version:     17.0.1.69 ≤ v < 17.0.7.34
    // Bug:         Every 17.0 build says only `SamsungBrowser/17.0` and has no `navigator.userAgentData`.
    // Rationale:   17.0.7.34 is the first that checks a token's signature. Not run on 17.0.2.69, 17.0.8.9 and 17.0.9.34.
    // Sources:     https://developer.samsung.com/internet/release-note/android-release-note.html
    //              https://github.com/chromium/chromium/blob/96.0.4664.104/third_party/blink/common/origin_trials/trial_token_validator.cc#L61-L64
    if (PlatformKit.browser.name !== 'samsung' || PlatformKit.compareVersion(PlatformKit.browser.version, '17.0') !== 0) return false;

    const document: DocumentLike | undefined = getGlobal().document;

    if (typeof document === 'undefined') return false;
    if (typeof CHECKS_SIGNATURES === 'undefined') CHECKS_SIGNATURES = checksTokenSignatures(document);

    return !CHECKS_SIGNATURES;
}
