/** Restrict the optional Vue-style warning to phone-sized landscape viewports. */
export function isMobileLandscape(width: number, height: number): boolean {
    return width <= 1024 && height <= 600 && width > height;
}
