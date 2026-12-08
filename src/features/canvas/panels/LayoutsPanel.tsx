import { useMemo } from 'react';
import { Button } from '../../../components/Button/Button';
import { DesignScene, type DesignSceneProps } from '../render/DesignScene';
import type { CanvasStore } from '../store';
import { applyTemplate } from '../variants/applyTemplate';
import { posterTemplates } from '../variants/templates';
import type { LayoutColours, LayoutFonts } from '../variants/templateTypes';
import styles from './ReviewPanels.module.css';

export function LayoutsPanel({
  scene,
  colours,
  fonts,
  store,
  editable,
  pending,
}: {
  scene: DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };
  colours: LayoutColours;
  fonts?: LayoutFonts;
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
            const layout = applyTemplate(document, template, measure, colours, fonts);
            return layout ? [{ template, layout }] : [];
          }),
    [document, measure, colours, fonts, pending],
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
                  (current) => applyTemplate(current, template, measure, colours, fonts) ?? current,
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
