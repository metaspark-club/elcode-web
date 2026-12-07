import type { SourceFile } from '../../api/assets';
import type { SourceUsage } from '../../api/sourceUsage';

export function photoAssetId(fileId: string) {
  return `asset_${fileId.toLowerCase()}`;
}

// The API only promotes stored revisions to current. For photos its consent rule
// requires either confirmed consent or an explicit finding that no people are present.
export function postPhotoBlock(brandId: string, file: SourceFile, source: SourceUsage | undefined) {
  if (file.brand_id !== brandId || file.kind !== 'photo') return 'This is not a brand photo.';
  if (file.archived) return 'This photo is archived.';
  if (file.current_revision === null) return 'The upload has not finished storing.';
  if (!source) return 'Usage eligibility could not be checked.';
  const { usage } = source;
  if (
    !usage ||
    usage.brand_id !== brandId ||
    usage.file_id !== file.id ||
    usage.source_revision !== file.current_revision
  )
    return 'Review usage for this version before using it in posts.';
  if (usage.decision === 'reference_only') return 'Marked Reference only.';
  if (usage.decision !== 'use_in_posts') return 'Marked Do not use.';
  if (!usage.rights_confirmed) return 'Usage rights have not been confirmed.';
  if (
    usage.people_consent === 'unknown' ||
    (usage.people_consent !== 'yes' && usage.people_present !== false)
  )
    return 'Confirm consent or record that no people are present.';
}
