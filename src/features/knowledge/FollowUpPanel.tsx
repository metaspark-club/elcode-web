import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useDecideFollowUp, useFollowUps, type FollowUpQuestion } from '../../api/knowledge';
import {
  useStrategyAnswers,
  useStrategyQuestions,
  type AnswerValue,
  type StrategyCatalog,
  type StrategyQuestion,
} from '../../api/strategy';
import { brandPath, strategyPath, strategySectionPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { cleanValue, hasValue, hexError } from '../strategy/answerValue';
import { FieldControl } from '../strategy/FieldControl';
import { referenceOptions } from '../strategy/referenceOptions';
import { KnowledgeCheck } from './KnowledgeCheck';
import styles from './Knowledge.module.css';

function findTarget(catalog: StrategyCatalog | undefined, item: FollowUpQuestion) {
  for (const section of catalog?.sections ?? []) {
    const question = section.questions.find(({ id }) => id === item.question_id);
    if (question) return { section, question };
  }
}

function FollowUpCard({
  item,
  brandId,
  slug,
  catalog,
  refresh,
  onDone,
}: {
  item: FollowUpQuestion;
  brandId: string;
  slug: string;
  catalog: ReturnType<typeof useStrategyQuestions>;
  refresh: () => Promise<void>;
  onDone: (message: string) => void;
}) {
  const client = useApiClient();
  const mutation = useDecideFollowUp(client, brandId);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<AnswerValue>({});
  const [validation, setValidation] = useState('');
  const [reloadError, setReloadError] = useState('');
  const [reloading, setReloading] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const editorLink = useRef<HTMLAnchorElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const target = findTarget(catalog.data, item);
  const fields = target?.question.fields.filter(({ key }) => item.field_keys.includes(key)) ?? [];
  const supported = Boolean(target && fields.length === item.field_keys.length);
  const editor = target
    ? `${strategySectionPath(slug, target.section.id)}#question-${encodeURIComponent(item.question_id)}`
    : brandPath(slug, strategyPath);
  const answers = useStrategyAnswers(client, brandId, editing && fields.some(usesReference));
  const alreadyAnswered = mutation.error?.status === 409 && mutation.error.code === 'ANSWER_EXISTS';
  const stale = mutation.error?.status === 409 && !alreadyAnswered;
  const busy = mutation.isPending || reloading;
  const loadingChoices = answers.isLoading;

  useEffect(() => {
    if (alreadyAnswered) editorLink.current?.focus();
    else if (stale) reloadButton.current?.focus();
    else if (editing && supported && !loadingChoices) {
      form.current?.querySelector<HTMLElement>('input, textarea, select, fieldset button')?.focus();
    }
  }, [alreadyAnswered, editing, loadingChoices, stale, supported]);

  function save(answer?: AnswerValue) {
    mutation.mutate(
      { question: item, value: answer },
      {
        onSuccess: () => {
          onDone(answer ? 'Answer saved to Brand strategy.' : 'Question dismissed.');
        },
      },
    );
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || !supported || busy || stale || alreadyAnswered) return;
    const question: StrategyQuestion = { ...target.question, fields };
    const clean = cleanValue(question, value);
    const missing = fields.find((field) => !hasValue(field, clean[field.key]));
    const message = missing ? `Enter an answer for ${missing.label}.` : hexError(question, clean);
    setValidation(message ?? '');
    if (message) {
      const fieldGroup = Array.from(
        form.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [],
      ).find((group) => group.dataset.field === missing?.key);
      const control = missing
        ? fieldGroup?.querySelector<HTMLElement>('input, textarea, select, button')
        : form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      control?.focus();
      return;
    }
    save(clean);
  }

  async function reload() {
    setReloading(true);
    setReloadError('');
    try {
      await refresh();
      setEditing(false);
      setValue({});
      mutation.reset();
      onDone('Questions refreshed. Review the latest version.');
    } catch (error) {
      setReloadError(error instanceof Error ? error.message : 'Try again.');
    } finally {
      setReloading(false);
    }
  }

  return (
    <li id={`follow-up-${item.id}`} className={styles.row} tabIndex={-1} aria-labelledby={id}>
      <h3 id={id}>{item.text}</h3>
      <p className={styles.meta}>
        Strategy {item.field_keys.length === 1 ? 'field' : 'fields'} ·{' '}
        {target ? `${target.section.title} / ` : ''}
        {(fields.length === item.field_keys.length
          ? fields.map(({ label }) => label)
          : item.field_keys
        ).join(', ')}
      </p>
      {catalog.isPending && editing ? <p role="status">Loading strategy fields…</p> : null}
      {catalog.isError && editing ? (
        <div className={styles.error}>
          <p role="alert">Couldn’t load strategy fields. {catalog.error.message}</p>
          <Button disabled={catalog.isFetching} onClick={() => void catalog.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}
      {editing && catalog.data && !supported ? (
        <p>
          Use the <Link to={editor}>strategy editor</Link> to answer this question.
        </p>
      ) : null}
      {editing && supported ? (
        <form
          ref={form}
          className={styles.form}
          aria-label="Follow-up answer"
          onSubmit={submit}
          noValidate
        >
          <fieldset
            className={styles.choices}
            disabled={busy || stale || alreadyAnswered || answers.isLoading || answers.isError}
            aria-describedby={validation ? `${id}-validation` : undefined}
          >
            <legend className="visually-hidden">Answer fields</legend>
            {fields.map((field) => (
              <div key={field.key} data-field={field.key}>
                <FieldControl
                  field={field}
                  value={value[field.key]}
                  idPrefix={`follow-up-${item.id}`}
                  onChange={(next) => {
                    setValidation('');
                    setValue((previous) => ({ ...previous, [field.key]: next }));
                  }}
                  context={{
                    questionId: item.question_id,
                    referenceOptions: (reference) =>
                      referenceOptions(
                        catalog.data,
                        answers.data?.find(
                          (answer) => answer.question_id === reference.question_id,
                        ),
                        reference,
                      ),
                  }}
                />
              </div>
            ))}
          </fieldset>
          {answers.isLoading ? <p role="status">Loading strategy choices…</p> : null}
          {answers.isError ? (
            <div className={styles.error}>
              <p role="alert">Couldn’t load strategy choices. {answers.error.message}</p>
              <Button disabled={answers.isFetching} onClick={() => void answers.refetch()}>
                Try again
              </Button>
            </div>
          ) : null}
          {validation ? (
            <p id={`${id}-validation`} role="alert" className={styles.error}>
              {validation}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || stale || alreadyAnswered || answers.isLoading || answers.isError}
            >
              Save answer
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setValidation('');
                requestAnimationFrame(() => action.current?.focus());
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {mutation.error ? (
        <div className={styles.error}>
          <p role="alert">
            {alreadyAnswered
              ? 'This strategy question already has an answer. Open Brand strategy to review the saved answer.'
              : stale
                ? 'This follow-up changed while you were reviewing it. Reload the questions to continue.'
                : mutation.error.message}
          </p>
          {alreadyAnswered ? (
            <Link ref={editorLink} to={editor}>
              Open strategy editor
            </Link>
          ) : null}
          {stale ? (
            <Button ref={reloadButton} disabled={busy} onClick={() => void reload()}>
              Reload questions
            </Button>
          ) : null}
          {reloadError ? <p role="alert">Couldn’t reload questions. {reloadError}</p> : null}
        </div>
      ) : null}
      <div className={styles.actions}>
        {!editing ? (
          <Button
            ref={action}
            aria-describedby={id}
            disabled={busy || stale || alreadyAnswered}
            onClick={() => {
              setEditing(true);
            }}
          >
            Answer
          </Button>
        ) : null}
        <Button
          aria-describedby={id}
          disabled={busy || stale}
          onClick={() => {
            save();
          }}
        >
          Dismiss
        </Button>
      </div>
      {mutation.isPending ? <p role="status">Saving question decision…</p> : null}
    </li>
  );
}

function usesReference(field: StrategyQuestion['fields'][number]): boolean {
  return (
    field.kind === 'reference' ||
    ((field.kind === 'group' || field.kind === 'list') && field.fields.some(usesReference))
  );
}

export function FollowUpPanel({ brandId, slug }: { brandId: string; slug: string }) {
  const client = useApiClient();
  const query = useFollowUps(client, brandId);
  const open = query.data?.filter(({ status }) => status === 'open').slice(0, 3);
  const catalog = useStrategyQuestions(client, Boolean(open?.length));
  const [params] = useSearchParams();
  const question = params.get('question');
  const { key } = useLocation();
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const visited = useRef('');
  const id = useId();
  const targeted = Boolean(question && open?.some((item) => item.id === question));

  useEffect(() => {
    if (!question || !targeted || visited.current === key) return;
    const row = document.getElementById(`follow-up-${question}`);
    if (!row) return;
    visited.current = key;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }, [key, question, targeted]);

  function done(message: string) {
    setNotice(message);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  return (
    <section aria-labelledby={id} className={styles.panel}>
      <header className={styles.header}>
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>
            Follow-up questions
          </h2>
          <p>Fill gaps in your brand strategy with answers from your team.</p>
        </div>
        <KnowledgeCheck brandId={brandId} kind="questions" />
      </header>
      <p role="status" className={notice ? styles.message : 'visually-hidden'}>
        {notice}
      </p>
      {query.isPending ? (
        <p role="status" className={styles.message}>
          Loading follow-up questions…
        </p>
      ) : null}
      {query.isError ? (
        <div className={styles.message}>
          <p role="alert" className={styles.error}>
            Couldn’t load follow-up questions. {query.error.message}
          </p>
          <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      ) : null}
      {open?.length ? (
        <ul className={styles.list}>
          {open.map((item) => (
            <FollowUpCard
              key={`${item.id}:${String(item.revision)}`}
              item={item}
              brandId={brandId}
              slug={slug}
              catalog={catalog}
              onDone={done}
              refresh={async () => {
                await query.refetch({ throwOnError: true });
              }}
            />
          ))}
        </ul>
      ) : open ? (
        <p className={styles.message}>No open follow-up questions.</p>
      ) : null}
    </section>
  );
}
