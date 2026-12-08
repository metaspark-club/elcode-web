import { cssFontFamily, displayText } from '../layout/fontRequirement';
import type { SceneFonts } from '../layout/loadFonts';
import { layoutText, textLineHeight, type MeasureText } from '../layout/textLayout';
import type { DesignLayerText } from '../model';
import { ResourcePlaceholder } from './ResourcePlaceholder';
import { fontIssue } from './sceneResources';

export function TextArtwork({
  layer,
  fonts,
  measure,
}: {
  layer: DesignLayerText;
  fonts: SceneFonts;
  measure: MeasureText;
}) {
  const issue = fontIssue(layer, fonts);
  const { bbox, props } = layer;
  if (issue && props.font_asset_id) return <ResourcePlaceholder box={bbox} issue={issue} />;

  const { x, y, w, h } = bbox;
  const { lines, font_size } = layoutText(props, bbox, measure);
  const lineHeight = textLineHeight({ ...props, font_size });
  const spareHeight = h - lines.length * lineHeight;
  const yOffset =
    props.valign === 'bottom' ? spareHeight : props.valign === 'middle' ? spareHeight / 2 : 0;
  const textX = { left: x, center: x + w / 2, right: x + w }[props.align];
  const anchor = ({ left: 'start', center: 'middle', right: 'end' } as const)[props.align];

  return (
    <text
      data-scene-issue={issue?.kind}
      x={textX}
      textAnchor={anchor}
      dominantBaseline="central"
      direction="ltr"
      fontFamily={cssFontFamily(props)}
      fontWeight={props.font_weight}
      fontSize={font_size}
      fontStyle={props.italic ? 'italic' : 'normal'}
      fill={props.colour}
      letterSpacing={props.letter_spacing}
      xmlSpace="preserve"
      // The app forbids synthesised faces; poster text may still be slanted without an italic file.
      style={{ whiteSpace: 'pre', tabSize: 1, fontSynthesis: props.italic ? 'style' : 'none' }}
    >
      {lines.map((line, index) => (
        <tspan key={index} x={textX} y={y + yOffset + (index + 0.5) * lineHeight}>
          {displayText(line, props.text_case)}
        </tspan>
      ))}
    </text>
  );
}
