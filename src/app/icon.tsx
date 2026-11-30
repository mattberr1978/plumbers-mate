import { ImageResponse } from 'next/og';
import { FlameIcon } from '@/lib/brand-icon';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

/** Browser tab icon: orange flame on navy (DESIGN.md). */
export default function Icon() {
  return new ImageResponse(<FlameIcon size={64} />, size);
}
