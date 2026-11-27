import type { SourceFile } from '../../api/assets';
import type { AnswerValue, StrategyField, StrategyQuestion } from '../../api/strategy';
import { isRecord } from './answerValue';

export type AssetAccepts = Extract<StrategyField, { kind: 'asset' }>['accepts'];
export const acceptedKind = { image: 'photo', font: 'font' } as const satisfies Record<
  AssetAccepts,
  'photo' | 'font'
>;
export interface AssetChoice {
  id: string;
  label: string;
}

/** Current stored files of the accepted kind; a linked id that isn't one stays first. */
export function assetChoices(
  current: readonly SourceFile[],
  archived: readonly SourceFile[],
  accepts: AssetAccepts,
  selectedId: string,
): AssetChoice[] {
  const choices = current
    .filter(
      (file) =>
        !file.archived && file.current_revision !== null && file.kind === acceptedKind[accepts],
    )
    .map((file) => ({ id: file.id, label: file.name }));
  if (!selectedId || choices.some(({ id }) => id === selectedId)) return choices;
  const linked = archived.find((file) => file.id === selectedId);
  return [
    { id: selectedId, label: linked ? `${linked.name} · Archived` : 'File not in the library' },
    ...choices,
  ];
}

/** The linked file and whether it is archived, or undefined when it's in neither list. */
export function linkedAsset(
  current: readonly SourceFile[],
  archived: readonly SourceFile[],
  id: string,
): { file: SourceFile; archived: boolean } | undefined {
  const file = current.find((file) => file.id === id) ?? archived.find((file) => file.id === id);
  return file ? { file, archived: file.archived } : undefined;
}

/** Warning for a linked id, or null when it can be saved. */
export function assetNote(linked: ReturnType<typeof linkedAsset>): string | null {
  if (!linked) return 'This file is no longer in the library. Pick another file.';
  if (linked.archived)
    return 'This file is archived, so this answer can’t be saved or published. Restore it in the Asset library, or pick another file.';
  return null;
}

/** Archived files linked anywhere in the value (lists and groups too), each once, in field order. */
export function archivedLinks(
  question: StrategyQuestion,
  value: AnswerValue,
  archived: readonly SourceFile[],
): SourceFile[] {
  const found = new Map<string, SourceFile>();
  function visit(fields: StrategyField[], object: AnswerValue) {
    for (const field of fields) {
      const current = object[field.key];
      if (field.kind === 'asset' && typeof current === 'string') {
        const file = archived.find((file) => file.id === current);
        if (file) found.set(file.id, file);
      } else if (field.kind === 'group' && isRecord(current)) visit(field.fields, current);
      else if (field.kind === 'list' && Array.isArray(current)) {
        for (const row of current) if (isRecord(row)) visit(field.fields, row);
      }
    }
  }
  visit(question.fields, value);
  return [...found.values()];
}

/** The message that stops a save, or null. */
export function assetSaveError(
  question: StrategyQuestion,
  value: AnswerValue,
  archived: readonly SourceFile[],
): string | null {
  const files = archivedLinks(question, value, archived);
  const first = files[0];
  if (!first) return null;
  if (files.length === 1)
    return `“${first.name}” is archived. Restore it in the Asset library, or pick another file, then save.`;
  return `These files are archived: ${files.map((file) => `“${file.name}”`).join(', ')}. Restore them in the Asset library, or pick other files, then save.`;
}
