import { validate } from '@elcode-org/contracts';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { addLayer, createShapeLayer, createTextLayer, type DesignLayer } from '../model';
import { createCanvasStore, useCanvasStore } from '../store';
import { testDocument } from '../testDocument';
import { fontChoiceKey } from './brandStyle';
import { Inspector } from './Inspector';

function setup(type: 'text' | 'shape' | 'both') {
  const document = testDocument();
  const text = createTextLayer(document, 'One two three');
  const shape = createShapeLayer(document, 'rect');
  const store = createCanvasStore(addLayer(addLayer(document, text), shape));
  const ids = type === 'both' ? [text.id, shape.id] : [type === 'text' ? text.id : shape.id];
  const font = { font_family: 'Studio Serif', font_asset_id: 'asset_brand' };
  const prepareFont = vi.fn(() => Promise.resolve());
  function TestInspector() {
    const snapshot = useCanvasStore(store);
    return (
      <Inspector
        layers={snapshot.document.layers.filter(({ id }) => ids.includes(id))}
        store={store}
        measure={(text, props) => text.length * props.font_size}
        palette={{
          brand: [{ colour: '#123456', label: 'Brand navy' }],
          recent: [],
          remember: vi.fn(),
          group: 'test',
        }}
        textReady
        brandFonts={[font]}
        prepareFont={prepareFont}
      />
    );
  }
  const layer = (id: string) =>
    store.getSnapshot().document.layers.find((layer) => layer.id === id) as DesignLayer;
  render(<TestInspector />);
  return { store, layer, text, shape, font, prepareFont, user: userEvent.setup() };
}

it('validates numeric commits and recomputes text lines after box, font and autofit changes', async () => {
  const { store, layer, text, user, font, prepareFont } = setup('text');
  const width = screen.getByRole('spinbutton', { name: 'Width' });
  fireEvent.change(width, { target: { value: '-2' } });
  await user.type(width, '{Enter}');
  expect(width).toHaveValue(text.bbox.w);
  expect(width).toHaveAttribute('aria-invalid', 'true');
  expect(store.getSnapshot().canUndo).toBe(false);
  fireEvent.change(width, { target: { value: '240' } });
  fireEvent.blur(width);
  expect(layer(text.id)).toMatchObject({
    bbox: { w: 240 },
    props: { lines: ['One', 'two', 'three'] },
  });
  const select = screen.getByRole('combobox', { name: 'Font family' });
  expect(select.querySelector('optgroup')).toHaveAttribute('label', 'Brand fonts');
  await user.selectOptions(select, fontChoiceKey(font));
  expect(prepareFont).toHaveBeenCalledWith({
    family: 'Studio Serif',
    assetId: 'asset_brand',
    weight: 400,
    italic: false,
  });
  expect(layer(text.id).props).toMatchObject(font);
  await user.click(screen.getByRole('checkbox', { name: 'Auto-fit' }));
  expect(layer(text.id).props).toHaveProperty('autofit', true);
  expect(layer(text.id).props).toHaveProperty('lines');
  expect(validate('design-document', store.getSnapshot().document).valid).toBe(true);
});

it('creates a two-stop gradient and caps additions at five', async () => {
  const { layer, shape, store, user } = setup('shape');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Fill type' }), 'gradient');
  expect(layer(shape.id).props).toMatchObject({
    gradient: { angle: 0, stops: [expect.any(Object), expect.any(Object)] },
  });
  const toggle = screen.getByText('Stop 1 colour');
  await user.click(toggle);
  const picker = toggle.closest('details');
  if (!picker) throw new Error('Missing gradient stop picker');
  await user.click(within(picker).getByRole('button', { name: 'Brand navy' }));
  const addStop = screen.getByRole('button', { name: 'Add gradient stop' });
  for (let index = 0; index < 3; index++) await user.click(addStop);
  expect(addStop).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Remove stop 2' }));
  expect(addStop).toBeEnabled();
  expect(layer(shape.id).props).toMatchObject({
    gradient: {
      stops: [
        expect.objectContaining({ colour: '#123456' }),
        expect.any(Object),
        expect.any(Object),
        expect.any(Object),
      ],
    },
  });
  expect(validate('design-document', store.getSnapshot().document).valid).toBe(true);
});

it('applies one multi-layer colour edit and one opacity edit', async () => {
  const { layer, shape, text, store, user } = setup('both');
  const before = store.getSnapshot().document;
  await user.click(screen.getByText('Colour', { exact: true }));
  await user.click(screen.getByRole('button', { name: 'Brand navy' }));
  expect(layer(shape.id).props).toMatchObject({ fill: '#123456' });
  expect(layer(text.id).props).toMatchObject({ colour: '#123456' });
  const opacity = screen.getByRole('spinbutton', { name: 'Opacity' });
  fireEvent.change(opacity, { target: { value: '0.25' } });
  fireEvent.blur(opacity);
  expect([layer(shape.id).props.opacity, layer(text.id).props.opacity]).toEqual([0.25, 0.25]);
  const after = store.getSnapshot().document;
  expect(validate('design-document', after).valid).toBe(true);
  act(() => {
    store.undo();
  });
  expect([layer(shape.id).props.opacity, layer(text.id).props.opacity]).toEqual([1, 1]);
  act(() => {
    store.undo();
  });
  expect(store.getSnapshot().document).toEqual(before);
});
