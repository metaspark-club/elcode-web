import { version as contractsVersion } from '@elcode-org/contracts/package.json';
import { useRef, useState } from 'react';
import bricolageLicence from './assets/fonts/OFL-BricolageGrotesque.txt?url&no-inline';
import dmSansLicence from './assets/fonts/OFL-DMSans.txt?url&no-inline';
import { Button, IconButton } from './components/Button/Button';
import { EmptyState } from './components/EmptyState/EmptyState';
import { PageHeader } from './components/PageHeader/PageHeader';
import styles from './App.module.css';

const palette = {
  'Core palette': [
    '--bg',
    '--surface',
    '--ink',
    '--muted',
    '--border',
    '--grid-line',
    '--dark-muted',
    '--surface-hover',
    '--surface-pressed',
    '--lime',
    '--violet',
    '--violet-wash',
    '--accent',
    '--on-accent',
    '--tint',
  ],
  'Action families': [
    '--color-primary',
    '--color-primary-hover',
    '--color-primary-pressed',
    '--on-primary',
    '--color-secondary',
    '--color-secondary-hover',
    '--color-secondary-pressed',
    '--on-secondary',
    '--color-tertiary',
    '--color-tertiary-hover',
    '--color-tertiary-pressed',
    '--on-tertiary',
    '--color-outline',
    '--color-outline-hover',
    '--color-outline-pressed',
    '--on-outline',
    '--color-quiet',
    '--color-quiet-hover',
    '--color-quiet-pressed',
    '--on-quiet',
    '--on-quiet-hover',
    '--on-quiet-pressed',
    '--selected-tab-bg',
    '--selected-tab-ink',
  ],
  'Semantic states': [
    '--confirmed-bg',
    '--confirmed-ink',
    '--confirmed-border',
    '--proposal-bg',
    '--proposal-ink',
    '--proposal-border',
    '--review-bg',
    '--review-ink',
    '--review-border',
    '--conflict-bg',
    '--conflict-ink',
    '--conflict-border',
    '--missing-bg',
    '--missing-ink',
    '--missing-border',
    '--neutral-bg',
    '--neutral-ink',
    '--neutral-border',
  ],
};

const typeRoles = [
  { label: 'Page heading', text: 'Design tokens', className: styles.pageTitle },
  { label: 'Workspace heading', text: 'Brand strategy', className: styles.workspaceTitle },
  { label: 'Section heading', text: 'Source materials', className: styles.sectionTitle },
  { label: 'Subheading', text: 'Review details', className: styles.subheading },
  {
    label: 'Body',
    text: 'Review the evidence before confirming a fact.',
    className: styles.bodyText,
  },
  {
    label: 'Page description',
    text: 'See the material behind each confirmed fact.',
    className: styles.description,
  },
  { label: 'Button', text: 'Save details', className: styles.buttonText },
  { label: 'Badge', text: 'Awaiting validation', className: styles.badgeText },
  { label: 'Helper', text: 'Choose the version you reviewed.', className: styles.helperText },
];

const weights = [
  { value: 400, label: 'Regular', className: styles.regular },
  { value: 500, label: 'Medium', className: styles.medium },
  { value: 600, label: 'Semibold', className: styles.semibold },
  { value: 700, label: 'Bold', className: styles.bold },
];

const buttonVariants = [
  ['primary', 'Primary'],
  ['secondary', 'Secondary'],
  ['tertiary', 'Tertiary'],
  ['outline', 'Outline'],
  ['quiet', 'Quiet'],
] as const;

const arrowUp = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="square"
    strokeLinejoin="miter"
  >
    <path d="M12 19V5m-5 5 5-5 5 5" />
  </svg>
);

interface AppProps {
  readColour: (token: string) => string;
}

export function App({ readColour }: AppProps) {
  const typeHeading = useRef<HTMLHeadingElement>(null);
  const buttonsHeading = useRef<HTMLHeadingElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState('');

  return (
    <main className={styles.workspace}>
      <PageHeader
        title="Design tokens"
        description="Explore the colours, typography and controls used in the workspace."
        actions={
          <>
            <Button
              ref={firstAction}
              variant="primary"
              onClick={() => buttonsHeading.current?.focus()}
            >
              View buttons
            </Button>
            <Button onClick={() => typeHeading.current?.focus()}>View typography</Button>
          </>
        }
      />

      <div className={styles.sections}>
        <section aria-labelledby="colours">
          <h2 className={styles.sectionHeading} id="colours">
            Colours
          </h2>
          <div className={styles.card}>
            {Object.entries(palette).map(([group, tokens]) => (
              <div className={styles.paletteGroup} key={group}>
                <h3>{group}</h3>
                <ul className={styles.swatches} role="list">
                  {tokens.map((token) => {
                    const colour = readColour(token);
                    return (
                      <li className={styles.swatch} key={token}>
                        <div
                          className={styles.swatchColour}
                          data-transparent={colour === 'transparent' || undefined}
                          style={{ backgroundColor: `var(${token})` }}
                          aria-hidden="true"
                        />
                        <code>{token}</code>
                        <span>
                          {colour === 'transparent' ? 'Transparent' : colour.toUpperCase()}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="typography">
          <h2 className={styles.sectionHeading} id="typography" ref={typeHeading} tabIndex={-1}>
            Typography
          </h2>
          <div className={styles.typePanels}>
            <div className={styles.card}>
              <h3>Type roles</h3>
              <dl className={styles.specimens}>
                {typeRoles.map(({ label, text, className }) => (
                  <div className={styles.specimen} key={label}>
                    <dt>{label}</dt>
                    <dd className={className}>{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className={styles.familyPanels}>
              <div className={styles.card}>
                <h3>Bricolage Grotesque</h3>
                <dl className={styles.specimens}>
                  {weights.map(({ value, label, className }) => (
                    <div className={styles.specimen} key={value}>
                      <dt>
                        {label} · {value}
                      </dt>
                      <dd className={[styles.displaySample, className].join(' ')}>
                        Shape the strategy
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className={styles.card}>
                <h3>DM Sans</h3>
                <dl className={styles.specimens}>
                  {weights.map(({ value, label, className }) => (
                    <div className={styles.specimen} key={value}>
                      <dt>
                        {label} · {value}
                      </dt>
                      <dd className={[styles.detailSample, className].join(' ')}>
                        Review the source material.
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="buttons">
          <h2 className={styles.sectionHeading} id="buttons" ref={buttonsHeading} tabIndex={-1}>
            Buttons
          </h2>
          <div className={styles.card}>
            <ul className={styles.buttonExamples} role="list">
              {buttonVariants.map(([variant, label]) => (
                <li key={variant} className={styles.buttonPair}>
                  <Button
                    variant={variant}
                    onClick={() => {
                      setPreview(label);
                    }}
                  >
                    {label}
                  </Button>
                  <Button variant={variant} disabled>
                    {label} disabled
                  </Button>
                </li>
              ))}
            </ul>
            <div className={styles.iconExample}>
              <IconButton
                label="Return to page actions"
                icon={arrowUp}
                onClick={() => firstAction.current?.focus()}
              />
              <p role="status" className={styles.previewStatus}>
                {preview
                  ? `${preview} button activated.`
                  : 'Activate a button to preview its interaction.'}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="empty-state">
          <h2 className={styles.sectionHeading} id="empty-state">
            Empty state
          </h2>
          <EmptyState
            title="No matching specimens"
            headingLevel={3}
            action={
              <Button onClick={() => typeHeading.current?.focus()}>Show all specimens</Button>
            }
          >
            <p>
              There are no specimens for this selection. View all specimens to compare the available
              type roles.
            </p>
          </EmptyState>
        </section>
      </div>

      <footer className={styles.footer}>
        <span>Contracts {contractsVersion}</span>
        <div className={styles.licences}>
          <a href={dmSansLicence}>DM Sans licence</a>
          <a href={bricolageLicence}>Bricolage Grotesque licence</a>
        </div>
      </footer>
    </main>
  );
}
