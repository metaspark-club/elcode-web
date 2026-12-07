export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function normalizeHex(value: string): string | undefined {
  const digits = value.trim().replace(/^#/u, '');
  if (/^[\da-f]{3}$/iu.test(digits)) {
    return '#' + digits.toLowerCase().replace(/[\da-f]/gu, '$&$&');
  }
  return /^[\da-f]{6}$/iu.test(digits) ? '#' + digits.toLowerCase() : undefined;
}

export function hexToHsv(hex: string): Hsv {
  const channel = (index: number) => parseInt(hex.slice(index, index + 2), 16) / 255;
  const r = channel(1);
  const g = channel(3);
  const b = channel(5);
  const v = Math.max(r, g, b);
  const delta = v - Math.min(r, g, b);
  const sector = !delta
    ? 0
    : v === r
      ? (g - b) / delta
      : v === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta;
  return { h: (sector * 60 + 360) % 360, s: v === 0 ? 0 : delta / v, v };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (offset: number) => {
    const sector = (offset + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(sector, 4 - sector, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return '#' + channel(5) + channel(3) + channel(1);
}
