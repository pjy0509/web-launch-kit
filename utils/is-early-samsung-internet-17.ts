import PlatformKit from "web-platform-kit";
import {createHiddenElement} from "./create-hidden-element";
import {DocumentLike, getGlobal} from "./get-global";

// 66 zero bytes in base64: with the four characters before them a token of 69 bytes (1 for the version, 64 for the signature, 4 for the payload length) and no payload.
const TOKEN_REST: string = new Array(89).join('A');

const TOKENS_PER_BATCH: number = 40;

const MAX_ROUNDS: number = 8;

// Browser:     Samsung Internet
// Version:     17.0.1.69 ≤ v < 17.0.7.34 below this time, 17.0.7.34 above it
// Bug:         Only the time of a batch tells whether signatures are checked; a page gets no answer to a token.
// Rationale:   Milliseconds for 40 tokens. Without a check a batch usually takes 0.2, with it 1.9 and more on an emulator and 0.9 on a Galaxy S26 Ultra (a current version, the fastest phone run). A busy device only adds time, so one batch below the limit is proof. One round was wrong 220 times in 10,984 on the older builds, three rounds 6 times, four to eight never.
// Sources:     Own runs of 2026-12-24 on emulators and phones, not published
const BATCH_LIMIT: number = 0.6;

let CHECKS_SIGNATURES: boolean | undefined;

function checksTokenSignatures(document: Document): boolean {
    const frame: HTMLIFrameElement = createHiddenElement('iframe', false);
    let unsigned: number = Infinity;
    let signed: number = Infinity;

    // A document keeps the tokens it was given, so they go to one that is thrown away. In a page sandboxed without `allow-same-origin` that one is out of reach, and the page's own document takes them.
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
 * Not called anywhere yet. The first call on a 17.0 build holds the main thread: on an emulator
 * 4 ms and more on the older builds, 22 ms and more on 17.0.7.34, up to 2.8 s under heavy load.
 * The answer is kept for the page. Every other browser or version gets `false` without a measurement.
 */
export function isEarlySamsungInternet17(): boolean {
    // Browser:     Samsung Internet
    // Version:     17.0.1.69 ≤ v < 17.0.7.34
    // Bug:         The user agent of every 17.0 build says `SamsungBrowser/17.0`, no more, and there is no `navigator.userAgentData`, so the version only singles out 17.0 and checksTokenSignatures() tells its builds apart.
    // Rationale:   17.0.7.34 is the first build with an origin trial policy: it checks the signature of a token in `<meta http-equiv="origin-trial">`, the older ones drop the token unread. Run on 17.0.1.69, 17.0.4.3, 17.0.6.9 and 17.0.7.34, the four 17.0 builds in Samsung's release notes; 17.0.2.69, 17.0.8.9 and 17.0.9.34 were not run.
    // Sources:     https://developer.samsung.com/internet/release-note/android-release-note.html
    //              https://github.com/chromium/chromium/blob/96.0.4664.104/third_party/blink/common/origin_trials/trial_token_validator.cc#L61-L64
    //              https://github.com/chromium/chromium/blob/96.0.4664.104/third_party/blink/common/origin_trials/trial_token.cc#L136-L167
    if (PlatformKit.browser.name !== 'samsung' || PlatformKit.compareVersion(PlatformKit.browser.version, '17.0') !== 0) return false;

    const document: DocumentLike | undefined = getGlobal().document;

    if (typeof document === 'undefined') return false;
    if (typeof CHECKS_SIGNATURES === 'undefined') CHECKS_SIGNATURES = checksTokenSignatures(document);

    return !CHECKS_SIGNATURES;
}
