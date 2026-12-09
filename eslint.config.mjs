// ESLint cho mã giao diện (web/js). Chạy: eslint (CI: .github/workflows/test.yml, bước "Lint").
// Danh sách biến toàn cục của trình duyệt lấy từ Chromium thật (tools/lint/browser-globals.json)
// để không phụ thuộc gói npm "globals".
import fs from 'node:fs';

const names = JSON.parse(fs.readFileSync(new URL('./tools/lint/browser-globals.json', import.meta.url), 'utf8'));
const browser = Object.fromEntries(names.map((n) => [n, 'readonly']));

export default [
  { ignores: ['web/vendor/**', 'web/store/**', 'src-tauri/**', 'tests/**', 'tools/**', 'node_modules/**'] },
  {
    files: ['web/js/**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...browser, __TAURI__: 'readonly', __TAURI_INTERNALS__: 'readonly' } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-self-assign': 'error',
      'no-cond-assign': ['error', 'except-parens'],
      'no-const-assign': 'error',
      'no-dupe-class-members': 'error',
      'no-import-assign': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',
    },
  },
];
