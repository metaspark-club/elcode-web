import { useState } from 'react';
import { useDesignChecks } from '../checks/useDesignChecks';
import { DesignScene, type DesignSceneProps } from '../render/DesignScene';
import type { useDesignResources } from '../render/useDesignResources';
import type { CanvasStore } from '../store';
import type { readBrandStyle } from './brandStyle';
import { ChecksPanel } from './ChecksPanel';
import { LayoutsPanel } from './LayoutsPanel';
import styles from './ReviewPanels.module.css';

export function DesignReviewPanels({
  scene,
  resources,
  brandStyle,
  store,
  editable,
  layoutsOpen,
  onLayoutsOpen,
}: {
  scene: DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };
  resources: ReturnType<typeof useDesignResources>;
  brandStyle: ReturnType<typeof readBrandStyle>;
  store: CanvasStore;
  editable: boolean;
  layoutsOpen: boolean;
  onLayoutsOpen: (open: boolean) => void;
}) {
  const [checksOpen, setChecksOpen] = useState(false);
  const { svgRef, warnings } = useDesignChecks(
    checksOpen ? scene : undefined,
    resources.assets,
    brandStyle.colours.map(({ colour }) => colour),
    resources.fontsPending || resources.imagesPending,
  );
  return (
    <div className={styles.panels}>
      <details
        onToggle={(event) => {
          onLayoutsOpen(event.currentTarget.open);
        }}
      >
        <summary>Layouts</summary>
        {layoutsOpen && (
          <LayoutsPanel
            scene={scene}
            colours={brandStyle.layoutColours}
            fonts={brandStyle.layoutFonts}
            store={store}
            editable={editable}
            pending={resources.fontsPending || resources.layoutFontsPending}
          />
        )}
      </details>
      <details
        onToggle={(event) => {
          setChecksOpen(event.currentTarget.open);
        }}
      >
        <summary>Checks</summary>
        {checksOpen && (
          <>
            <div hidden>
              <DesignScene {...scene} svgRef={svgRef} />
            </div>
            <ChecksPanel warnings={warnings} store={store} editable={editable} />
          </>
        )}
      </details>
    </div>
  );
}
