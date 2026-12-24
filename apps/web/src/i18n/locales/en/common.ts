/** Shared words and the app shell. */
export const common = {
  app: 'Solsmith',
  company: 'Martian Forge Company',
  loading: 'Loading…',
  unsaved: 'Not saved: the browser has no room left. Save the project to a file.',
  mm: 'mm',
  cancel: 'Cancel',
  ok: 'OK',
  delete: 'Delete',
  close: 'Close',
  theme: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' },
  language: { label: 'Language' },
  settings: {
    title: 'Settings',
    description: 'What projects are built in, and how the app looks.',
    environment: 'Environment',
    project: 'This project',
    app: 'App',
  },
  /** The same project in 2D or 3D. */
  view: {
    label: '2D or 3D',
    to2d: 'Flat, from above (2D)',
    to3d: 'In space (3D)',
    container: 'Container',
    model: '3D model and land',
    skipped_one: '{{count}} container stands at an angle and is not shown: here they stand along X or Y.',
    skipped_other: '{{count}} containers stand at an angle and are not shown: here they stand along X or Y.',
  },
  nav: { mode: 'Mode', sections: 'Sections' },
  tools: {
    drawing: {
      name: '2D drawing',
      description: 'Dimensioned plans: shapes, containers and piles — then set the piles out on site with a tape.',
    },
    modeling: {
      name: '3D modeling',
      description: 'Build it in 3D from standard materials, stand it on your land, see if it holds — then order or print it.',
    },
    shop: { name: 'Shop', description: 'Parts for container sites.' },
  },
  modes: {
    design: 'Design',
    site: 'Site',
    fieldwork: 'Field work',
    catalog: 'Catalog',
    assembly: 'Assembly',
    order: 'Order',
    loads: 'Loads',
    heat: 'Heat',
    print: '3D print',
  },
  error: {
    title: 'This screen ran into a problem',
    description:
      'Your work is still saved on this device. Try again, or open another project from the top bar. The backup file has everything saved here.',
    retry: 'Try again',
    backup: 'Download a backup',
  },
  undo: 'Undo',
  redo: 'Redo',
  fitDrawing: 'Fit drawing',
} as const;
