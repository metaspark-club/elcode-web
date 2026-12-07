import type { DesignDocument } from '../model';

export type AutosaveSnapshot = Readonly<
  | { status: 'dirty' | 'saving' | 'saved'; revision: number }
  | { status: 'error' | 'conflict'; revision: number; error: unknown }
>;

export type SaveDocument = (
  document: DesignDocument,
  expectedRevision: number,
) => Promise<{ revision: number }>;

/** Schedule a callback and return a function that cancels it. */
export type AutosaveTimer = (callback: () => void, delayMs: number) => () => void;

export interface AutosaveOptions {
  initialRevision: number;
  save: SaveDocument;
  debounceMs?: number;
  schedule?: AutosaveTimer;
  isConflict?: (error: unknown) => boolean;
}

export interface AutosaveController {
  readonly getSnapshot: () => AutosaveSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  markDirty(document: DesignDocument): void;
  flush(): Promise<AutosaveSnapshot>;
  reset(revision: number, document?: DesignDocument): void;
}

const scheduleTimeout: AutosaveTimer = (callback, delayMs) => {
  const timer = setTimeout(callback, delayMs);
  return () => {
    clearTimeout(timer);
  };
};

function isRevisionConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('status' in error) || error.status !== 409) {
    return false;
  }
  return !('code' in error) || error.code == null || error.code === 'REVISION_CONFLICT';
}

export function createAutosaveController({
  initialRevision,
  save,
  debounceMs = 500,
  schedule = scheduleTimeout,
  isConflict = isRevisionConflict,
}: AutosaveOptions): AutosaveController {
  let snapshot: AutosaveSnapshot = { status: 'saved', revision: initialRevision };
  let pending: DesignDocument | undefined;
  let cancelTimer: (() => void) | undefined;
  let inFlight: Promise<boolean> | undefined;
  let flushing: Promise<AutosaveSnapshot> | undefined;
  let generation = 0;
  const listeners = new Set<() => void>();

  function publish(next: AutosaveSnapshot) {
    snapshot = next;
    listeners.forEach((listener) => {
      listener();
    });
  }

  function clearTimer() {
    cancelTimer?.();
    cancelTimer = undefined;
  }

  function scheduleSave() {
    clearTimer();
    if (inFlight || flushing || !pending || snapshot.status === 'conflict') return;
    cancelTimer = schedule(() => {
      cancelTimer = undefined;
      void startSave();
    }, debounceMs);
  }

  // Consume the queued document while the save runs. An edit can then queue a newer snapshot.
  function startSave(): Promise<boolean> | undefined {
    if (inFlight || !pending || snapshot.status === 'conflict') return inFlight;
    const document = pending;
    const { revision } = snapshot;
    const startedIn = generation;
    pending = undefined;
    let retryQueuedEdit = false;

    inFlight = Promise.resolve()
      .then(() => save(document, revision))
      .then(
        ({ revision: savedRevision }) => {
          if (generation === startedIn) {
            publish({ status: pending ? 'dirty' : 'saved', revision: savedRevision });
          }
          return true;
        },
        (error: unknown) => {
          if (generation !== startedIn) return true;
          const status = isConflict(error) ? 'conflict' : 'error';
          retryQueuedEdit = status === 'error' && pending !== undefined;
          pending ??= document;
          publish({ status, revision, error });
          return retryQueuedEdit;
        },
      )
      .finally(() => {
        inFlight = undefined;
        if (snapshot.status === 'dirty' || retryQueuedEdit) scheduleSave();
      });
    publish({ status: 'saving', revision });
    return inFlight;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    markDirty(document) {
      pending = document;
      if (snapshot.status === 'conflict' || snapshot.status === 'saving') return;
      if (snapshot.status !== 'dirty') publish({ status: 'dirty', revision: snapshot.revision });
      scheduleSave();
    },
    flush() {
      if (flushing) return flushing;
      clearTimer();
      flushing = Promise.resolve()
        .then(async () => {
          let more = inFlight ?? startSave();
          while (more) {
            const canContinue = await more;
            if (!canContinue && snapshot.status !== 'dirty') break;
            more = startSave();
          }
          return snapshot;
        })
        .finally(() => {
          flushing = undefined;
          if (snapshot.status === 'dirty') scheduleSave();
        });
      return flushing;
    },
    reset(revision, document) {
      generation += 1;
      clearTimer();
      pending = document;
      publish({ status: document ? 'dirty' : 'saved', revision });
      scheduleSave();
    },
  };
}
