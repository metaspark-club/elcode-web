import { useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { currencies, emptyPrice, maxPrices, type PriceDraft, type PriceProblem } from './brief';
import styles from './Content.module.css';

/** Optional prices for this post only (D-23, D-34): item, amount and currency rows. */
export function PricesFieldset({
  id,
  prices,
  problems,
  disabled,
  onChange,
}: {
  id: string;
  prices: PriceDraft[];
  /** Shown after a save attempt; one entry per row. */
  problems: (PriceProblem | null)[] | null;
  disabled: boolean;
  onChange: (prices: PriceDraft[]) => void;
}) {
  const addButton = useRef<HTMLButtonElement>(null);
  // Where focus goes once a row is added or removed: an element id, or the add button.
  const focusTarget = useRef<{ id: string } | 'add' | null>(null);
  useLayoutEffect(() => {
    const target = focusTarget.current;
    if (target === null) return;
    focusTarget.current = null;
    (target === 'add' ? addButton.current : document.getElementById(target.id))?.focus();
  });

  function edit(index: number, patch: Partial<PriceDraft>) {
    onChange(prices.map((price, at) => (at === index ? { ...price, ...patch } : price)));
  }
  function add() {
    const row = emptyPrice(prices.at(-1)?.currency ?? 'EUR');
    onChange([...prices, row]);
    focusTarget.current = { id: `${id}-price-${String(prices.length)}-item` };
  }
  function remove(index: number) {
    onChange(prices.filter((_, at) => at !== index));
    focusTarget.current = index > 0 ? { id: `${id}-price-${String(index - 1)}-item` } : 'add';
  }

  return (
    <fieldset className={styles.prices} aria-describedby={id + '-prices-hint'}>
      <legend className={styles.legend}>Prices (optional)</legend>
      <p id={id + '-prices-hint'} className={styles.hint}>
        Prices captions may mention for this post. Up to {maxPrices}.
      </p>
      {prices.map((price, index) => {
        const rowId = `${id}-price-${String(index)}`;
        const problem = problems?.[index] ?? null;
        const errorId = rowId + '-error';
        const invalid = (field: PriceProblem['field']) =>
          problem?.field === field ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
        const choices: readonly string[] = currencies.includes(
          price.currency as (typeof currencies)[number],
        )
          ? currencies
          : [...currencies, price.currency];
        return (
          <div
            key={price.key}
            className={styles.priceRow}
            role="group"
            aria-label={`Price ${String(index + 1)}`}
          >
            <div className={[styles.field, styles.priceItem].join(' ')}>
              <label htmlFor={rowId + '-item'}>Item</label>
              <input
                id={rowId + '-item'}
                value={price.item}
                autoComplete="off"
                placeholder="For example: Trial class"
                disabled={disabled}
                {...invalid('item')}
                onChange={(event) => {
                  edit(index, { item: event.currentTarget.value });
                }}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={rowId + '-amount'}>Amount</label>
              <input
                id={rowId + '-amount'}
                value={price.amount}
                inputMode="decimal"
                autoComplete="off"
                placeholder="12.50"
                disabled={disabled}
                {...invalid('amount')}
                onChange={(event) => {
                  edit(index, { amount: event.currentTarget.value });
                }}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor={rowId + '-currency'}>Currency</label>
              <select
                id={rowId + '-currency'}
                value={price.currency}
                disabled={disabled}
                {...invalid('currency')}
                onChange={(event) => {
                  edit(index, { currency: event.currentTarget.value });
                }}
              >
                {choices.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="quiet"
              disabled={disabled}
              aria-label={`Remove price ${String(index + 1)}`}
              onClick={() => {
                remove(index);
              }}
            >
              Remove
            </Button>
            {problem ? (
              <p id={errorId} className={[styles.fieldError, styles.priceError].join(' ')}>
                {problem.message}
              </p>
            ) : null}
          </div>
        );
      })}
      <div className={styles.priceActions}>
        <Button
          ref={addButton}
          icon={<Icon name="plus" />}
          disabled={disabled || prices.length >= maxPrices}
          onClick={add}
        >
          Add price
        </Button>
        {prices.length >= maxPrices ? (
          <p className={styles.hint}>You’ve added the most prices a post can have.</p>
        ) : null}
      </div>
    </fieldset>
  );
}
