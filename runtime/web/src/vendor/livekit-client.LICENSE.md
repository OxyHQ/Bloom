# Third-party licence for the LiveKit client and its encryption worker

`livekit-group-worker.min.js` exports the source of `dist/livekit-client.e2ee.worker.js`
from the same `livekit-client@2.26.2` npm package as a string, without its trailing
source-map reference. The room loads this local worker on demand for encrypted media.
The same licence below applies to both files.

`livekit-client.min.js` is livekit-client 2.26.2's `dist/livekit-client.esm.mjs` (https://github.com/livekit/client-sdk-js), the
build Mention's web app ran its live rooms on, minified once by `bun build --minify --format esm` and otherwise unchanged. That
build already inlines its own dependencies (`@livekit/protocol`, `@livekit/mutex`, `events`, `jose`, `loglevel`, `machina`,
`sdp-transform`, `tslib`, `webrtc-adapter`, each under the MIT, BSD-3-Clause or Apache-2.0 licence its package states). It is not a
dependency. A live audio room or an encrypted group room loads it lazily. Its licence
follows.

```
Copyright LiveKit, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```
