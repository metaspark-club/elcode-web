import { validate } from '@elcode-org/contracts';
import catalogue from '@elcode-org/contracts/templates/catalogue.json';
import ctaForward from '@elcode-org/contracts/templates/template_cta_forward_v1.json';
import cutoutHero from '@elcode-org/contracts/templates/template_cutout_hero_v1.json';
import headlineBand from '@elcode-org/contracts/templates/template_headline_band_v1.json';
import headlineTop from '@elcode-org/contracts/templates/template_headline_top_v1.json';
import photoHero from '@elcode-org/contracts/templates/template_photo_hero_v1.json';
import splitBlock from '@elcode-org/contracts/templates/template_split_block_v1.json';
import statement from '@elcode-org/contracts/templates/template_statement_v1.json';
import type { LayoutTemplate } from './templateTypes';

const templates = new Map(
  [ctaForward, cutoutHero, headlineBand, headlineTop, photoHero, splitBlock, statement].map(
    (template) => [template.template_id, template],
  ),
);

export const posterTemplates = catalogue.templates.map((id) => {
  const template = templates.get(id);
  if (!template || !validate('poster-template', template).valid)
    throw new Error(`Invalid poster template ${id}`);
  return template as LayoutTemplate;
});
