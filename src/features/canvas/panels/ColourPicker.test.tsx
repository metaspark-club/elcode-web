import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ColourPicker, type ColourSwatch } from './ColourPicker';

function setup() {
  const onChange = vi.fn();
  const onGestureEnd = vi.fn();

  function Picker() {
    const [colour, setColour] = useState('#ff0000');
    const [recent, setRecent] = useState<ColourSwatch[]>([]);
    return (
      <ColourPicker
        label="Paint"
        value={colour}
        palette={{
          brand: [{ label: 'Brand green', colour: '#00ff00' }],
          recent,
          group: 'tests',
          remember: (hex) => {
            setRecent([{ label: hex, colour: hex }]);
          },
        }}
        onChange={(hex, key) => {
          onChange(hex, key);
          setColour(hex);
        }}
        onGestureEnd={onGestureEnd}
      />
    );
  }

  render(<Picker />);
  return { onChange, onGestureEnd, user: userEvent.setup() };
}

it('applies swatches and valid hex, rejects invalid hex and recalls recent colours', async () => {
  const { onChange, user } = setup();
  await user.click(screen.getByText('Paint'));
  await user.click(screen.getByRole('button', { name: 'Brand green' }));
  const field = screen.getByRole('textbox', { name: 'Hex' });
  expect(field).toHaveValue('#00ff00');
  await user.clear(field);
  await user.type(field, 'wrong{Enter}');
  expect(field).toHaveValue('#00ff00');
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(onChange).toHaveBeenCalledTimes(1);
  await user.clear(field);
  await user.type(field, 'abc{Enter}');
  expect(field).toHaveValue('#aabbcc');
  expect(
    within(screen.getByRole('group', { name: 'Recently used' })).getByRole('button', {
      name: '#aabbcc',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
});

it('gives one gesture key to pointer changes and supports both keyboard controls', async () => {
  const { onChange, onGestureEnd, user } = setup();
  await user.click(screen.getByText('Paint'));
  const area = screen.getByRole('group', { name: 'Saturation and value' });
  Object.defineProperty(area, 'setPointerCapture', { value: vi.fn() });
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  fireEvent.pointerDown(area, { pointerId: 7, button: 0, clientX: 50, clientY: 0 });
  fireEvent.pointerMove(area, { pointerId: 7, clientX: 100, clientY: 50 });
  fireEvent.pointerUp(area, { pointerId: 7, clientX: 100, clientY: 50 });
  expect(onChange).toHaveBeenCalledWith('#ff8080', expect.any(String));
  const key = (onChange.mock.calls[0] as [string, string])[1];
  expect(onChange).toHaveBeenLastCalledWith('#800000', key);
  expect(onGestureEnd).toHaveBeenCalledTimes(1);
  await user.keyboard('{ArrowUp}');
  expect(onChange).toHaveBeenLastCalledWith('#820000', undefined);
  fireEvent.change(screen.getByRole('slider', { name: 'Hue' }), { target: { value: '120' } });
  expect(onChange).toHaveBeenLastCalledWith('#008200', undefined);

  const hue = screen.getByRole('slider', { name: 'Hue' });
  Object.defineProperty(hue, 'setPointerCapture', { value: vi.fn() });
  vi.spyOn(hue, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 120, 16));
  fireEvent.pointerDown(hue, { pointerId: 8, button: 0, clientX: 60, clientY: 8 });
  fireEvent.pointerMove(hue, { pointerId: 8, clientX: 80, clientY: 8 });
  fireEvent.pointerUp(hue, { pointerId: 8, clientX: 80, clientY: 8 });
  expect(onChange).toHaveBeenCalledWith('#008282', expect.any(String));
  expect(onChange).toHaveBeenLastCalledWith('#000082', expect.any(String));
  expect(onGestureEnd).toHaveBeenCalledTimes(2);
});
