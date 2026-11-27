import { Fragment, type JSX } from 'react';
import type { AnswerValue, StrategyField, StrategyQuestion } from '../../api/strategy';
import { hasContent, hasValue, isRecord, isRow } from './answerValue';
import { formatDateValue } from './review';
import { FileTile } from '../assets/FileTile';
import styles from './AnswerView.module.css';

export type ResolveReference = (
  target: { question_id: string; field_key: string },
  rowId: string,
) => string;
/** The statement of the fact a proof links to. */
export type ResolveFact = (factId: string) => string;
export interface LinkedFile {
  name: string;
  kind?: 'photo' | 'font';
  preview?: { brandId: string; fileId: string; revision: number };
  note?: string;
}
export type ResolveAsset = (fileId: string) => LinkedFile;
export function AnswerView({
  question,
  value,
  resolveReference,
  resolveFact,
  resolveAsset,
}: {
  question: StrategyQuestion;
  value: AnswerValue;
  resolveReference: ResolveReference;
  resolveFact: ResolveFact;
  resolveAsset: ResolveAsset;
}): JSX.Element {
  function fields(descriptors: StrategyField[], object: Record<string, unknown>): JSX.Element {
    return (
      <dl className={styles.fields}>
        {descriptors
          .filter((field) => hasValue(field, object[field.key]))
          .map((field) => (
            <Fragment key={field.key}>
              <dt>{field.label}</dt>
              <dd>{renderValue(field, object[field.key])}</dd>
            </Fragment>
          ))}
      </dl>
    );
  }
  function renderValue(field: StrategyField, current: unknown): JSX.Element {
    const text = typeof current === 'string' ? current : '';
    const strings = Array.isArray(current)
      ? current.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      : [];
    switch (field.kind) {
      case 'text':
        return field.format === 'hex_colour' ? (
          <span className={styles.colour}>
            <span
              className={styles.swatch}
              aria-hidden="true"
              style={{ backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(text) ? text : undefined }}
            />
            {text}
          </span>
        ) : field.multiline ? (
          <p className={styles.multiline}>{text}</p>
        ) : (
          <>{text}</>
        );
      case 'choice':
        return <>{field.options.find((option) => option.value === text)?.label ?? text}</>;
      case 'multi_choice':
        return (
          <ul>
            {strings.map((item, index) => (
              <li key={index}>
                {field.options.find((option) => option.value === item)?.label ?? item}
              </li>
            ))}
          </ul>
        );
      case 'number':
        return (
          <>
            {typeof current === 'number' ? current : ''}
            {field.integer && field.min === 0 && field.max === 100 ? ' / 100' : ''}
          </>
        );
      case 'date':
        return <>{formatDateValue(text)}</>;
      case 'text_list':
        return (
          <ul>
            {strings.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        );
      case 'group':
        return fields(field.fields, isRecord(current) ? current : {});
      case 'list':
        return (
          <ol>
            {(Array.isArray(current) ? current.filter(isRow) : []).map((row) => (
              <li key={row.id}>{fields(field.fields, row)}</li>
            ))}
          </ol>
        );
      case 'reference':
        return field.multiple ? (
          <ul>
            {strings.map((id, index) => (
              <li key={index}>{resolveReference(field.target, id)}</li>
            ))}
          </ul>
        ) : (
          <>{resolveReference(field.target, text)}</>
        );
      case 'fact':
        return <>{resolveFact(text)}</>;
      case 'asset': {
        const linked = resolveAsset(text);
        return (
          <div className={styles.asset}>
            {linked.kind ? (
              <FileTile
                size="thumb"
                name={linked.name}
                kind={linked.kind}
                preview={linked.preview}
              />
            ) : null}
            <span>{linked.name}</span>
            {linked.note ? <span className={styles.assetNote}>{linked.note}</span> : null}
          </div>
        );
      }
    }
  }
  return hasContent(question, value) ? fields(question.fields, value) : <p>No answer saved.</p>;
}
