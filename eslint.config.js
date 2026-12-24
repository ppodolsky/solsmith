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
  { linterOptions: { reportUnusedDisableDirectives: 'error', reportUnusedInlineConfigs: 'error' } },
  {
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // the compiler asks about every element of a list (noUncheckedIndexedAccess): `!` is how a reader is told it is there
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/restrict-plus-operands': ['error', { allowNumberAndString: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/no-shadow': ['error', { allow: ['_'] }],
      // an empty text counts as none, which `||` says
      '@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: true }],
      'array-callback-return': 'error',
      'default-case-last': 'error',
      eqeqeq: ['error', 'smart'],
      'no-implicit-coercion': ['error', { boolean: false }],
      'no-param-reassign': 'error',
      'no-promise-executor-return': 'error',
      'no-self-compare': 'error',
      'no-unneeded-ternary': 'error',
      'no-unreachable-loop': 'error',
      'no-useless-return': 'error',
      'object-shorthand': 'error',
      'prefer-template': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    // tests look into raw files and make small stand-ins
    files: ['**/*.test.{ts,tsx}', 'apps/web/e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-shadow': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // in no project of the compiler: functions for Deno, and the settings of tools
    extends: [tseslint.configs.disableTypeChecked],
    files: ['supabase/**/*.ts', '*.ts'],
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/exhaustive-deps': 'error',
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // what was longer when this came is listed in eslint-suppressions.json, which may only get shorter
    files: ['packages/*/src/**/*.ts', 'apps/web/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      complexity: ['error', 20],
      'max-depth': ['error', 4],
      'max-lines-per-function': ['error', { max: 120, skipBlankLines: true, skipComments: true }],
      'max-params': ['error', 6],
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
