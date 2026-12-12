/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  transform: {
    // The Markdown parsers' bundle (`markdown-parser.generated.js`) is an ES module.
    'markdown-parser\\.generated\\.js$': [
      'ts-jest',
      {
        tsconfig: { allowJs: true, module: 'commonjs', esModuleInterop: true, skipLibCheck: true },
        diagnostics: false,
      },
    ],
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          esModuleInterop: true,
          strict: true,
          noUncheckedIndexedAccess: true,
          skipLibCheck: true,
        },
        diagnostics: { ignoreCodes: ['TS151001'] },
      },
    ],
  },
  moduleFileExtensions: ['ts', 'js', 'json'],
  rootDir: __dirname,
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts'],
};
