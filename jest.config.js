export default {
  testEnvironment: 'jest-environment-jsdom',
  transform: {},
  setupFilesAfterEnv: [],
  testMatch: [
    '**/?(*.)+(spec|test).[tj]s?(x)'
  ],
  // tests/ holds Playwright specs (*.integration.spec.js, *.regression.spec.js) -
  // they import from @playwright/test, not Jest, and must never be picked up here.
  // Matched by file name, not by '<rootDir>/tests/': on Windows that pattern
  // stops matching when the checkout path has a dot-folder in it (a git worktree
  // under .claude/), and Jest then tries to run the Playwright specs.
  testPathIgnorePatterns: [
    '/node_modules/',
    '\\.(integration|regression)\\.spec\\.js$'
  ],
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1'
  }
};
