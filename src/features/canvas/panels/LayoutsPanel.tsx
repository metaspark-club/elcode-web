import { useMemo } from 'react';
import { Button } from '../../../components/Button/Button';
import { DesignScene, type DesignSceneProps } from '../render/DesignScene';
import type { CanvasStore } from '../store';
import { applyTemplate, type LayoutColours } from '../variants/applyTemplate';
import { posterTemplates } from '../variants/templates';
import styles from './ReviewPanels.module.css';

export function LayoutsPanel({
  scene,
  colours,
  store,
  editable,
  pending,
}: {
  scene: DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };
  colours: LayoutColours;
  store: CanvasStore;
  editable: boolean;
  pending: boolean;
}) {
  const { document, measure } = scene;
  const variants = useMemo(
    () =>
      pending
        ? []
        : posterTemplates.flatMap((template) => {
            const layout = applyTemplate(document, template, measure, colours);
            return layout ? [{ template, layout }] : [];
          }),
    [document, measure, colours, pending],
  );

  return (
    <section className={styles.body} aria-label="Layouts">
      {pending ? <p role="status">Preparing layouts…</p> : null}
      {!pending && !variants.length ? <p>No layouts fit this design’s current content.</p> : null}
      <ul className={styles.layouts}>
        {variants.map(({ template, layout }) => (
          <li key={template.template_id}>
            <Button
              className={styles.layout}
              aria-pressed={document.canvas.template === template.template_id}
              disabled={!editable}
              onClick={() => {
                store.apply(
                  (current) => applyTemplate(current, template, measure, colours) ?? current,
                );
              }}
            >
              <span aria-hidden="true">
                <DesignScene {...scene} document={layout} />
              </span>
              {template.name}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
