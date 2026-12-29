import {AsyncIterator, FileSystemDirectoryHandleLike, IteratorResult} from "../types";

function flatten<T>(arrays: T[][]): T[] {
    const result: T[] = [];

    for (let i: number = 0; i < arrays.length; i++) {
        const sub: T[] = arrays[i];

        for (let j: number = 0; j < sub.length; j++) {
            result.push(sub[j]);
        }
    }

    return result;
}

function isFileSystemFileHandle(handle: FileSystemHandle): handle is FileSystemFileHandle {
    return handle.kind === 'file';
}

export function isFileSystemDirectoryHandle(handle: FileSystemHandle): handle is FileSystemDirectoryHandle {
    return handle.kind === 'directory';
}

export function fileListToArray(fileList: FileList | null): File[] {
    const files: File[] = [];

    if (fileList === null) return files;

    for (let i: number = 0; i < fileList.length; i++) {
        const file: File = fileList[i];

        files.push(file);
    }

    return files;
}

function setWebkitRelativePath(file: File, path: string = file.webkitRelativePath): File {
    Object.defineProperty(
        file,
        'webkitRelativePath',
        {
            value: path,
            writable: false,
            configurable: true,
            enumerable: true,
        }
    );

    return file;
}

export function walk(directory: FileSystemDirectoryHandle, basePath: string = ''): Promise<File[]> {
    return new Promise(function (resolve: (files: File[]) => void, reject: (reason?: any) => void): void {
        const iterator: AsyncIterator<FileSystemHandle> = (directory as FileSystemDirectoryHandleLike).values();
        const handles: FileSystemHandle[] = [];

        function collectNext(): void {
            iterator
                .next()
                .then(function (result: IteratorResult<FileSystemHandle>): void {
                    if (result.done) {
                        processHandles();
                        return;
                    }

                    handles.push(result.value);
                    collectNext();
                })
                .catch(reject);
        }

        function processHandles(): void {
            const promises: Promise<File[]>[] = [];

            for (let i: number = 0; i < handles.length; i++) {
                const handle: FileSystemHandle = handles[i];
                const name: string = handle.name;
                let path: string;

                if (basePath === '') path = name;
                else path = basePath + '/' + name;

                if (isFileSystemFileHandle(handle)) {
                    const filePromise: Promise<File[]> = handle
                        .getFile()
                        .then(function (file: File): File[] {
                            return [setWebkitRelativePath(file, path)];
                        });

                    promises.push(filePromise);
                } else if (isFileSystemDirectoryHandle(handle)) {
                    promises.push(walk(handle, path));
                }
            }

            Promise
                .all(promises)
                .then(flatten)
                .then(resolve)
                .catch(reject);
        }

        collectNext();
    });
}
