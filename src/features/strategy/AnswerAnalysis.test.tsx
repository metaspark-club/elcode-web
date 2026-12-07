import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { StrategyAnswer } from '../../api/strategy';
import { AnswerAnalysis } from './AnswerAnalysis';

const brandId = '019a8f00-0000-7000-8000-000000000001';

afterEach(() => {
  vi.useRealTimers();
});

it('keeps checking a saved answer when refreshes fail, with a notice, until the analysis arrives', async () => {
  vi.useFakeTimers();
  const answer: StrategyAnswer = {
    question_id: 'p.name.display',
    state: 'answered',
    revision: 2,
    value: {},
    updated_at: new Date().toISOString(),
  };
  let reads = 0;
  const fetchImpl = vi.fn<typeof fetch>(() => {
    reads += 1;
    if (reads > 1 && reads <= 4) return Promise.resolve(Response.json({}, { status: 503 }));
    return Promise.resolve(
      Response.json({
        question_id: answer.question_id,
        answer_revision: 2,
        analysis:
          reads === 1
            ? null
            : {
                answer_id: '019a8f00-0000-7000-8000-0000000000b1',
                statements: [],
                claims: [],
                gaps: [],
                created_at: new Date().toISOString(),
              },
      }),
    );
  });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetchImpl)}
      queryClient={createQueryClient()}
    >
      <AnswerAnalysis brandId={brandId} answer={answer} />
    </ApiProvider>,
  );
  async function advance(ms: number) {
    await act(async () => vi.advanceTimersByTimeAsync(ms));
  }
  await advance(20);
  expect(screen.getByText('Checking your saved answer for claims and gaps…')).toBeInTheDocument();
  await advance(2000 + 4000 + 8000);
  expect(reads).toBe(4);
  expect(screen.getByText(/Couldn’t refresh the answer analysis/)).toBeInTheDocument();
  expect(screen.getByText('Checking your saved answer for claims and gaps…')).toBeInTheDocument();
  expect(screen.queryByText('Couldn’t load answer analysis.')).toBeNull();
  await advance(30_000);
  expect(screen.getByText('No claims or gaps were flagged for this answer.')).toBeInTheDocument();
  expect(screen.queryByText(/Couldn’t refresh/)).toBeNull();
});

it('stops checking at the end of the window even when the last refreshes failed', async () => {
  vi.useFakeTimers();
  const answer: StrategyAnswer = {
    question_id: 'p.name.display',
    state: 'answered',
    revision: 2,
    value: {},
    updated_at: new Date().toISOString(),
  };
  let reads = 0;
  const fetchImpl = vi.fn<typeof fetch>(() => {
    reads += 1;
    return Promise.resolve(
      reads === 1
        ? Response.json({ question_id: answer.question_id, answer_revision: 2, analysis: null })
        : Response.json({}, { status: 503 }),
    );
  });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetchImpl)}
      queryClient={createQueryClient()}
    >
      <AnswerAnalysis brandId={brandId} answer={answer} />
    </ApiProvider>,
  );
  await act(async () => vi.advanceTimersByTimeAsync(20));
  await act(async () => vi.advanceTimersByTimeAsync(90_000));
  expect(screen.queryByText('Checking your saved answer for claims and gaps…')).toBeNull();
  expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
});
