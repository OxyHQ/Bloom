/**
 * The compiled TS of a `.bloom` module, readable by its host name (`<file>.bloom.ts`) while the
 * upstream transformer runs on it. The adapters hand Babel that name so its TypeScript preset
 * parses the module, and no such file is on disk: a Babel plugin that reads the file it
 * transforms (react-native-worklets builds a worklet's source map from `fs.readFileSync` of its
 * `filename`, in development) gets the compiled code instead of ENOENT. Only the exact host
 * names registered here are served; every other read is `fs`'s own.
 */
const fs = require('node:fs');

/** Host name → [its code, how many transforms of it are running]. */
const served = new Map();
let patched = false;

function patch() {
  if (patched) return;
  patched = true;
  const read = fs.readFileSync;
  fs.readFileSync = function readFileSync(file, options) {
    const hosted = typeof file === 'string' ? served.get(file) : undefined;
    if (hosted === undefined) return read.apply(this, arguments);
    const encoding = typeof options === 'string' ? options : options?.encoding;
    return encoding ? hosted[0] : Buffer.from(hosted[0], 'utf8');
  };
}

/** Serves `code` as `hostName` while `run` (sync, or a promise) runs, then stops. */
function withHostFile(hostName, code, run) {
  patch();
  const entry = served.get(hostName);
  if (entry) {
    entry[0] = code;
    entry[1] += 1;
  } else {
    served.set(hostName, [code, 1]);
  }
  const release = () => {
    const held = served.get(hostName);
    if (!held) return;
    held[1] -= 1;
    if (held[1] <= 0) served.delete(hostName);
  };
  let result;
  try {
    result = run();
  } catch (error) {
    release();
    throw error;
  }
  if (result && typeof result.then === 'function') {
    return result.then(
      (value) => {
        release();
        return value;
      },
      (error) => {
        release();
        throw error;
      },
    );
  }
  release();
  return result;
}

module.exports = { withHostFile };
