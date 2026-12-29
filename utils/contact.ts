import PlatformKit from "web-platform-kit";
import {escapeURIComponentString, joining, toArray} from "./common/text";
import {isOlder} from "./common/version";
import {openIntent} from "./launch/run-candidates";
import {MailOptions, MessageOptions, TelephoneOptions} from "./types";

// An extension (`ext. 12`, `내선 12`) goes after a pause (`,`), as Android's own dialer does not read the `;ext=` of RFC 3966.
// `#` would start the URL's fragment.
function formatPhoneNumber(value: string): string {
    const extension: RegExpMatchArray | null = value.match(/^(.*?\d.*?)[\s;,(]*(?:ext(?:ension|n)?\.?|x|\uB0B4\uC120(?:\uBC88\uD638)?)\s*[=:.]?\s*(\d+)\D*$/i);
    const number: string = extension === null ? value : extension[1];

    return number.replace(/[^\d+*#,]/g, '').replace(/#/g, '%23') + (extension === null ? '' : ',' + extension[2]);
}

function sanitizeSMSRecipient(value: string): string {
    return value.replace(/[^\d+\-.]/g, '');
}

function escapeURIComponentMailAddressString(value: string): string {
    return escapeURIComponentString(value)
        .replace(/%40/g, '@')
        .replace(/%2C/gi, ',');
}

function encodeMailBody(value: string): string {
    return escapeURIComponentString(value.replace(/\r\n|\n|\r/g, '\r\n'));
}

export function telephone(options: TelephoneOptions = {}): Promise<void> {
    let url: string = 'tel:';

    // RFC 3966: `+` must not be percent-encoded. Visual separators (- . space parens) are stripped before dialing.
    // https://datatracker.ietf.org/doc/html/rfc3966#section-3
    if (typeof options.to !== 'undefined') url += formatPhoneNumber(options.to);

    return openIntent(url, 'Failed to open the dialer.');
}

export function message(options: MessageOptions = {}): Promise<void> {
    const to: string[] = toArray(options.to);
    const ios: boolean = PlatformKit.os.name === 'ios';
    let url: string = 'sms:';
    let separator: string = '?';

    // Browser:     All browsers on iOS and macOS
    // Version:     iOS ≥ 8.0, macOS (all)
    // Bug:         Of `sms:<number>,<number>` Messages takes the first number alone.
    // Rationale:   Undocumented. `open?addresses=` was run on iOS 15.5 to 27.2 and, by hand, on macOS 26.3. 8.0 is not measured.
    // Sources:     https://stackoverflow.com/questions/49543694
    //              Own runs of 2026-12-25
    if (to.length > 1 && PlatformKit.os.name === 'macos') {
        url += '//open?addresses=';
        separator = '&';
    } else if (to.length > 1 && ios && !isOlder(PlatformKit.os.version, '8.0')) {
        url += '/open?addresses=';
    }

    // Browser:     All browsers on iOS
    // Version:     iOS < 8.0 (`;`), iOS ≥ 8.0 (`&`)
    // Bug:         Reported: the text is not taken after `?` (RFC 5724), but after `;` to iOS 7 and after `&` from iOS 8.
    // Rationale:   `&` was run on iOS 15.5 to 26.6. Below that both are from reports, `;` on iOS 7 only in some cases.
    // Sources:     https://weblog.west-wind.com/posts/2013/Oct/09/Prefilling-an-SMS-on-Mobile-Devices-with-the-sms-Uri-Scheme
    //              Own runs of 2026-12-25
    if (ios) separator = isOlder(PlatformKit.os.version, '8.0') ? ';' : '&';

    // Apple's URL Scheme Reference: an sms recipient may contain only 0-9, `+`, `-` and `.`
    // https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/SMSLinks/SMSLinks.html
    if (to.length > 0) url += joining(to, sanitizeSMSRecipient);
    if (typeof options.body !== 'undefined') url += separator + 'body=' + escapeURIComponentString(options.body);

    return openIntent(url, 'Failed to open the SMS composer.');
}

export function mail(options: MailOptions = {}): Promise<void> {
    const params: string[] = [];
    const to: string[] = toArray(options.to);
    const cc: string[] = toArray(options.cc);
    const bcc: string[] = toArray(options.bcc);
    let url: string = 'mailto:';

    // RFC 6068: https://datatracker.ietf.org/doc/html/rfc6068
    if (to.length > 0) url += joining(to, escapeURIComponentMailAddressString);
    if (cc.length > 0) params.push('cc=' + joining(cc, escapeURIComponentMailAddressString));
    if (bcc.length > 0) params.push('bcc=' + joining(bcc, escapeURIComponentMailAddressString));
    if (typeof options.subject === 'string') params.push('subject=' + escapeURIComponentString(options.subject));
    if (typeof options.body === 'string') params.push('body=' + encodeMailBody(options.body));

    if (params.length > 0) url += '?' + joining(params, undefined, '&');

    return openIntent(url, 'Failed to open the mail composer.');
}
