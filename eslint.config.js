import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const APP = ['react', 'react-*', 'zustand', '@/*'];
/** What each layer may know of the others: geometry ← physics ← norms ← framing. */
const LAYERS = {
  geometry: [],
  physics: ['geometry'],
  norms: ['geometry', 'physics'],
};

/**
 * Sizes of customary units, however they are rounded: inch, foot, yard, mile, their squares and cubes, pound,
 * pound-force, psi, psf, plf, mph, BTU/h, R and U, CFM, board foot, and one over each.
 */
const CUSTOMARY = [
  '25\\.4', '0?\\.0254', '0?\\.03937', '304\\.8', '0?\\.3048', '3\\.28[01]', '914\\.4', '0?\\.9144', '1609\\.3', '1\\.609', '0?\\.6213',
  '10\\.76', '0?\\.0929', '35\\.31', '0?\\.0283[12]', '0?\\.764[56]', '1\\.3079', '0?\\.00235[9]', '423\\.[78]',
  '0?\\.453[56]', '0?\\.4536', '2\\.204', '2\\.205', '28\\.35', '28\\.349', '1\\.488', '0?\\.67[12]9',
  '4\\.448', '4\\.45$', '0?\\.2248', '224\\.8', '6\\.89[45]', '6894', '0?\\.00689', '145\\.0[34]', '47\\.88', '0?\\.0478[78]', '0?\\.0479', '20\\.88', '14\\.59', '0?\\.01459',
  '0?\\.4470', '0?\\.447$', '2\\.23[67]', '3\\.412', '0?\\.293[01]', '1055', '5\\.678', '0?\\.1761', '1\\.6990', '0?\\.588[56]',
].join('|'); // prettier-ignore
const ONE_PLACE =
  'Everything is in SI units: take the size of a customary unit from @buildkit/geometry/units, and show it with useUnits().';

export default tseslint.config(
  { ignores: ['**/dist', '**/node_modules', 'legacy', '**/test-results', '**/playwright-report', 'apps/web/src/components/ui'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // domain packages stay framework-free
    files: ['packages/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: APP }],
    },
  },
  {
    files: ['packages/*/src/**/*.ts', 'apps/web/src/**/*.{ts,tsx}'],
    ignores: ['packages/geometry/src/units.ts', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          `Literal[raw=/^(${CUSTOMARY})/]`,
          'BinaryExpression[operator="/"][left.value=5][right.value=9]',
          'BinaryExpression[operator="/"][left.value=9][right.value=5]',
          'BinaryExpression[operator="+"][right.value=32] > BinaryExpression[operator=/[*]|[/]/]',
          'BinaryExpression[operator="-"][right.value=32]',
        ].map((selector) => ({ selector, message: ONE_PLACE })),
      ],
    },
  },
  ...Object.entries(LAYERS).map(([name, below]) => ({
    files: [`packages/${name}/src/**/*.ts`],
    rules: {
      'no-restricted-imports': ['error', { patterns: [...APP, '@buildkit/*', ...below.map((b) => `!@buildkit/${b}`)] }],
    },
  })),
);
