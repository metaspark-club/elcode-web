import { useId, useState, type SyntheticEvent } from 'react';
import { inProgress, type CaptionRewrite, type PostCaptions } from '../../api/captions';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import styles from './Content.module.css';
import {
  defaultTarget,
  targetProblem,
  targetProblemMessage,
  type FieldRole,
} from './rewriteTarget';

const commentLimit = 1000;
const roleName: Record<FieldRole, string> = { hook: 'hook', cta: 'CTA' };

export interface RewriteRun {
  request: (
    body: { field_role: FieldRole; current_text: string; comment: string },
    onSent: () => void,
  ) => void;
  apply: (rewriteId: string, option: number) => void;
  stop: (rewriteId: string) => void;
}

/** Asks AI for three options for the saved caption's hook or CTA, and applies one (D-37, D-38). */
export function CaptionRewritePanel({
  caption,
  rewrite,
  disabled,
  blockedReason,
  requestError,
  error,
  readSelection,
  onDialogOpen,
  run,
}: {
  caption: NonNullable<PostCaptions['caption']>;
  rewrite: CaptionRewrite | null;
  /** Writes are not possible right now (a request is being sent or the captions failed to load). */
  disabled: boolean;
  /** Why a rewrite can't be asked for or applied now, such as unsaved edits. */
  blockedReason: string | null;
  /** The error of the last rewrite request, shown in its dialog. */
  requestError: string | null;
  /** The error of the last apply or stop. */
  error: string | null;
  readSelection: () => string;
  onDialogOpen: () => void;
  run: RewriteRun;
}) {
  const id = useId();
  const [dialog, setDialog] = useState<{ role: FieldRole; text: string; selected: boolean } | null>(
    null,
  );
  const writing = inProgress(rewrite);
  const older = rewrite !== null && rewrite.caption_revision !== caption.revision;
  const options = rewrite?.result?.options ?? [];

  function open() {
    const selected = readSelection();
    onDialogOpen();
    setDialog({
      role: 'hook',
      text: selected || defaultTarget(caption.text, 'hook'),
      selected: Boolean(selected),
    });
  }

  return (
    <section className={styles.rewrite} aria-labelledby={id + '-title'}>
      <div className={styles.actions}>
        <h3 id={id + '-title'}>Rewrite with AI</h3>
        <Button disabled={disabled || writing || blockedReason !== null} onClick={open}>
          Rewrite hook or CTA
        </Button>
      </div>
      <p className={styles.hint}>
        {blockedReason ??
          'Select the words in the caption first, or pick them in the next step. Using an option cancels caption approval.'}
      </p>

      {rewrite ? (
        <div className={styles.status}>
          <p>
            {rewrite.field_role === 'hook' ? 'Hook' : 'CTA'}:{' '}
            <q className={styles.quote}>{rewrite.current_text}</q>
          </p>
          {writing ? (
            <div className={styles.actions}>
              <p className={styles.muted} role="status">
                Writing options for the {roleName[rewrite.field_role]}.
              </p>
              <Button
                disabled={disabled}
                onClick={() => {
                  run.stop(rewrite.id);
                }}
              >
                Stop
              </Button>
            </div>
          ) : null}
          {rewrite.state === 'cancelled' ? (
            <p className={styles.note}>The rewrite was stopped.</p>
          ) : null}
          {rewrite.state === 'failed' ? (
            <p className={styles.notice} role="alert">
              {rewrite.failure ?? 'The rewrite failed.'}
            </p>
          ) : null}
          {rewrite.state === 'succeeded' && !options.length ? (
            <p className={styles.note}>{rewrite.failure ?? 'No options were returned.'}</p>
          ) : null}
          {rewrite.result?.needs_input.length ? (
            <ItemList title="Input needed" items={rewrite.result.needs_input} />
          ) : null}
          {rewrite.result?.warnings.length ? (
            <ItemList title="Warnings" items={rewrite.result.warnings} />
          ) : null}
          {options.length && older ? (
            <p className={styles.note}>
              These options were written for an earlier version of the caption. They’re kept as an
              older suggestion and can’t be used. Ask again to rewrite the current caption.
            </p>
          ) : null}
          {options.length ? (
            <ol className={styles.options} aria-label="Rewrite options">
              {options.map((option, index) => (
                <li key={index} className={styles.option}>
                  <p className={styles.candidateCopy}>{option.text}</p>
                  <p className={styles.hint}>
                    {option.why} · {option.text.length} characters
                  </p>
                  {option.facts.length ? (
                    <ul className={styles.missingList} aria-label="Facts this option states">
                      {option.facts.map((fact, factIndex) => (
                        <li key={factIndex}>{fact}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div className={styles.candidateAction}>
                    <Button
                      disabled={disabled || older || blockedReason !== null}
                      onClick={() => {
                        run.apply(rewrite.id, index);
                      }}
                    >
                      Use option {index + 1}
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      ) : null}

      {dialog ? (
        <RewriteDialog
          caption={caption.text}
          initial={dialog}
          disabled={disabled}
          error={requestError}
          onClose={() => {
            setDialog(null);
          }}
          onSend={(body) => {
            run.request(body, () => {
              setDialog(null);
            });
          }}
        />
      ) : null}
    </section>
  );
}

function RewriteDialog({
  caption,
  initial,
  disabled,
  error,
  onClose,
  onSend,
}: {
  caption: string;
  initial: { role: FieldRole; text: string; selected: boolean };
  disabled: boolean;
  error: string | null;
  onClose: () => void;
  onSend: (body: { field_role: FieldRole; current_text: string; comment: string }) => void;
}) {
  const id = useId();
  const [role, setRole] = useState(initial.role);
  const [text, setText] = useState(initial.text);
  const [edited, setEdited] = useState(initial.selected);
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const problem = targetProblem(caption, text);
  const commentMissing = !comment.trim();

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (problem || commentMissing || disabled) return;
    onSend({ field_role: role, current_text: text, comment: comment.trim() });
  }

  return (
    <Dialog open title="Rewrite hook or CTA" onClose={onClose}>
      <form className={styles.dialogBody} onSubmit={submit} noValidate>
        <fieldset className={styles.choice}>
          <legend className={styles.legend}>Part to rewrite</legend>
          {(['hook', 'cta'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={id + '-role'}
                value={value}
                checked={role === value}
                onChange={() => {
                  setRole(value);
                  if (!edited) setText(defaultTarget(caption, value));
                }}
              />
              {value === 'hook' ? 'Hook' : 'CTA'}
            </label>
          ))}
        </fieldset>
        <div className={styles.field}>
          <label htmlFor={id + '-text'}>Text to rewrite</label>
          <textarea
            id={id + '-text'}
            value={text}
            rows={3}
            aria-invalid={(submitted && problem !== null) || undefined}
            aria-describedby={id + '-text-hint' + (submitted && problem ? ` ${id}-text-error` : '')}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setEdited(true);
            }}
          />
          <p className={styles.hint} id={id + '-text-hint'}>
            The exact words from the saved caption. They must appear only once.
          </p>
          {submitted && problem ? (
            <p className={styles.fieldError} id={id + '-text-error'} role="alert">
              {targetProblemMessage[problem]}
            </p>
          ) : null}
        </div>
        <div className={styles.field}>
          <label htmlFor={id + '-comment'}>What should change?</label>
          <textarea
            id={id + '-comment'}
            value={comment}
            rows={3}
            maxLength={commentLimit}
            aria-invalid={(submitted && commentMissing) || undefined}
            aria-describedby={submitted && commentMissing ? id + '-comment-error' : undefined}
            onChange={(event) => {
              setComment(event.currentTarget.value);
            }}
          />
          {submitted && commentMissing ? (
            <p className={styles.fieldError} id={id + '-comment-error'} role="alert">
              Say what should change.
            </p>
          ) : null}
        </div>
        {error ? (
          <p className={styles.notice} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.dialogActions}>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={disabled}>
            Write options
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ItemList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4>{title}</h4>
      <ul className={styles.missingList}>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
