import type { ContentAssetId, DesignTextProps } from '../model';

export interface FontRequirement {
  family: string;
  weight: number;
  italic: boolean;
  assetId?: ContentAssetId;
}

export function fontRequirement(props: DesignTextProps): FontRequirement {
  return {
    family: props.font_family,
    weight: props.font_weight,
    italic: props.italic ?? false,
    ...(props.font_asset_id && { assetId: props.font_asset_id }),
  };
}

export function fontKey(font: FontRequirement): string {
  return JSON.stringify([font.assetId, font.family, font.weight, font.italic]);
}

export function cssString(value: string): string {
  return `"${value.replace(/["\\\n\r\f]/gu, (char) => `\\${char.charCodeAt(0).toString(16)} `)}"`;
}

export function registeredFamily(font: FontRequirement): string {
  return font.assetId ? `elcode-brand-${font.assetId}` : font.family;
}

const genericFamilies = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
]);

export function cssFontFamily(props: DesignTextProps): string {
  const family = registeredFamily(fontRequirement(props));
  return genericFamilies.has(family.toLowerCase()) ? family : cssString(family);
}

export function displayText(text: string, textCase: DesignTextProps['text_case']): string {
  return textCase === 'upper' ? text.toUpperCase() : text;
}
