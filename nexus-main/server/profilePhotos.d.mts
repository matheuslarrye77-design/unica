export function readProfilePhotos(dir?: string): Record<string, string>;
export function liveAvatar(photos: Record<string, string>, userId: string | undefined, stored: string | undefined): string;
export function hydrateProfilePhotos(dir?: string): Promise<Record<string, string>>;
export function saveProfilePhoto(dir: string, userId: string, url: string): Promise<Record<string, string> | null>;
