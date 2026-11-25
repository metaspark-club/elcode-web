const paths = {
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  strategy: 'M4 19V5h16 M4 15l5-5 4 3 7-8',
  assets: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  file: 'M5 3h9l5 5v13H5z M14 3v5h5 M8 13h8 M8 17h6',
  photo: 'M3 4h18v16H3z M3 17l5-5 4 4 4-6 5 6 M8 8h1',
  spark: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
  studio: 'm4 20 4-1L20 7l-3-3L5 16z M14 7l3 3 M4 20h16',
  canvas: 'M4 4h16v16H4z M4 9h16 M9 9v11',
  library: 'M4 5h16v16H4z M3 3h18 M8 9h8 M8 13h8 M8 17h5',
  settings:
    'm10 3-.5 3-2 .9-2.6-1.4L3 9l2.3 1.8v2.4L3 15l1.9 3.5 2.6-1.4 2 .9.5 3h4l.5-3 2-.9 2.6 1.4L21 15l-2.3-1.8v-2.4L21 9l-1.9-3.5L16.5 7l-2-.9L14 3Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  plus: 'M12 5v14 M5 12h14',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  close: 'm6 6 12 12 M6 18 18 6',
  chevron: 'm9 5 7 7-7 7',
  sidebar: 'M4 4h16v16H4z M9 4v16',
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="square"
      strokeLinejoin="miter"
    >
      <path d={paths[name]} />
    </svg>
  );
}
