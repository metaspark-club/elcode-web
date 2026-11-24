import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { operations } from './schema.gen';

export type StrategyCatalog =
  operations['getStrategyQuestions']['responses'][200]['content']['application/json'];
export type StrategySection = StrategyCatalog['sections'][number];
export type StrategyQuestion = StrategySection['questions'][number];
export type StrategyField = StrategyQuestion['fields'][number];
export type StrategyAnswer =
  operations['saveStrategyAnswer']['responses'][200]['content']['application/json'];
export type AnswerValue = StrategyAnswer['value'];
export interface SaveAnswerInput {
  questionId: string;
  expected_revision: number;
  decide_later: boolean;
  value: AnswerValue;
}
export const strategyQuestionsQueryKey = ['strategy', 'questions'] as const;
export function strategyAnswersQueryKey(
  brandId: string,
): readonly ['brands', string, 'strategy', 'answers'] {
  return ['brands', brandId, 'strategy', 'answers'];
}
export function getStrategyQuestions(client: ApiClient): Promise<StrategyCatalog> {
  return unwrap(client.GET('/strategy/questions'));
}
export async function listStrategyAnswers(
  client: ApiClient,
  brandId: string,
): Promise<StrategyAnswer[]> {
  return (
    await unwrap(
      client.GET('/brands/{brandId}/strategy/answers', { params: { path: { brandId } } }),
    )
  ).answers;
}
export function saveStrategyAnswer(
  client: ApiClient,
  brandId: string,
  { questionId, ...body }: SaveAnswerInput,
): Promise<StrategyAnswer> {
  return unwrap(
    client.PUT('/brands/{brandId}/strategy/answers/{questionId}', {
      params: { path: { brandId, questionId } },
      body,
    }),
  );
}
export function useStrategyQuestions(
  client: ApiClient,
  enabled = true,
): UseQueryResult<StrategyCatalog, ApiRequestError> {
  return useQuery({
    queryKey: strategyQuestionsQueryKey,
    queryFn: () => getStrategyQuestions(client),
    staleTime: Infinity,
    enabled,
  });
}
export function useStrategyAnswers(
  client: ApiClient,
  brandId: string,
): UseQueryResult<StrategyAnswer[], ApiRequestError> {
  return useQuery({
    queryKey: strategyAnswersQueryKey(brandId),
    queryFn: () => listStrategyAnswers(client, brandId),
  });
}
export function useSaveStrategyAnswer(
  client: ApiClient,
  brandId: string,
): UseMutationResult<StrategyAnswer, ApiRequestError, SaveAnswerInput> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input) => saveStrategyAnswer(client, brandId, input),
    onSuccess: (answer) => {
      cache.setQueryData<StrategyAnswer[]>(strategyAnswersQueryKey(brandId), (previous) =>
        previous?.map((current) => (current.question_id === answer.question_id ? answer : current)),
      );
    },
  });
}
