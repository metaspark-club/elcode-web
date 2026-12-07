import { render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DisplayTimeZoneProvider, useDisplayTimeZone } from './DisplayTimeZone';

function Zone() {
  return <p>{useDisplayTimeZone()}</p>;
}

it('gives the workspace timezone it was given', () => {
  render(
    <DisplayTimeZoneProvider timeZone="Asia/Riyadh">
      <Zone />
    </DisplayTimeZoneProvider>,
  );
  expect(screen.getByText('Asia/Riyadh')).toBeInTheDocument();
});

it('has no default timezone outside a brand scope', () => {
  // React logs the thrown error; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(() => renderHook(() => useDisplayTimeZone())).toThrow(/workspace timezone/);
});

afterEach(() => {
  vi.restoreAllMocks();
});
