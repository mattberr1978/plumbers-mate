import { ImageResponse } from 'next/og';
import { FlameIcon } from '@/lib/brand-icon';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** iPhone home-screen icon. */
export default function AppleIcon() {
  return new ImageResponse(<FlameIcon size={180} square />, size);
}
