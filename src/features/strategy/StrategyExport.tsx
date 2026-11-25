import { useEffect, useId, useRef, useState } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import { ApiRequestError } from '../../api/client';
import { getStrategyExport } from '../../api/strategy';
import { Button } from '../../components/Button/Button';
import styles from './StrategyExport.module.css';

const filename = 'brand-strategy.md';
type ExportPlacement = 'header' | 'card';
type ExportState =
  | { status: 'ready' | 'downloading' }
  | { status: 'error'; placement: ExportPlacement }
  | { status: 'empty'; latestVersion: number | undefined };

const ready: ExportState = { status: 'ready' };

function saveMarkdown(markdown: string) {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser time to start reading the Blob.
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

export function useStrategyExport(brandId: string, latestVersion: number | undefined) {
  const client = useApiClient();
  const [result, setResult] = useState<ExportState>(ready);
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );

  const state =
    result.status === 'empty' &&
    latestVersion !== undefined &&
    latestVersion !== result.latestVersion
      ? ready
      : result;

  async function download(placement: ExportPlacement) {
    if (request.current || state.status === 'empty') return;
    const controller = new AbortController();
    request.current = controller;
    setResult({ status: 'downloading' });
    try {
      const markdown = await getStrategyExport(client, brandId, controller.signal);
      if (controller.signal.aborted) return;
      saveMarkdown(markdown);
      setResult(ready);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (
        error instanceof ApiRequestError &&
        error.status === 409 &&
        error.code === 'NOTHING_TO_EXPORT'
      )
        setResult({ status: 'empty', latestVersion });
      else setResult({ status: 'error', placement });
    } finally {
      request.current = null;
    }
  }

  return { state, download };
}

export function StrategyExport({
  action: { state, download },
  href,
}: {
  action: ReturnType<typeof useStrategyExport>;
  href?: string;
}) {
  const descriptionId = useId();
  const placement = href === undefined ? 'header' : 'card';
  const busy = state.status === 'downloading';
  const empty = state.status === 'empty';
  const error = state.status === 'error' && state.placement === placement;
  const disabled = busy || empty;
  const label = busy ? 'Downloading…' : `Download ${filename}`;
  const description = empty
    ? 'Add a strategy answer before exporting.'
    : placement === 'header'
      ? 'A readable export of your brand strategy.'
      : null;
  const describedBy = description ? descriptionId : undefined;

  return (
    <div className={styles.action}>
      {href === undefined ? (
        <Button
          disabled={empty}
          className={busy ? styles.busy : undefined}
          aria-disabled={busy || undefined}
          aria-busy={busy}
          aria-describedby={describedBy}
          onClick={() => {
            void download('header');
          }}
        >
          {label}
        </Button>
      ) : (
        <a
          className={styles.link}
          href={disabled ? undefined : href}
          download={filename}
          role={disabled ? 'link' : undefined}
          tabIndex={busy ? 0 : undefined}
          aria-disabled={disabled || undefined}
          aria-busy={busy}
          aria-describedby={describedBy}
          onClick={(event) => {
            event.preventDefault();
            if (!disabled) void download('card');
          }}
        >
          {label}
        </a>
      )}
      {description ? (
        <p
          className={styles.description}
          id={descriptionId}
          aria-live={placement === 'header' ? 'polite' : undefined}
        >
          {description}
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          Couldn’t download the strategy. Try again.
        </p>
      ) : null}
    </div>
  );
}
