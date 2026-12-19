import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'python_adk/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
