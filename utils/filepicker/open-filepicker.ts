import {createHiddenElement} from "../common/create-hidden-element";
import {getGlobal, GlobalLike} from "../common/get-global";
import {isCrossOriginFrame} from "../common/page";
import {tokenize} from "../common/text";
import {isArray} from "../common/type-guards";
import {FilepickerOptions, OpenDirectoryPickerOptions, OpenFilePickerOptions} from "../types";
import {resolveFile} from "./resolve-file";

const GLOBAL: GlobalLike = getGlobal();

// `showOpenFilePicker()` throws on all but suffixes of at most 16 characters, dot included, and MIME types without parameters.
function isPickerAccept(accepts: string[]): boolean {
    for (let i: number = 0; i < accepts.length; i++) {
        if (!/^(?:\.[a-z\d+.]{0,14}[a-z\d+]|[^\s\/;,]+\/[^\s\/;,]+)$/i.test(accepts[i])) return false;
    }

    return true;
}

function canShowDirectoryPicker(): boolean {
    // Browser:     Browsers without the File System Access API; all in a frame of another origin
    // Version:     Chrome, Edge < 86, Chrome (Android) < 132, Firefox, Safari, IE (all); in such a frame all
    // Bug:         The API does not exist, or fails with a `SecurityError` in such a frame.
    // Rationale:   Found by feature detection. The rule for frames is from the specification, not run.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Window.json
    //              https://raw.githubusercontent.com/WICG/file-system-access/main/index.bs
    return typeof GLOBAL.showDirectoryPicker === 'function' && !isCrossOriginFrame();
}

function canShowOpenFilePicker(): boolean {
    // See canShowDirectoryPicker.
    return typeof GLOBAL.showOpenFilePicker === 'function' && !isCrossOriginFrame();
}

export function filepicker(options: FilepickerOptions = {}): Promise<File[]> {
    let module: HTMLInputElement | Promise<FileSystemDirectoryHandle> | Promise<FileSystemFileHandle[]>;
    let accepts: string[] = [];

    if (isArray(options.accept)) accepts = options.accept;
    else if (typeof options.accept === 'string') accepts = tokenize(options.accept);

    if (options.directory) {
        if (canShowDirectoryPicker()) {
            const option: OpenDirectoryPickerOptions = {mode: 'read'};

            if (typeof options.id !== 'undefined') option.id = options.id;
            if (typeof options.startIn !== 'undefined') option.startIn = options.startIn;

            module = (GLOBAL.showDirectoryPicker as (options?: unknown) => Promise<FileSystemDirectoryHandle>)(option);
        } else {
            const input: HTMLInputElement = createHiddenElement('input');

            input.type = 'file';
            input.webkitdirectory = true;
            input.accept = accepts.join(',');

            module = input;
        }
    } else {
        if (canShowOpenFilePicker() && isPickerAccept(accepts)) {
            const option: OpenFilePickerOptions = {};

            if (typeof options.id !== 'undefined') option.id = options.id;
            if (typeof options.startIn !== 'undefined') option.startIn = options.startIn;
            if (typeof options.multiple !== 'undefined') option.multiple = options.multiple;

            if (accepts.length > 0) {
                const acceptObject: Record<string, string[]> = {};

                option.excludeAcceptAllOption = true;
                option.types = [{
                    description: '',
                    accept: acceptObject,
                }];

                for (let i: number = 0; i < accepts.length; i++) {
                    const accept: string = accepts[i];

                    if (accept.charAt(0) === '.') {
                        if (typeof acceptObject['application/octet-stream'] === 'undefined') acceptObject['application/octet-stream'] = [];

                        acceptObject['application/octet-stream'].push(accept);
                    } else if (accept.indexOf('/') !== -1) {
                        acceptObject[accept] = [];
                    }
                }
            }

            module = (GLOBAL.showOpenFilePicker as (options?: unknown) => Promise<FileSystemFileHandle[]>)(option);
        } else {
            const input: HTMLInputElement = createHiddenElement('input');

            input.type = 'file';
            input.accept = accepts.join(',');
            if (typeof options.multiple !== 'undefined') input.multiple = options.multiple;

            module = input;
        }
    }

    return resolveFile(module);
}
