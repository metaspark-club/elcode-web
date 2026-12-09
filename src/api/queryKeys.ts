/**
 * Every TanStack Query key the app uses, in one place. Brand data sits under `['brands', brandId]`,
 * so invalidating that prefix (or `['brands']`) reaches all of a brand's queries, its operations
 * included. Keys that extend another key are built from it, so a prefix invalidation stays exact.
 */
type Brand = string;
type PostTarget = { brandId: string; postId: string };

const brand = (brandId: Brand) => ['brands', brandId] as const;
const post = (brandId: Brand, postId: string) => [...brand(brandId), 'posts', postId] as const;
const design = ({ brandId, postId }: PostTarget) => [...post(brandId, postId), 'design'] as const;
const captions = (brandId: Brand, postId: string) =>
  [...post(brandId, postId), 'captions'] as const;

export const queryKeys = {
  brands: ['brands'] as const,
  brand,
  settings: ['settings'] as const,
  strategyQuestions: ['strategy', 'questions'] as const,

  operation: (brandId: Brand, operationId: string) =>
    [...brand(brandId), 'operations', operationId] as const,

  assets: (brandId: Brand) => [...brand(brandId), 'files'] as const,
  assetPreview: (brandId: Brand, fileId: string, revision: number) =>
    ['asset-preview', brandId, fileId, revision] as const,
  facts: (brandId: Brand) => [...brand(brandId), 'facts'] as const,
  processing: (brandId: Brand) => [...brand(brandId), 'processing'] as const,
  evidence: (brandId: Brand) => [...brand(brandId), 'evidence'] as const,
  passages: (brandId: Brand) => [...brand(brandId), 'passages'] as const,
  reviewQueue: (brandId: Brand) => [...brand(brandId), 'review-queue'] as const,
  sourceUsage: (brandId: Brand, fileId: string, version: number) =>
    [...brand(brandId), 'source-usage', fileId, version] as const,

  conflicts: (brandId: Brand) => [...brand(brandId), 'conflicts'] as const,
  followUps: (brandId: Brand) => [...brand(brandId), 'follow-up-questions'] as const,
  nextAction: (brandId: Brand) => [...brand(brandId), 'next-action'] as const,
  knowledgeCheck: (brandId: Brand, kind: string) =>
    [...brand(brandId), 'knowledge-check', kind] as const,

  strategyAnswers: (brandId: Brand) => [...brand(brandId), 'strategy', 'answers'] as const,
  strategySuggestions: (brandId: Brand) => [...brand(brandId), 'strategy', 'suggestions'] as const,
  strategySuggestionGeneration: (brandId: Brand) =>
    [...brand(brandId), 'strategy-suggestion-generation'] as const,
  strategyPackage: (brandId: Brand) => [...brand(brandId), 'strategy', 'package'] as const,
  strategyVersions: (brandId: Brand) => [...brand(brandId), 'strategy', 'versions'] as const,
  strategyVersion: (brandId: Brand, versionNumber: number) =>
    [...brand(brandId), 'strategy', 'versions', versionNumber] as const,

  posts: (brandId: Brand) => [...brand(brandId), 'posts'] as const,
  post,
  captions,
  captionWrites: (brandId: Brand, postId: string) =>
    [...captions(brandId, postId), 'write'] as const,
  design,
  designGeneration: (target: PostTarget) => [...design(target), 'generation'] as const,
  designFont: (brandId: Brand, font: string) => [...brand(brandId), 'design-font', font] as const,
  designAssets: (brandId: Brand, ids: readonly string[]) =>
    [...brand(brandId), 'design-assets', ids] as const,
  designImageSize: (brandId: Brand, assetId: string, url: string) =>
    [...brand(brandId), 'design-image-size', assetId, url] as const,
  rejectedDesignAssets: (brandId: Brand, ids: readonly string[]) =>
    [...brand(brandId), 'rejected-design-assets', ids] as const,
  finalApproval: (target: PostTarget) =>
    [...post(target.brandId, target.postId), 'final-approval'] as const,

  library: (brandId: Brand) => [...brand(brandId), 'library'] as const,
  libraryPost: ({ brandId, postId }: PostTarget) =>
    [...brand(brandId), 'library-post', postId] as const,
};
