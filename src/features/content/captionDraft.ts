import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { PostCaptions } from '../../api/captions';
import { captionsQueryKey } from '../../api/posts';

/** The caption text being edited, and the saved revision the edits are based on. */
export interface CaptionDraft {
  text: string;
  /** The text differs from the saved caption. */
  changed: boolean;
  /** The revision a save of this text expects. */
  base: number;
  edit: (text: string) => void;
  /** Opens `text` for editing on top of the saved caption, as when a candidate is too long. */
  open: (text: string) => void;
  discard: () => void;
  /**
   * After a save was refused for a revision conflict: keeps the user's text and bases it on the
   * refreshed caption, or on the sent revision if the refresh hasn't loaded.
   */
  keepAfterConflict: (sentText: string, sentRevision: number) => void;
}

export function useCaptionDraft(
  brandId: string,
  postId: string,
  saved: PostCaptions['caption'],
): CaptionDraft {
  const cache = useQueryClient();
  const [edits, setEdits] = useState<{ text: string; base: number } | null>(null);
  const savedText = saved?.text ?? '';
  const revision = saved?.revision ?? 0;
  const text = edits?.text ?? savedText;
  return {
    text,
    changed: text !== savedText,
    base: edits?.base ?? revision,
    edit: (next) => {
      setEdits((previous) => ({ text: next, base: previous?.base ?? revision }));
    },
    open: (next) => {
      setEdits({ text: next, base: revision });
    },
    discard: () => {
      setEdits(null);
    },
    keepAfterConflict: (sentText, sentRevision) => {
      const key = captionsQueryKey(brandId, postId);
      const current = cache.getQueryData<PostCaptions>(key);
      const refreshed = current && cache.getQueryState(key)?.status === 'success';
      setEdits((previous) => ({
        text: previous?.text ?? sentText,
        base: refreshed ? (current.caption?.revision ?? 0) : sentRevision,
      }));
    },
  };
}
