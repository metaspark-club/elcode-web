import type { DesignLayer } from '../model';

const roleNames: Record<DesignLayer['role'], string> = {
  background: 'Background',
  logo: 'Logo',
  cutout: 'Cutout',
  photo: 'Photo',
  graphic: 'Graphic',
  scrim: 'Scrim',
  decoration: 'Decoration',
  headline: 'Headline',
  subhead: 'Subhead',
  cta: 'Call to action',
  tag: 'Tag',
  disclaimer: 'Disclaimer',
  text: 'Text',
};

export function layerLabel(layer: DesignLayer) {
  return layer.name || roleNames[layer.role];
}

export function layerState(layer: DesignLayer) {
  return [layer.hidden && 'Hidden', layer.locked && 'Locked'].filter(Boolean).join(' · ');
}
