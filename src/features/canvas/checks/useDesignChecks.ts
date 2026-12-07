import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ContentAssetId, DesignDocument } from '../model';
import type { DesignSceneProps } from '../render/DesignScene';
import { checkDesign, type DesignWarning } from './designChecks';
import { sampleScene } from './sampleScene';

type CheckScene = DesignSceneProps & { measure: NonNullable<DesignSceneProps['measure']> };

export const checksUnavailable: DesignWarning = {
  code: 'checks-unavailable',
  message: 'Design checks could not be completed for this version.',
};

export function useDesignChecks(
  scene: CheckScene | undefined,
  assets: ReadonlyMap<ContentAssetId, { download_url: string }>,
  colours: readonly string[],
  pending: boolean,
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const document = scene?.document;
  const key = JSON.stringify([
    [...(scene?.images ?? [])],
    [...(scene?.fonts ?? [])],
    [...assets].map(([id, asset]) => [id, asset.download_url]),
    colours,
  ]);
  const [result, setResult] = useState<{
    document: DesignDocument;
    key: string;
    warnings: DesignWarning[];
  }>();

  const run = useEffectEvent(async (document: DesignDocument, key: string, signal: AbortSignal) => {
    if (!svgRef.current || !scene) return;
    try {
      const samples = await sampleScene(
        svgRef.current.cloneNode(true) as SVGSVGElement,
        document,
        scene.fonts,
        new Map([...assets].map(([id, asset]) => [id, asset.download_url])),
        signal,
      );
      if (!signal.aborted)
        setResult({
          document,
          key,
          warnings: checkDesign(document, scene.measure, scene.images, samples, colours),
        });
    } catch {
      if (!signal.aborted) setResult({ document, key, warnings: [checksUnavailable] });
    }
  });

  useEffect(() => {
    if (!document || pending) return;
    const controller = new AbortController();
    void run(document, key, controller.signal);
    return () => {
      controller.abort();
    };
  }, [document, key, pending]);

  return {
    svgRef,
    warnings:
      !pending && result && result.document === document && result.key === key
        ? result.warnings
        : undefined,
  };
}
