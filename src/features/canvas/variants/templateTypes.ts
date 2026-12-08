import type { PosterTemplate, PosterTemplateTextSlot } from '@elcode-org/contracts';
import type { DesignTextProps } from '../model';

export type LayoutColourRole = PosterTemplate['scrim']['colour_role'];
export type LayoutColours = Partial<Record<LayoutColourRole, string>>;
export type LayoutFonts = Partial<
  Record<
    PosterTemplateTextSlot['font_role'],
    Pick<DesignTextProps, 'font_family' | 'font_asset_id'>
  >
>;

export type LayoutTextSlot = PosterTemplateTextSlot;
export type LayoutTemplate = PosterTemplate;
