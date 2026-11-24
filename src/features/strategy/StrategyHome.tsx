import { Link } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useStrategyAnswers, useStrategyQuestions } from '../../api/strategy';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { ButtonLink } from '../../app/ButtonLink';
import { strategySectionPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { categoryLabels, copyFor } from './sectionCopy';
import { sectionProgress, sectionStateLabels } from './progress';
import { StateBadge } from './StateBadge';
import styles from './StrategyHome.module.css';

export function StrategyHome() {
  const client = useApiClient();
  const brand = useCurrentBrand();
  const catalog = useStrategyQuestions(client);
  const answers = useStrategyAnswers(client, brand.id);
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
      <div className={styles.home}>
        <PageHeader title="Brand strategy" />
        <p role="status">Loading strategy…</p>
      </div>
    );
  const saved = new Map(answers.data.map((answer) => [answer.question_id, answer]));
  const progress = catalog.data.sections.map((section) => sectionProgress(section, saved));
  const answered = progress.reduce((sum, section) => sum + section.answered, 0);
  const deferred = progress.reduce((sum, section) => sum + section.deferred, 0);
  const total = progress.reduce((sum, section) => sum + section.total, 0);
  const basics = catalog.data.sections.find((section) => section.id === 'basics');
  const basicProgress = basics ? sectionProgress(basics, saved) : null;
  return (
    <div className={styles.home}>
      <PageHeader
        title="Brand strategy"
        description="Research, decisions and brand materials in one place."
      />
      <div className={styles.status}>
        <span>Working draft</span>
        <span>
          {answered} of {total} questions answered
        </span>
        <span>{deferred} left for later</span>
      </div>
      {basics && basicProgress ? (
        <section className={styles.basics} aria-labelledby="brand-basics-title">
          <div className={styles.icon}>
            <Icon name="library" />
          </div>
          <div>
            <h2 id="brand-basics-title">Brand basics</h2>
            <p>{copyFor('basics').description}</p>
            <small>
              {basicProgress.answered} of {basicProgress.total} answered
            </small>
          </div>
          <ButtonLink variant="secondary" to={strategySectionPath(brand.slug, 'basics')}>
            Edit brand basics
          </ButtonLink>
        </section>
      ) : null}
      <div>
        <h2>Your seven sections</h2>
        <p>Start wherever you know the answer; it isn’t a step-by-step checklist.</p>
      </div>
      <div className={styles.categories} aria-hidden="true">
        {(['research', 'strategic', 'creative'] as const).map((category) => (
          <span key={category} data-category={category}>
            {categoryLabels[category]}
          </span>
        ))}
      </div>
      <ol className={styles.sections}>
        {catalog.data.sections
          .filter((section) => section.id !== 'basics')
          .map((section) => {
            const copy = copyFor(section.id);
            const state = sectionProgress(section, saved);
            return (
              <li key={section.id}>
                <Link to={strategySectionPath(brand.slug, section.id)} className={styles.card}>
                  <span className={styles.number} data-category={copy.category}>
                    {copy.number}
                  </span>
                  <h3>{section.title}</h3>
                  <StateBadge state={state.state} label={sectionStateLabels[state.state]} />
                  <div className={styles.progress}>
                    <span>
                      {state.answered} of {state.total} answered
                    </span>
                    {state.deferred ? <span>{state.deferred} left for later</span> : null}
                  </div>
                  <span className={styles.arrow}>
                    <Icon name="chevron" />
                  </span>
                </Link>
              </li>
            );
          })}
      </ol>
    </div>
  );
}
