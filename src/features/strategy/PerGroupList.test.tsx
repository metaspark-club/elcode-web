import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PerGroupList } from './PerGroupList';
import { initialValue } from './answerValue';
import { testQuestion } from '../../test/testCatalog';

const question = testQuestion('3.2');
const groups = [
  { id: 'a', label: 'Owners' },
  { id: 'b', label: 'Teams' },
];
it('shows groups in order and creates a keyed row on the first change', async () => {
  const changed = vi.fn();
  render(
    <PerGroupList
      question={question}
      value={{}}
      onChange={changed}
      idPrefix="test"
      context={{ questionId: question.id, referenceOptions: () => groups }}
    />,
  );
  expect(
    screen
      .getAllByRole('group')
      .filter((group) => group.getAttribute('aria-label')?.startsWith('For ')),
  ).toHaveLength(2);
  expect(
    screen
      .getAllByRole('group', { name: /^For / })
      .map((group) => group.getAttribute('aria-label')),
  ).toEqual(['For Owners', 'For Teams']);
  await userEvent.type(
    screen.getAllByLabelText(/Problem/)[0] ??
      (() => {
        throw new Error('Missing problem');
      })(),
    'A',
  );
  const result: unknown = changed.mock.lastCall?.[0];
  expect(result).toMatchObject({ 's3.segments': [{ segment: 'a', 'jobs.functional': 'A' }] });
  expect(JSON.stringify(result)).toMatch(/"id":"[0-9a-f-]{36}"/);
});
it('shows and removes an orphan row', async () => {
  const changed = vi.fn();
  render(
    <PerGroupList
      question={question}
      value={{ 's3.segments': [{ id: 'orphan', segment: 'gone', 'jobs.functional': 'Keep' }] }}
      onChange={changed}
      idPrefix="test"
      context={{ questionId: question.id, referenceOptions: () => groups }}
    />,
  );
  expect(screen.getByRole('group', { name: 'Removed group' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: "Remove this group's answer" }));
  expect(changed).toHaveBeenLastCalledWith({ 's3.segments': [] });
});
it('explains how to add groups first', () => {
  render(
    <PerGroupList
      question={question}
      value={{}}
      onChange={vi.fn()}
      idPrefix="test"
      context={{ questionId: question.id, referenceOptions: () => [] }}
    />,
  );
  expect(screen.getByText('Add your audience groups in question 3.1 first.')).toBeInTheDocument();
});

it('keeps the empty starter row out of removed-group answers', () => {
  render(
    <PerGroupList
      question={question}
      value={initialValue(question, {})}
      onChange={vi.fn()}
      idPrefix="test"
      context={{ questionId: question.id, referenceOptions: () => [] }}
    />,
  );
  expect(screen.getByText('Add your audience groups in question 3.1 first.')).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Removed group' })).not.toBeInTheDocument();
});
