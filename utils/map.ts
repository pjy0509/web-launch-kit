import PlatformKit from "web-platform-kit";
import {escapeURIComponentString, joining, stripURL} from "./common/text";
import {isArray} from "./common/type-guards";
import {runCandidates} from "./launch/run-candidates";
import {getDefaultTimeout} from "./launch/timeouts";
import {AppOpenedBy, MapOptions, URLStringOrFallback} from "./types";

function encodeMapValue(value: string | [number, number]): string {
    if (isArray(value)) return value[0] + ',' + value[1];

    return escapeURIComponentString(value);
}

export function map(options: MapOptions = {}): Promise<AppOpenedBy> {
    const params: string[] = [];
    const candidates: [AppOpenedBy, URLStringOrFallback][] = [];
    let url: string = '';

    switch (PlatformKit.os.name) {
        case 'android':
            // Browser:     All browsers on Android
            // Version:     All versions
            // Bug:         `geo:` names a place or a search, not a route, so directions go straight to the fallback.
            // Rationale:   RFC 5870 has no parameter for a route, and Google's `google.navigation:` starts from the current place.
            // Sources:     https://developer.android.com/guide/components/google-maps-intents
            //              https://www.rfc-editor.org/rfc/rfc5870.txt
            if (typeof options.directions !== 'undefined') break;

            if (typeof options.coordinate !== 'undefined') {
                url = 'geo:' + options.coordinate[0] + ',' + options.coordinate[1];
            } else if (typeof options.query !== 'undefined') {
                url = 'geo:0,0';
                params.push('q=' + escapeURIComponentString(options.query));
            } else {
                url = 'geo:0,0';
            }

            if (typeof options.zoom !== 'undefined') params.push('z=' + options.zoom);
            if (params.length > 0) url = url + '?' + joining(params, undefined, '&');

            candidates.push(['scheme', url]);

            break;
        case 'ios':
        case 'macos':
            // Browser:     All browsers on iOS and macOS
            // Version:     All versions
            // Bug:         Apple Maps takes a place, a search or a route as `ll`, `q`, `daddr` and `saddr`, and the zoom as `z`.
            // Rationale:   Documented for http://maps.apple.com, not for `maps:`. Run on iOS 17.0 to 26.2 and macOS 26.3.
            // Sources:     https://web.archive.org/web/20201216210353/https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html
            //              Own runs of 2026-12-25
            if (typeof options.directions !== 'undefined') {
                if (typeof options.directions.destination !== 'undefined') params.push('daddr=' + encodeMapValue(options.directions.destination));
                if (typeof options.directions.origin !== 'undefined') params.push('saddr=' + encodeMapValue(options.directions.origin));
            } else if (typeof options.coordinate !== 'undefined') {
                params.push('ll=' + options.coordinate[0] + ',' + options.coordinate[1]);

                if (typeof options.label !== 'undefined') params.push('q=' + escapeURIComponentString(options.label));
            } else if (typeof options.query !== 'undefined') {
                params.push('q=' + escapeURIComponentString(options.query));
            }

            if (typeof options.zoom !== 'undefined') params.push('z=' + options.zoom);

            candidates.push(['scheme', 'maps://?' + joining(params, undefined, '&')]);

            break;
        case 'windows':
            // Browser:     All browsers on Windows
            // Version:     All versions
            // Bug:         Windows Maps opens but only says "Maps are unavailable", which the page cannot tell from a map.
            // Rationale:   Its last update, of 2025-07, ends the app. So the fallback opens at once. Run on Windows 11 (Chrome 159).
            // Sources:     https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features-resources
            //              Own runs of 2026-12-28
            break;
    }

    if (typeof options.fallback !== 'undefined') {
        candidates.push(['fallback', stripURL(options.fallback)]);
    } else {
        const params: string[] = ['api=1'];

        if (typeof options.directions !== 'undefined') {
            params.push('destination=' + encodeMapValue(options.directions.destination));

            if (typeof options.directions.origin !== 'undefined') params.push('origin=' + encodeMapValue(options.directions.origin));

            candidates.push(['fallback', 'https://www.google.com/maps/dir/?' + joining(params, undefined, '&')]);
        } else {
            if (typeof options.coordinate !== 'undefined') params.push('query=' + options.coordinate[0] + ',' + options.coordinate[1]);
            else if (typeof options.query !== 'undefined') params.push('query=' + escapeURIComponentString(options.query));
            candidates.push(['fallback', 'https://www.google.com/maps/search/?' + joining(params, undefined, '&')]);
        }
    }

    return runCandidates(candidates, getDefaultTimeout(), options.onAttempt, 'Failed to open a map.');
}
