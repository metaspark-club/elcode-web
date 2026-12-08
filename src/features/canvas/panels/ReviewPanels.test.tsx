import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { checkDesign } from '../checks/designChecks';
import type { MeasureText } from '../layout';
import { createShapeLayer, createTextLayer } from '../model';
import type { SceneImages } from '../render/sceneResources';
import type { SceneFonts } from '../layout';
import { createCanvasStore, useCanvasStore } from '../store';
import { testDocument } from '../testDocument';
import { posterTemplates } from '../variants/templates';
import { ChecksPanel } from './ChecksPanel';
import { LayoutsPanel } from './LayoutsPanel';

const measure: MeasureText = (text, props) => text.length * props.font_size * 0.5;
const images: SceneImages = new Map();
const fonts: SceneFonts = new Map();

function fixture() {
  const document = testDocument();
  const background = { ...createShapeLayer(document), role: 'background' as const, locked: true };
  const headline = {
    ...createTextLayer(document, 'Today only'),
    role: 'headline' as const,
    name: 'Headline',
    bbox: { x: 20, y: 100, w: 400, h: 100 },
  };
  document.layers = [background, headline];
  return { document, headline };
}

it('shows live template scenes, hides layouts with missing content and applies one undo step', async () => {
  const { document, headline } = fixture();
  const store = createCanvasStore(document);
  function Harness() {
    const snapshot = useCanvasStore(store);
    return (
      <LayoutsPanel
        scene={{ document: snapshot.document, measure, images, fonts }}
        colours={{ background: '#14102B', text: '#FFFFFF' }}
        store={store}
        editable
        pending={false}
      />
    );
  }
  render(<Harness />);
  const layouts = within(screen.getByRole('region', { name: 'Layouts' }));
  const statement = layouts.getByRole('button', { name: 'Statement' });
  const renderedLines = Array.from(statement.querySelectorAll('svg text tspan'), (line) =>
    line.textContent.toLowerCase(),
  );
  expect(renderedLines.join(' ')).toBe(headline.props.text.toLowerCase());
  for (const name of ['Photo hero', 'Split block', 'Cut-out hero', 'CTA forward'])
    expect(layouts.queryByRole('button', { name })).not.toBeInTheDocument();
  await userEvent.click(statement);
  expect(statement).toHaveAttribute('aria-pressed', 'true');
  const slot = posterTemplates
    .find(({ name }) => name === 'Statement')
    ?.text_slots.find(({ role }) => role === 'headline');
  expect(slot).toBeDefined();
  expect(store.getSnapshot().document.layers.find(({ id }) => id === headline.id)?.bbox).toEqual(
    slot?.bbox,
  );
  act(() => {
    store.undo();
  });
  expect(store.getSnapshot().document).toBe(document);
  expect(store.getSnapshot().canUndo).toBe(false);
});

it('selects a warning layer and fixes the safe margin in one undo step', async () => {
  const { document, headline } = fixture();
  const store = createCanvasStore(document);
  function Harness() {
    const snapshot = useCanvasStore(store);
    return (
      <ChecksPanel
        warnings={checkDesign(snapshot.document, measure, images)}
        store={store}
        editable
      />
    );
  }
  render(<Harness />);
  const checks = within(screen.getByRole('region', { name: 'Checks' }));
  await userEvent.click(checks.getByRole('button', { name: /outside the 64 px safe margin/ }));
  expect(store.getSnapshot().selection).toEqual([headline.id]);
  await userEvent.click(checks.getByRole('button', { name: 'Move inside margin' }));
  expect(checks.queryByRole('button', { name: 'Move inside margin' })).not.toBeInTheDocument();
  expect(store.getSnapshot().document.layers[1]?.bbox.x).toBe(64);
  act(() => {
    store.undo();
  });
  expect(store.getSnapshot().document).toBe(document);
  expect(store.getSnapshot().canUndo).toBe(false);
});
