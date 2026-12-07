import type { DesignBbox } from '../model';
import type { SceneIssue } from './sceneResources';

export function ResourcePlaceholder({ box, issue }: { box: DesignBbox; issue: SceneIssue }) {
  const { x, y, w, h } = box;
  const label =
    issue.kind === 'failed-font'
      ? 'Missing font'
      : issue.kind === 'missing-mask'
        ? 'Missing mask'
        : 'Missing image';
  const details =
    issue.kind === 'failed-font' ? `${issue.font.family} (${issue.error})` : issue.assetId;

  return (
    <g data-scene-issue={issue.kind}>
      <title>{`${label} — ${details}`}</title>
      <rect x={x} y={y} width={w} height={h} fill="#fce8e6" stroke="#9c3434" strokeWidth={1} />
      <text
        x={x + w / 2}
        y={y + h / 2}
        dominantBaseline="central"
        textAnchor="middle"
        fontFamily="sans-serif"
        fontSize={Math.min(22, h / 2, w / 8)}
        fontWeight={700}
        fill="#742828"
      >
        {label}
      </text>
    </g>
  );
}
