export declare const MANAGED_NODE_VERSION = "24.23.0";
/** Tried in order: a mirror that is fast in mainland China, then the official site. */
export declare const NODE_SOURCES: readonly ["https://npmmirror.com/mirrors/node/v24.23.0", "https://nodejs.org/dist/v24.23.0"];
export interface ManagedNodeRuntime {
    readonly root: string;
    readonly node: string;
    readonly npm: string;
    readonly bin: string;
    /** Corepack's entry scripts, which provide pnpm and Yarn on first use. */
    readonly corepack: string;
    readonly version: string;
}
export interface NodeAsset {
    readonly filename: string;
    readonly rootName: string;
    readonly windows: boolean;
    readonly sha256: string;
}
export interface DownloadProgress {
    readonly received: number;
    readonly total?: number;
}
export declare function nodeAsset(platform?: NodeJS.Platform, arch?: NodeJS.Architecture, musl?: boolean): NodeAsset | undefined;
export declare function supportedNodeVersion(version: string): boolean;
export declare function currentNodeAsset(): NodeAsset | undefined;
/** The private runtime, when it is installed and answers with the pinned version. */
export declare function managedNodeForCommands(home: string): Promise<ManagedNodeRuntime | undefined>;
/** Download the archive from the first source that answers, accepting only the official SHA-256. */
export declare function downloadVerified(asset: NodeAsset, options?: {
    sources?: readonly string[];
    fetch?: typeof fetch;
    signal?: AbortSignal;
    onProgress?: (progress: DownloadProgress) => void;
}): Promise<Uint8Array>;
/** Bytes received by the install in progress, for the settings button. */
export declare function nodeInstallProgress(): DownloadProgress | undefined;
export declare function installNodeRuntime(home: string, signal?: AbortSignal): Promise<ManagedNodeRuntime>;
/**
 * What the settings strip says about the runtime a Node project needs. A
 * project whose package manager already runs gets nothing extra; one that
 * lacks it is offered the private install only when that install would help.
 */
export declare function runtimeAdvice(input: {
    packageManager: string;
    commandFound: boolean;
    runtime?: ManagedNodeRuntime;
    installable: boolean;
}): {
    supported: boolean;
    runtimeMissing?: true;
    runtimeVersion?: string;
    reason?: string;
};
