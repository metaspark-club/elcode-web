import { useLayoutEffect, useRef, type ReactNode } from 'react';

function buttons(toolbar: HTMLDivElement) {
  return Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
}

export function Toolbar({
  label,
  className,
  children,
}: {
  label: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLButtonElement>(null);

  // Preserve the tab stop when possible and pick a new one if a control disappears.
  useLayoutEffect(() => {
    if (!ref.current) return;
    const available = buttons(ref.current);
    const entry = available.find((button) => button === lastFocused.current) ?? available[0];
    ref.current.querySelectorAll('button').forEach((button) => {
      button.tabIndex = button === entry ? 0 : -1;
    });
  });

  return (
    <div
      ref={ref}
      className={className}
      role="toolbar"
      aria-label={label}
      onFocus={(event) => {
        if (!(event.target instanceof HTMLButtonElement)) return;
        lastFocused.current = event.target;
        for (const button of buttons(event.currentTarget)) {
          button.tabIndex = button === event.target ? 0 : -1;
        }
      }}
      onKeyDown={(event) => {
        const { key } = event;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
        const available = buttons(event.currentTarget);
        const index = available.findIndex((button) => button === event.target);
        if (index < 0) return;
        event.preventDefault();
        const next =
          key === 'Home'
            ? 0
            : key === 'End'
              ? available.length - 1
              : (index + (key === 'ArrowRight' ? 1 : -1) + available.length) % available.length;
        available[next]?.focus();
      }}
    >
      {children}
    </div>
  );
}
