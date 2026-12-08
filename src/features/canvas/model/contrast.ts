type Rgb = readonly [number, number, number];

export function rgbChannels(rgb: number): Rgb {
  return [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
}

export function composite(foreground: Rgb, opacity: number, background: Rgb): Rgb {
  const channel = (index: 0 | 1 | 2) =>
    foreground[index] * opacity + background[index] * (1 - opacity);
  return [channel(0), channel(1), channel(2)];
}

function luminance([red, green, blue]: Rgb) {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

export function hasTextContrast(colour: string, opacity: number, background: Rgb) {
  const foreground = rgbChannels(parseInt(colour.slice(1), 16));
  const text = luminance(composite(foreground, opacity, background));
  const behind = luminance(background);
  return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05) >= 4.5;
}
