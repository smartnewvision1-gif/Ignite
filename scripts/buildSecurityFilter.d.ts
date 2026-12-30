export function isBlockedPublicFileName(fileName: string): boolean;
export function isBlockedPublicRequestPath(rawPathname: string): boolean;
export function pruneBlockedFilesFromDir(rootDir: string): string[];
