import {LaunchAttempt, LaunchError, LaunchErrorCode} from "../types";

export function createLaunchError(code: LaunchErrorCode, message: string, attempted: LaunchAttempt[]): LaunchError {
    const error: LaunchError = new Error(message) as LaunchError;
    const holder: Record<string, unknown> = error as unknown as Record<string, unknown>;

    holder['code'] = code;
    holder['attempted'] = attempted;

    return error;
}

export function isLaunchError(error: unknown): error is LaunchError {
    return typeof error === 'object' && error !== null && 'attempted' in error;
}
