// Flame on navy, drawn the same as FlameMark. Colours are the DESIGN.md tokens
// (ImageResponse can't read CSS variables, so the values are repeated here).
const INK = '#14213d';
const PRIMARY = '#c2410c';
const ACCENT = '#f2b544';

export function FlameIcon({ size, square = false }: { size: number; square?: boolean }) {
  return (
    <div style={{ width: size, height: size, display: 'flex', background: INK, borderRadius: square ? 0 : size / 4 }}>
      <svg width={size} height={size} viewBox="0 0 40 40">
        <path d="M20 7c4.5 6.2 9 10.4 9 16.2a9 9 0 0 1-18 0C11 17.4 15.5 13.2 20 7z" fill={PRIMARY} />
        <path d="M20 19.5c2.2 2.9 3.8 4.6 3.8 6.9a3.8 3.8 0 0 1-7.6 0c0-2.3 1.6-4 3.8-6.9z" fill={ACCENT} />
      </svg>
    </div>
  );
}
