import { useDisplayTimeZone } from '../settings/DisplayTimeZone';
import { Link, useParams } from 'react-router';
import { useApiClient } from '../../api/ApiProvider';
import { useStrategyQuestions, useStrategyVersion } from '../../api/strategy';
import { useCurrentBrand } from '../../app/CurrentBrand';
import { NotFound } from '../../app/ScreenPlaceholder';
import { brandPath, strategyPath } from '../../app/routes';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { FrozenFacts } from './FrozenFacts';
import { FrozenFiles } from './FrozenFiles';
import {
  AnswerView,
  type ResolveAsset,
  type ResolveFact,
  type ResolveReference,
} from './AnswerView';
import { isRow, rowLabel } from './answerValue';
import { displayStateLabels } from './progress';
import { formatTimestamp, versionNumberPattern } from './review';
import { copyFor } from './sectionCopy';
import { StateBadge } from './StateBadge';
import styles from './VersionView.module.css';

export function VersionView() {
  const timeZone = useDisplayTimeZone();
  const client = useApiClient();
  const brand = useCurrentBrand();
  const { versionNumber } = useParams();
  const number =
    versionNumber && versionNumberPattern.test(versionNumber) ? Number(versionNumber) : null;
  const catalog = useStrategyQuestions(client);
  const version = useStrategyVersion(client, brand.id, number);
  if (number === null || version.error?.status === 404) return <NotFound />;
  const error = catalog.error ?? version.error;
  if (error)
    return (
      <PageHeader
        title="Couldn’t load the version"
        description={error.message}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              void catalog.refetch();
              void version.refetch();
            }}
          >
            Try again
          </Button>
        }
      />
    );
  if (!catalog.data || !version.data)
    return (
      <>
        <PageHeader title="Brand strategy" />
        <p role="status">Loading version…</p>
      </>
    );
  const frozen = version.data;
  const questions = new Map(
    catalog.data.sections
      .flatMap((section) => section.questions)
      .map((question) => [question.id, question]),
  );
  const frozenQuestions = new Map(
    frozen.sections
      .flatMap((section) => section.questions)
      .map((question) => [question.question_id, question]),
  );
  const resolveReference: ResolveReference = (target, rowId) => {
    const field = questions
      .get(target.question_id)
      ?.fields.find((field) => field.key === target.field_key);
    const value = frozenQuestions.get(target.question_id)?.value[target.field_key];
    if (field?.kind !== 'list' || !Array.isArray(value)) return 'Removed entry';
    const rows = value.filter(isRow);
    const index = rows.findIndex((row) => row.id === rowId);
    const row = rows[index];
    return row ? rowLabel(field, row, index) : 'Removed entry';
  };
  // Proofs read the facts frozen into this version, never the live ledger.
  const frozenFacts = new Map(frozen.facts.map((fact) => [fact.fact_id, fact.statement]));
  const resolveFact: ResolveFact = (factId) =>
    frozenFacts.get(factId) ?? 'Fact not in this version';
  const resolveAsset: ResolveAsset = (fileId) => {
    const file = frozen.assets.find((file) => file.file_id === fileId);
    return file
      ? {
          name: file.name,
          kind: file.kind,
          preview: { brandId: brand.id, fileId: file.file_id, revision: file.revision },
        }
      : { name: 'File not in this version' };
  };
  return (
    <div className={styles.version}>
      <Link to={brandPath(brand.slug, strategyPath)} className={styles.back}>
        <Icon name="chevron" />
        Back to Brand strategy
      </Link>
      <PageHeader
        title={`Strategy v${String(frozen.number)}`}
        description={`Published ${formatTimestamp(frozen.published_at, timeZone)}. A published version never changes.`}
      />
      <p className={styles.notice}>
        This is a fixed copy. Edits in the working draft don’t change it.
      </p>
      {frozen.sections.map((section) => {
        const descriptor = catalog.data.sections.find((item) => item.id === section.section_id);
        const title = !descriptor
          ? section.section_id
          : section.section_id === 'basics'
            ? 'Brand basics'
            : `${String(copyFor(section.section_id).number)}. ${descriptor.title}`;
        const reviewState = section.review?.with_gaps ? 'reviewed_with_gaps' : 'reviewed';
        return (
          <section
            key={section.section_id}
            className={styles.card}
            aria-labelledby={`version-section-${section.section_id}`}
          >
            <header className={styles.cardHeader}>
              <h2 id={`version-section-${section.section_id}`}>{title}</h2>
              {section.section_id !== 'basics' ? (
                <StateBadge
                  state={reviewState}
                  label={section.review?.with_gaps ? 'Reviewed with gaps' : 'Reviewed'}
                />
              ) : null}
            </header>
            {section.questions.map((saved) => {
              const question = questions.get(saved.question_id);
              return (
                <div
                  className={styles.question}
                  key={saved.question_id}
                  id={`question-${saved.question_id}`}
                >
                  <div className={styles.heading}>
                    <h3>{question?.prompt ?? `Question ${saved.question_id}`}</h3>
                    <StateBadge state={saved.state} label={displayStateLabels[saved.state]} />
                  </div>
                  {question ? (
                    <AnswerView
                      question={question}
                      value={saved.value}
                      resolveReference={resolveReference}
                      resolveFact={resolveFact}
                      resolveAsset={resolveAsset}
                    />
                  ) : (
                    <p>This question is no longer in the question list.</p>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      <FrozenFacts facts={frozen.facts} />
      <FrozenFiles brandId={brand.id} assets={frozen.assets} />
    </div>
  );
}
