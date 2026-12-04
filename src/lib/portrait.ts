/**
 * Responsive copies of the portrait. The source JPG is 1180x1475 (~190 KiB)
 * but the hero shows it at 120x150 CSS px (96x120 on narrow screens), so the
 * hero uses small WebP copies and the JPG stays only for social previews.
 * Regenerate the copies if the source image changes.
 */
export const PORTRAIT_WIDTHS = [192, 240, 360] as const;

/** Matches the hero's CSS: 96px wide at <=700px, 120px otherwise. */
export const PORTRAIT_SIZES = '(max-width: 700px) 96px, 120px';

const variant = (avatar: string, width: number) => avatar.replace(/\.jpe?g$/i, `-${width}.webp`);

export function portraitSrcset(avatar: string): string | undefined {
  if (!/\.jpe?g$/i.test(avatar)) return undefined;
  return PORTRAIT_WIDTHS.map((w) => `${variant(avatar, w)} ${w}w`).join(', ');
}

export function portraitSrc(avatar: string): string {
  return /\.jpe?g$/i.test(avatar) ? variant(avatar, 240) : avatar;
}
