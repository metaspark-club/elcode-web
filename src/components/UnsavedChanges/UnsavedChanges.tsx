import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useBlocker, type Blocker } from 'react-router';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './UnsavedChanges.module.css';

/**
 * Whether navigation that keeps the pathname (only the query or hash changes) is guarded (D-42).
 * `allow` suits a page, whose editor stays mounted; `block` suits a dialog, which any navigation
 * closes.
 */
export type SameRoute = 'allow' | 'block';

/**
 * Guards unsaved changes: in-app navigation is blocked (the caller shows the returned blocker,
 * usually with `LeaveWithoutSavingDialog`), and closing or reloading the tab asks the browser to
 * warn.
 */
export function useUnsavedChangesGuard(dirty: boolean, sameRoute: SameRoute = 'allow'): Blocker {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && (sameRoute === 'block' || currentLocation.pathname !== nextLocation.pathname),
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
  return blocker;
}

/** The page-level "Leave without saving?" dialog for a blocked navigation. */
export function LeaveWithoutSavingDialog({
  blocker,
  children,
  onStay,
}: {
  blocker: Blocker;
  /** What would be lost, in a sentence or two. */
  children: ReactNode;
  onStay?: () => void;
}) {
  if (blocker.state !== 'blocked') return null;
  function stay() {
    onStay?.();
    if (blocker.state === 'blocked') blocker.reset();
  }
  return (
    <Dialog open title="Leave without saving?" onClose={stay}>
      <div className={styles.body}>{children}</div>
      <div className={styles.actions}>
        <Button onClick={stay}>Stay</Button>
        <Button variant="primary" onClick={blocker.proceed}>
          Leave without saving
        </Button>
      </div>
    </Dialog>
  );
}

type Register = (id: string, warning: string | null) => void;
const ScopeContext = createContext<Register | null>(null);

/**
 * Guards a page made of several editors. Each one registers what it would lose with
 * `useUnsavedWarning`; the scope blocks leaving while any warning is set and lists them all.
 */
export function UnsavedChangesScope({ children }: { children: ReactNode }) {
  const [warnings, setWarnings] = useState<ReadonlyMap<string, string>>(() => new Map());
  const register = useCallback<Register>((id, warning) => {
    setWarnings((previous) => {
      if ((previous.get(id) ?? null) === warning) return previous;
      const next = new Map(previous);
      if (warning === null) next.delete(id);
      else next.set(id, warning);
      return next;
    });
  }, []);
  const blocker = useUnsavedChangesGuard(warnings.size > 0);
  const listed = useMemo(() => [...warnings.entries()], [warnings]);
  return (
    <ScopeContext.Provider value={register}>
      {children}
      <LeaveWithoutSavingDialog blocker={blocker}>
        {listed.map(([id, warning]) => (
          <p key={id}>{warning}</p>
        ))}
      </LeaveWithoutSavingDialog>
    </ScopeContext.Provider>
  );
}

/** Registers what this part of the page would lose on leaving, or `null` when nothing. */
export function useUnsavedWarning(warning: string | null): void {
  const register = useContext(ScopeContext);
  if (!register) throw new Error('useUnsavedWarning requires an UnsavedChangesScope');
  const id = useId();
  useEffect(() => {
    register(id, warning);
    return () => {
      register(id, null);
    };
  }, [id, register, warning]);
}
