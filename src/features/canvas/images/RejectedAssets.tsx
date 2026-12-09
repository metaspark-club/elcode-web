import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../../../api/ApiProvider';
import { getDesignAssetLinks } from '../../../api/designs';
import { Button } from '../../../components/Button/Button';
import type { DesignDocument } from '../model';
import { layerAssetIds } from '../render/sceneResources';
import styles from '../DesignEditor.module.css';
import { queryKeys } from '../../../api/queryKeys';

export class RejectedDesignAssets extends Error {
  constructor(readonly document: DesignDocument) {
    super('The design refers to an unavailable asset.');
  }
}

export function RejectedAssets({
  brandId,
  rejected,
  document,
  onRemove,
  onRetry,
}: {
  brandId: string;
  rejected: RejectedDesignAssets;
  document: DesignDocument;
  onRemove?: (layerId: string) => void;
  onRetry?: () => void;
}) {
  const client = useApiClient();
  const ids = [...new Set(rejected.document.layers.flatMap(layerAssetIds))].sort();
  const links = useQuery({
    queryKey: queryKeys.rejectedDesignAssets(brandId, ids),
    queryFn: ({ signal }) => getDesignAssetLinks(client, brandId, ids, signal),
    enabled: ids.length > 1,
    refetchOnMount: 'always',
  });
  const linked = new Set(links.isSuccess ? links.data.map(({ asset_id }) => asset_id) : ids);
  const missing = ids.filter((assetId) => !linked.has(assetId));
  const suspects = new Set(missing.length ? missing : ids);
  const affected = document.layers.filter((layer) =>
    layerAssetIds(layer).some((id) => suspects.has(id)),
  );
  const checking = ids.length > 1 && links.isFetching;

  return (
    <div className={styles.alert} role="alert">
      <p>
        {checking
          ? 'The draft contains an unavailable file. Checking which layers use it…'
          : missing.length || ids.length === 1
            ? 'The draft contains an unavailable file. Check the layers below.'
            : 'The draft contains an unavailable file. The server did not identify it. Check the layers below.'}
      </p>
      {!checking && affected.length ? (
        <ul className={styles.rejectedLayers}>
          {affected.map((layer) => {
            const name = layer.name ?? (layer.role === 'background' ? 'Background' : layer.id);
            return (
              <li key={layer.id}>
                <strong>{name}</strong>
                {onRemove ? (
                  <Button
                    onClick={() => {
                      onRemove(layer.id);
                    }}
                  >
                    {layer.role === 'background' ? 'Remove background image' : `Remove ${name}`}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {!checking && onRetry ? <Button onClick={onRetry}>Retry save</Button> : null}
    </div>
  );
}
