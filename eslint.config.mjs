// ESLint cho mã giao diện (web/js). CI chạy: npm i --no-save --no-package-lock eslint@9 globals && npx eslint web/js
// Chỉ bật các luật bắt lỗi thật (biến chưa khai báo, mã không tới được, khoá trùng…) ở mức error — CI hỏng khi gặp;
// các luật kiểu dáng / nghi vấn để ở mức warn (chỉ báo, không làm hỏng CI).
import globals from 'globals';

export default [
  { ignores: ['web/vendor/**', 'src-tauri/**', 'tests/**', 'tools/**', 'node_modules/**'] },
  {
    files: ['web/js/**/*.js', 'web/js/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.worker, __TAURI__: 'readonly' },
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-undef': 'error', 'no-unreachable': 'error', 'no-dupe-keys': 'error', 'no-self-assign': 'error',
      'no-dupe-else-if': 'error', 'no-duplicate-case': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error',
      'use-isnan': 'error', 'valid-typeof': 'error', 'no-compare-neg-zero': 'error', 'no-loss-of-precision': 'error',
      'no-unsafe-optional-chaining': 'error', 'getter-return': 'error', 'no-setter-return': 'error', 'no-import-assign': 'error',
      'no-func-assign': 'error', 'no-shadow-restricted-names': 'error', 'no-constructor-return': 'error', 'no-useless-backreference': 'error',
      'no-unused-vars': 'warn', 'no-fallthrough': 'warn', 'no-cond-assign': 'warn', 'no-constant-condition': 'warn',
      'no-async-promise-executor': 'warn', 'array-callback-return': 'warn', 'no-self-compare': 'warn',
      'no-unmodified-loop-condition': 'warn', 'no-promise-executor-return': 'warn',
    },
  },
];
