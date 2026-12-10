import { useId, useLayoutEffect, useRef, type JSX, type ReactNode } from 'react';
import { IconButton } from '../Button/Button';
import { Icon } from '../Icon/Icon';
import styles from './Dialog.module.css';

interface DialogProps {
  title: string;
  onClose: () => void;
  onDismissRequest?: () => void;
  dismissDisabled?: boolean;
  children: ReactNode;
}

/** A modal dialog, open while mounted: render it conditionally to open and close it. */
export function Dialog({
  title,
  onClose,
  onDismissRequest,
  dismissDisabled = false,
  children,
}: DialogProps): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (dismissDisabled || onDismissRequest) {
          event.preventDefault();
          if (!dismissDisabled) onDismissRequest?.();
        }
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
      }}
    >
      <header className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        <IconButton
          label="Close"
          icon={<Icon name="close" />}
          disabled={dismissDisabled}
          onClick={() => {
            if (onDismissRequest) onDismissRequest();
            else dialog.current?.close();
          }}
        />
      </header>
      <div className={styles.content} role="region" aria-label={title} tabIndex={0}>
        {children}
      </div>
    </dialog>
  );
}
