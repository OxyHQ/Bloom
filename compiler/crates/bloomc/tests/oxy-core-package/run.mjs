// Run over `bloomc build <this dir> --out <out> --lib` from <out>: prints the 52 conformance lines.
import { conformance } from './Sources/Conformance/Conformance.js';
for (const line of await conformance()) console.log(line);
