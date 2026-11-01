import neostandard from 'neostandard'
import globals from 'globals'
import { defineConfig } from 'eslint/config'

export default defineConfig([
  ...neostandard(),
  {
    languageOptions: {
      globals: {
        ...globals.browser,
      },
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules: {
      '@stylistic/max-len': ['error', { code: 120 }],
      '@stylistic/quotes': ['error', 'double', { 'avoidEscape': true }]
    },
  },
])
