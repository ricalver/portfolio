export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      [
        'web',
        'web-phone',
        'sip-bridge',
        'voice',
        'deploy',
        'tests',
        'docs',
        'adr',
        'ci',
        'claude',
        'deps',
        'repo',
      ],
    ],
  },
};
