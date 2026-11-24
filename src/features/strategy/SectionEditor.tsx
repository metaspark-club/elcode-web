import { useCallback, useEffect, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useStrategyAnswers, useStrategyQuestions } from '../../api/strategy';
import { ButtonLink } from '../../app/ButtonLink';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { NotFound } from '../../app/ScreenPlaceholder';
import { brandPath, strategyPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import { Icon } from '../../components/Icon/Icon';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { isRow, rowLabel } from './answerValue';
import { QuestionBlock } from './QuestionBlock';
import { ReviewAction } from './ReviewAction';
import { sectionProgress } from './progress';
import { copyFor } from './sectionCopy';
import styles from './SectionEditor.module.css';

export function SectionEditor() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const { sectionId } = useParams();
  const catalog = useStrategyQuestions(client);
  const answers = useStrategyAnswers(client, brand.id);
  const [dirtyQuestions, setDirtyQuestions] = useState(() => new Set<string>());
  const onDirtyChange = useCallback((questionId: string, dirty: boolean) => {
    setDirtyQuestions((previous) => {
      if (previous.has(questionId) === dirty) return previous;
      const next = new Set(previous);
      if (dirty) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
  }, []);
  const dirty = dirtyQuestions.size > 0;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const leaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', leaving);
    return () => {
      window.removeEventListener('beforeunload', leaving);
    };
  }, [dirty]);
  const error = catalog.error ?? answers.error;
  if (error)
    return (
      <PageHeader
        title="Couldn’t load the strategy"
        description={error.message}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              void catalog.refetch();
              void answers.refetch();
            }}
          >
            Try again
          </Button>
        }
      />
    );
  if (!catalog.data || !answers.data)
    return (
      <>
        <PageHeader title="Brand strategy" />
        <p role="status">Loading strategy…</p>
      </>
    );
  const section = catalog.data.sections.find((section) => section.id === sectionId);
  if (!section) return <NotFound />;
  const saved = new Map(answers.data.map((answer) => [answer.question_id, answer]));
  const progress = sectionProgress(section, saved);
  const copy = copyFor(section.id);
  const home = brandPath(brand.slug, strategyPath);
  return (
    <div className={styles.editor}>
      <Link to={home} className={styles.back}>
        <Icon name="chevron" />
        Back to Brand strategy
      </Link>
      <PageHeader title={section.title} description={copy.description} />
      <div className={styles.layout}>
        <div className={styles.card}>
          <header className={styles.cardHeader}>
            <h2>{section.id === 'basics' ? 'Shared brand information' : 'Your section'}</h2>
            <span>
              {progress.answered} of {progress.total} answered
            </span>
          </header>
          {section.questions.map((question) => (
            <QuestionBlock
              key={`${brand.id}:${question.id}`}
              brandId={brand.id}
              question={question}
              answer={
                saved.get(question.id) ?? {
                  question_id: question.id,
                  state: 'empty',
                  revision: 0,
                  value: {},
                  updated_at: null,
                }
              }
              onDirtyChange={onDirtyChange}
              reloadAnswer={async () =>
                (await answers.refetch({ throwOnError: true })).data?.find(
                  (answer) => answer.question_id === question.id,
                )
              }
              context={{
                questionId: question.id,
                referenceOptions: (target) => {
                  const targetQuestion = catalog.data.sections
                    .flatMap((section) => section.questions)
                    .find((question) => question.id === target.question_id);
                  const field = targetQuestion?.fields.find(
                    (field) => field.key === target.field_key,
                  );
                  const value = saved.get(target.question_id)?.value[target.field_key];
                  return field?.kind === 'list' && Array.isArray(value)
                    ? value
                        .filter(isRow)
                        .map((row, index) => ({ id: row.id, label: rowLabel(field, row, index) }))
                    : [];
                },
              }}
            />
          ))}
          <footer className={styles.footer}>
            <p>Press Save on each question to keep your changes.</p>
            <div className={styles.footerActions}>
              {section.id !== 'basics' ? (
                <ReviewAction
                  brandId={brand.id}
                  section={section}
                  saved={saved}
                  dirty={dirtyQuestions.size > 0}
                />
              ) : null}
              <ButtonLink to={home} variant={section.id === 'basics' ? 'primary' : 'outline'}>
                Done editing
              </ButtonLink>
            </div>
          </footer>
        </div>
        <aside className={styles.aside}>
          <h2>Keep it useful</h2>
          <p>{copy.guidance}</p>
        </aside>
      </div>
      <Dialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        onClose={() => {
          if (blocker.state === 'blocked') blocker.reset();
        }}
      >
        <p>
          You have unsaved changes in {dirtyQuestions.size} question
          {dirtyQuestions.size === 1 ? '' : 's'}. They’ll be lost if you leave.
        </p>
        <div className={styles.dialogActions}>
          <Button
            variant="secondary"
            onClick={() => {
              if (blocker.state === 'blocked') blocker.reset();
            }}
          >
            Stay
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (blocker.state === 'blocked') blocker.proceed();
            }}
          >
            Leave
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
