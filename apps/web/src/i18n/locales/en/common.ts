/** Shared words and the app shell. */
export const common = {
  app: 'Buildkit',
  loading: 'Loading…',
  mm: 'mm',
  cancel: 'Cancel',
  ok: 'OK',
  delete: 'Delete',
  close: 'Close',
  theme: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' },
  language: { label: 'Language' },
  nav: { mode: 'Mode', sections: 'Sections' },
  tools: {
    piles: { name: 'Pile field', description: 'Pile plans under containers: design, then set out on site with a tape.' },
    shop: { name: 'Shop', description: 'Parts for container sites.' },
  },
  modes: { design: 'Design', fieldwork: 'Field work', catalog: 'Catalog' },
  fitDrawing: 'Fit drawing',
} as const;
