import { validate } from '@elcode-org/contracts';
import type { StrategyAnswer } from '../../../api/strategy';
import { isRecord } from '../../strategy/answerValue';
import { bundledFontFamilies } from '../layout/loadFonts';
import type { DesignTextProps } from '../model';
import type { LayoutColours, LayoutFonts } from '../variants/templateTypes';
import type { ColourSwatch } from './ColourPicker';

export type FontChoice = Pick<DesignTextProps, 'font_family' | 'font_asset_id'>;

export function fontChoiceKey(font: FontChoice) {
  return JSON.stringify([font.font_family, font.font_asset_id]);
}

export const appFonts: readonly FontChoice[] = bundledFontFamilies.map((font_family) => ({
  font_family,
}));

export function readBrandStyle(answers: readonly StrategyAnswer[] | undefined) {
  const rows = (question: string, field: string) => {
    const value = answers?.find(({ question_id }) => question_id === question)?.value[field];
    return Array.isArray(value) ? value.filter(isRecord) : [];
  };
  const colours = new Map<string, ColourSwatch>();
  const layoutColours: LayoutColours = {};
  for (const { hex, name, role } of rows('6.3', 's6.colours')) {
    if (typeof hex !== 'string' || !validate('content-hex-colour', hex).valid) continue;
    const colour = hex.toLowerCase();
    const label =
      typeof name === 'string' && name.trim() ? name.trim() + ' (' + colour + ')' : colour;
    if (!colours.has(colour)) colours.set(colour, { colour, label });
    if (role === 'background' || role === 'text' || role === 'accent' || role === 'neutral')
      layoutColours[role] ??= colour;
  }
  const fonts = new Map<string, FontChoice>();
  const layoutFonts: LayoutFonts = {};
  for (const { family, asset_id, role } of rows('6.4', 's6.fonts')) {
    if (typeof family !== 'string' || !family.trim()) continue;
    const bundled = bundledFontFamilies.find(
      (name) => name.toLowerCase() === family.trim().toLowerCase(),
    );
    const font_family = bundled ?? family.trim();
    // Strategy stores the source file ID. The design endpoint uses the same ID with an asset_ prefix.
    const assetId = typeof asset_id === 'string' ? 'asset_' + asset_id.toLowerCase() : undefined;
    const font: FontChoice = { font_family };
    if (assetId && validate('content-asset-id', assetId).valid) font.font_asset_id = assetId;
    fonts.set(fontChoiceKey(font), font);
    if (role === 'headline' || role === 'body') layoutFonts[role] ??= font;
  }
  return { colours: [...colours.values()], fonts: [...fonts.values()], layoutColours, layoutFonts };
}
