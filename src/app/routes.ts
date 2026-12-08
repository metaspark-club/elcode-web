import type { IconName } from '../components/Icon/Icon';

export const screenGroups = ['Workspace', 'Create', 'Preferences'] as const;
export const dashboardPath = '/';
export const brandRoutePath = '/b/:brandSlug';

export function brandPath(slug: string, screenPath: string = dashboardPath): string {
  return `/b/${encodeURIComponent(slug)}${screenPath === dashboardPath ? '' : screenPath}`;
}
export const contentStudioPath = '/content-studio';
export const approvedLibraryPath = '/approved-library';

/** The post page's stages, in order, as they appear in `?stage=`. */
export const postStages = ['brief', 'caption', 'canvas', 'approval'] as const;
export type PostStage = (typeof postStages)[number];
/** The post stages the design editor can be opened from, and returns to. */
export type DesignEditorOrigin = Extract<PostStage, 'canvas' | 'approval'>;

/** Reads `?stage=`; a missing or unknown value opens the brief. */
export function parsePostStage(value: string | null): PostStage {
  return postStages.find((stage) => stage === value) ?? 'brief';
}

function postBasePath(slug: string, postId: string): string {
  return `${brandPath(slug, contentStudioPath)}/posts/${encodeURIComponent(postId)}`;
}

/** A post page, at its brief unless another stage is given. */
export function postPath(slug: string, postId: string, stage: PostStage = 'brief'): string {
  const base = postBasePath(slug, postId);
  return stage === 'brief' ? base : `${base}?${new URLSearchParams({ stage }).toString()}`;
}

/** The design editor; `from` is the post stage its *Back to post* link returns to. */
export function postDesignPath(
  slug: string,
  postId: string,
  from: DesignEditorOrigin = 'canvas',
): string {
  const path = `${postBasePath(slug, postId)}/design`;
  return from === 'canvas' ? path : `${path}?${new URLSearchParams({ from }).toString()}`;
}

/** Reads the design editor's `?from=`; anything else returns to the canvas stage. */
export function parseDesignEditorOrigin(value: string | null): DesignEditorOrigin {
  return value === 'approval' ? 'approval' : 'canvas';
}
export const strategyPath = '/brand-strategy';
export function strategySectionPath(slug: string, sectionId: string): string {
  return `${brandPath(slug, strategyPath)}/${encodeURIComponent(sectionId)}`;
}
export function strategyVersionPath(slug: string, versionNumber: number): string {
  return `${brandPath(slug, strategyPath)}/versions/${String(versionNumber)}`;
}
export const settingsPath = '/settings';
export const assetLibraryPath = '/asset-library';
export function assetLibraryFilePath(slug: string, fileId: string, archived: boolean): string {
  const params = new URLSearchParams({ asset: fileId });
  if (archived) params.set('collection', 'archived');
  return `${brandPath(slug, assetLibraryPath)}?${params.toString()}`;
}
export const intelligencePath = '/intelligence';

/** Intelligence → Evidence & facts, where facts are added, confirmed and restored. */
export function factsLedgerPath(slug: string): string {
  return `${brandPath(slug, intelligencePath)}?tab=evidence`;
}

export function evidencePath(slug: string, fileId: string, version: number) {
  return {
    pathname: brandPath(slug, intelligencePath),
    search: new URLSearchParams({
      tab: 'evidence',
      asset: fileId,
      version: String(version),
    }).toString(),
    hash: '#evidence-review',
  };
}

export const notFoundTitle = 'Page not found';

interface Screen {
  group: (typeof screenGroups)[number];
  path: string;
  title: string;
  icon: IconName;
}

export const screens = [
  {
    group: 'Workspace',
    path: dashboardPath,
    title: 'Dashboard',
    icon: 'home',
  },
  {
    group: 'Workspace',
    path: strategyPath,
    title: 'Brand strategy',
    icon: 'strategy',
  },
  {
    group: 'Workspace',
    path: assetLibraryPath,
    title: 'Asset library',
    icon: 'assets',
  },
  {
    group: 'Workspace',
    path: intelligencePath,
    title: 'Intelligence',
    icon: 'spark',
  },
  {
    group: 'Create',
    path: contentStudioPath,
    title: 'Content studio',
    icon: 'studio',
  },
  {
    group: 'Create',
    path: approvedLibraryPath,
    title: 'Approved library',
    icon: 'library',
  },
  {
    group: 'Preferences',
    path: settingsPath,
    title: 'Settings',
    icon: 'settings',
  },
] as const satisfies readonly Screen[];

/** The path of one of the sidebar's screens. */
export type ScreenPath = (typeof screens)[number]['path'];
