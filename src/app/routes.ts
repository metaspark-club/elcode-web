import type { IconName } from '../components/Icon/Icon';

export const screenGroups = ['Workspace', 'Create', 'Preferences'] as const;
export const dashboardPath = '/';
export const brandRoutePath = '/b/:brandSlug';

export function brandPath(slug: string, screenPath: string = dashboardPath): string {
  return `/b/${encodeURIComponent(slug)}${screenPath === dashboardPath ? '' : screenPath}`;
}
export const contentStudioPath = '/content-studio';
export function postPath(slug: string, postId: string): string {
  return `${brandPath(slug, contentStudioPath)}/posts/${encodeURIComponent(postId)}`;
}
export function postDesignPath(slug: string, postId: string): string {
  return `${postPath(slug, postId)}/design`;
}
export function postCaptionPath(slug: string, postId: string): string {
  return `${postPath(slug, postId)}?stage=caption`;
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
export const approvedLibraryPath = '/approved-library';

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
  emptyTitle: string;
  description: string;
}

export const screens = [
  {
    group: 'Workspace',
    path: dashboardPath,
    title: 'Dashboard',
    icon: 'home',
    emptyTitle: 'No work to resume yet',
    description: 'In a later release, you’ll be able to resume work and see what to do next.',
  },
  {
    group: 'Workspace',
    path: strategyPath,
    title: 'Brand strategy',
    icon: 'strategy',
    emptyTitle: 'No strategy package yet',
    description:
      'In a later release, you’ll be able to build, review and publish your brand strategy here.',
  },
  {
    group: 'Workspace',
    path: assetLibraryPath,
    title: 'Asset library',
    icon: 'assets',
    emptyTitle: 'No files yet',
    description: 'Organize your brand’s files and notes, and keep track of earlier versions.',
  },
  {
    group: 'Workspace',
    path: intelligencePath,
    title: 'Intelligence',
    icon: 'spark',
    emptyTitle: 'No evidence to review yet',
    description:
      'In a later release, you’ll be able to review evidence, facts and file usage rights here.',
  },
  {
    group: 'Create',
    path: contentStudioPath,
    title: 'Content studio',
    icon: 'studio',
    emptyTitle: 'No posts yet',
    description: 'Brief a post from a published strategy version, then review its captions.',
  },
  {
    group: 'Create',
    path: '/canvas',
    title: 'Canvas',
    icon: 'canvas',
    emptyTitle: 'No design to edit yet',
    description:
      'In a later release, you’ll be able to edit layers, preview and save your design here.',
  },
  {
    group: 'Create',
    path: approvedLibraryPath,
    title: 'Approved library',
    icon: 'library',
    emptyTitle: 'No approved posts yet',
    description:
      'Finished posts, kept apart from source files. Search, preview, download the PNG or start a new draft.',
  },
  {
    group: 'Preferences',
    path: settingsPath,
    title: 'Settings',
    icon: 'settings',
    emptyTitle: 'Settings are coming later',
    description:
      'Workspace defaults for every brand: the time zone and the default customer action.',
  },
] as const satisfies readonly Screen[];
