/**
 * `Logger.setSink` (the standard library's Logger): an app's sink receives every line with its
 * level, subsystem, category and message, through the same runtime module the Logger writes to.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/LogSinks.bloom') as {
  sinkRun: () => readonly string[];
};

it('sends every line to the installed sink', () => {
  const info = jest.spyOn(console, 'info').mockImplementation(() => {});
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(m.sinkRun()).toEqual([
    'notice mention:auth signed in',
    'fault mention:auth impossible',
    'info print: plain',
  ]);
  // Nothing reached the console.
  expect(info).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  info.mockRestore();
  error.mockRestore();
});
