import { useId, useState, type SubmitEvent } from 'react';
import { useApiClient } from '../../api/ApiProvider';
import {
  useWorkspaceSettings,
  useSaveSettings,
  type TimeZone,
  type CustomerAction,
} from '../../api/settings';
import { Button } from '../../components/Button/Button';
import { timeZoneLabels, customerActionLabels } from './settings';
import styles from './SettingsForm.module.css';

export function SettingsForm() {
  const client = useApiClient();
  const settings = useWorkspaceSettings(client);
  const save = useSaveSettings(client);
  const id = useId();
  // The user's choices. Until they choose, the form follows the loaded settings, so newer
  // values that arrive later are shown rather than overwritten by a stale copy.
  const [edits, setDraft] = useState<{
    timezone: TimeZone;
    default_customer_action: CustomerAction;
  } | null>(null);
  const [saved, setSaved] = useState(false);
  const draft =
    edits ??
    (settings.data
      ? {
          timezone: settings.data.timezone,
          default_customer_action: settings.data.default_customer_action,
        }
      : null);
  const changed = Boolean(
    draft &&
    settings.data &&
    (draft.timezone !== settings.data.timezone ||
      draft.default_customer_action !== settings.data.default_customer_action),
  );
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !settings.data || !changed || save.isPending) return;
    setSaved(false);
    save.mutate(
      { expected_revision: settings.data.revision, ...draft },
      {
        onSuccess: () => {
          // The cache now holds the saved values; follow it again.
          setDraft(null);
          setSaved(true);
        },
      },
    );
  }
  const conflict = save.error?.status === 409 && save.error.code === 'REVISION_CONFLICT';
  return (
    <div className={styles.grid}>
      <section className={styles.card} aria-labelledby={id + '-defaults'}>
        <h2 id={id + '-defaults'}>Workspace defaults</h2>
        {settings.isPending ? (
          <p className={styles.muted}>Loading settings…</p>
        ) : settings.isLoadingError ? (
          <>
            <p role="alert">Couldn’t load the settings. Try again. {settings.error.message}</p>
            <Button
              variant="outline"
              onClick={() => {
                void settings.refetch();
              }}
            >
              Try again
            </Button>
          </>
        ) : draft ? (
          <form className={styles.form} onSubmit={submit}>
            <dl className={styles.fixed}>
              <div>
                <dt>Content language</dt>
                <dd>English</dd>
              </div>
              <div>
                <dt>Post format</dt>
                <dd>Instagram portrait · 1080 × 1350</dd>
              </div>
            </dl>
            <p className={styles.muted}>Fixed in this release.</p>
            <div className={styles.field}>
              <label htmlFor={id + '-timezone'}>Time zone</label>
              <select
                id={id + '-timezone'}
                aria-describedby={id + '-timezone-hint'}
                value={draft.timezone}
                disabled={save.isPending}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const timezone = Object.keys(timeZoneLabels).find(
                    (zone): zone is TimeZone => zone === value,
                  );
                  if (timezone) {
                    setDraft({ ...draft, timezone });
                    setSaved(false);
                    save.reset();
                  }
                }}
              >
                {Object.entries(timeZoneLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p id={id + '-timezone-hint'} className={styles.hint}>
                Used for today’s date in fact checks and for times shown in the app.
              </p>
            </div>
            <div className={styles.field}>
              <label htmlFor={id + '-action'}>Default customer action</label>
              <select
                id={id + '-action'}
                aria-describedby={id + '-action-hint'}
                value={draft.default_customer_action}
                disabled={save.isPending}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const action = Object.keys(customerActionLabels).find(
                    (action): action is CustomerAction => action === value,
                  );
                  if (action) {
                    setDraft({ ...draft, default_customer_action: action });
                    setSaved(false);
                    save.reset();
                  }
                }}
              >
                {Object.entries(customerActionLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p id={id + '-action-hint'} className={styles.hint}>
                New post briefs start with this action.
              </p>
            </div>
            <Button variant="primary" type="submit" disabled={save.isPending || !changed}>
              {save.isPending ? 'Saving…' : 'Save defaults'}
            </Button>
            {changed ? <p className={styles.muted}>You have unsaved changes.</p> : null}
            {saved ? <p aria-live="polite">Saved. These defaults apply to every brand.</p> : null}
            {save.error ? (
              <p role="alert">
                {conflict && changed
                  ? 'Someone else changed these settings. The current values have loaded; your choices are kept. Save again to apply them.'
                  : conflict
                    ? 'Someone else changed these settings. The current values have loaded.'
                    : 'Couldn’t save the settings. Try again. ' + save.error.message}
              </p>
            ) : null}
          </form>
        ) : null}
      </section>
      <aside className={styles.card} aria-labelledby={id + '-review'}>
        <h2 id={id + '-review'}>Human review stays central</h2>
        <p className={styles.muted}>
          Feedback can be recorded for later consideration. This first release does not
          automatically learn rules or change the brand strategy.
        </p>
        <p className={styles.notice}>
          Sources → reviewed strategy → approved caption → saved canvas → final approval → download.
        </p>
      </aside>
    </div>
  );
}
