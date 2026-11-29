import type { IncomingMessage } from 'node:http';
export declare class HttpError extends Error {
    readonly status: number;
    readonly code?: string | undefined;
    constructor(status: number, message: string, code?: string | undefined);
}
/** Bounded object payloads; malformed input must not expose its contents. */
export declare function readBody(req: IncomingMessage): Promise<Record<string, unknown>>;
export interface RouteConnection {
    requestRejection?(request: IncomingMessage): unknown;
    admit?(request: IncomingMessage): unknown;
}
/** Check DSH admission before reading an action. Hosts lacking either contract return 503. */
export declare function routeRejection(request: IncomingMessage, connection: RouteConnection | undefined): Promise<401 | 403 | 503 | undefined>;
