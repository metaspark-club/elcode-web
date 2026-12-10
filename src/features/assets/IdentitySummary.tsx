import { useId, type JSX } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useAssets } from '../../api/assets';
import { useStrategyAnswers, useStrategyQuestions } from '../../api/strategy';
import { ButtonLink } from '../../components/Button/ButtonLink';
import { strategySectionPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { AnswerView, type ResolveAsset } from '../strategy/AnswerView';
import { linkedAsset } from '../strategy/assetChoices';
import { hasContent } from '../strategy/answerValue';
import { displayState, displayStateLabels } from '../strategy/progress';
import { StateBadge } from '../strategy/StateBadge';
import styles from './Assets.module.css';

export function IdentitySummary({
  brandId,
  brandSlug,
}: {
  brandId: string;
  brandSlug: string;
}): JSX.Element {
  const client = useApiClient();
  const id = useId();
  const catalog = useStrategyQuestions(client);
  const answers = useStrategyAnswers(client, brandId);
  const current = useAssets(client, brandId, false, true);
  const archived = useAssets(client, brandId, true, true);
  const error = catalog.error ?? answers.error ?? current.error ?? archived.error;
  if (error)
    return (
      <div className={styles.error}>
        <p role="alert">Couldn’t load the visual identity. {error.message}</p>
        <Button
          onClick={() => {
            void catalog.refetch();
            void answers.refetch();
            void current.refetch();
            void archived.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  if (!catalog.data || !answers.data || !current.data || !archived.data)
    return <p role="status">Loading visual identity…</p>;
  const sectionPath = strategySectionPath(brandSlug, 's6');
  const questions = catalog.data.sections.flatMap((section) => section.questions);
  const resolveAsset: ResolveAsset = (fileId) => {
    const linked = linkedAsset(current.data, archived.data, fileId);
    if (!linked) return { name: 'File not in the library' };
    const { file } = linked;
    return {
      name: file.name,
      ...(file.kind === 'photo' || file.kind === 'font' ? { kind: file.kind } : {}),
      ...(file.current_revision !== null
        ? { preview: { brandId, fileId: file.id, revision: file.current_revision } }
        : {}),
      ...(linked.archived ? { note: 'Archived' } : {}),
    };
  };
  return (
    <div className={styles.identity}>
      <header className={styles.resultBar}>
        <h2>Logos, colours &amp; fonts</h2>
        <ButtonLink to={sectionPath} variant="outline">
          Edit visual identity
        </ButtonLink>
      </header>
      <p className={styles.help}>
        These are the same records as Visual identity in Brand strategy. Edit them there; this view
        only shows them.
      </p>
      <div className={styles.identityBlocks}>
        {[
          { questionId: '6.2', label: 'Logos' },
          { questionId: '6.3', label: 'Brand colours' },
          { questionId: '6.4', label: 'Brand fonts' },
        ].map(({ questionId, label }) => {
          const question = questions.find((question) => question.id === questionId);
          if (!question) return null;
          const answer = answers.data.find((answer) => answer.question_id === questionId) ?? {
            question_id: questionId,
            state: 'empty',
            revision: 0,
            value: {},
            updated_at: null,
          };
          const state = displayState(question, answer);
          return (
            <section
              key={questionId}
              aria-labelledby={`${id}-${questionId}`}
              className={styles.identityBlock}
            >
              <div className={styles.resultBar}>
                <h3 id={`${id}-${questionId}`}>{label}</h3>
                <StateBadge state={state} label={displayStateLabels[state]} />
              </div>
              {hasContent(question, answer.value) ? (
                <AnswerView
                  question={question}
                  value={answer.value}
                  resolveAsset={resolveAsset}
                  resolveReference={() => 'Removed entry'}
                  resolveFact={() => ''}
                />
              ) : (
                <p className={styles.help}>Not added yet.</p>
              )}
              <Link to={`${sectionPath}#question-${questionId}`}>Edit {label.toLowerCase()}</Link>
            </section>
          );
        })}
      </div>
      <p className={styles.help}>
        Linking a file here doesn’t confirm its rights. Usage decisions are made in the review
        queue.
      </p>
    </div>
  );
}
