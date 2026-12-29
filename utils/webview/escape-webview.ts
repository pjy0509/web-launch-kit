import PlatformKit from "web-platform-kit";
import {getTopmostWindow} from "../common/get-topmost-window";
import {isWebURL, stripURL} from "../common/text";
import {isInWebview} from "../launch/can-open";
import {createLaunchError} from "../launch/errors";
import {openURL} from "../launch/open-url";
import {getEscapeTimeout} from "../launch/timeouts";
import {EscapeWebviewDoor, EscapeWebviewOptions, EscapeWebviewResult} from "../types";
import {createEscapeWebviewDoor, stripEscapeParameter} from "./escape-door";
import {isEscapeLooping, writeEscapeMark} from "./escape-mark";

const DEFAULT_ESCAPE_COOLDOWN: number = 3000;

export function escapeWebview(options: EscapeWebviewOptions = {}): Promise<EscapeWebviewResult> {
    if (!isInWebview()) return Promise.reject(createLaunchError('not-in-webview', 'Escaping the webview is not needed: the current environment is not an in-app browser or webview. (userAgent: "' + PlatformKit.userAgent + '")', []));

    const url: string = typeof options.url !== 'undefined' ? stripURL(options.url) : getTopmostWindow().location.href;

    if (!isWebURL(url)) return Promise.reject(createLaunchError('not-a-web-url', 'Cannot escape the webview: only http(s) URLs can be reopened in an external browser. (url: "' + url + '")', []));

    const door: EscapeWebviewDoor | undefined = createEscapeWebviewDoor(url);

    if (typeof door === 'undefined') return Promise.reject(createLaunchError('no-escape-route', 'Failed to escape the webview: no escape route is available in the current environment. (userAgent: "' + PlatformKit.userAgent + '")', []));

    // Every door can land back on the page that opened it, and that page would open it again.
    const cooldown: number = typeof options.cooldown === 'number' ? options.cooldown : DEFAULT_ESCAPE_COOLDOWN;

    const mark: string = stripEscapeParameter(url, door.route);

    if (isEscapeLooping(mark, cooldown, door.reloads)) {
        return Promise.reject(createLaunchError('escape-cooldown', 'Refusing to escape the webview again: this tab escaped to the same URL moments ago and the browser reports no active gesture, so the reopened page may have landed back here. (route: "' + door.route + '")', []));
    }

    writeEscapeMark(new Date().getTime(), mark);

    const result: EscapeWebviewResult = {route: door.route, url: door.url, verified: door.observable};

    return openURL(0, door.url, getEscapeTimeout(), {unverified: !door.observable})
        .then(function (): EscapeWebviewResult {
            return result;
        }, function (): never {
            // openURL rejects without a reason.
            throw createLaunchError('escape-failed', 'The escape was issued and the page never left. (route: "' + door.route + '", url: "' + door.url + '")', []);
        });
}
