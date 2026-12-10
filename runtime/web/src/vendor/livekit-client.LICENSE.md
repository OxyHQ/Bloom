# Third-party licence: `livekit-client.min.js`

`livekit-client.min.js` is livekit-client 2.26.2's `dist/livekit-client.esm.mjs` (https://github.com/livekit/client-sdk-js), the
build Mention's web app ran its live rooms on, minified once by `bun build --minify --format esm` and otherwise unchanged. That
build already inlines its own dependencies (`@livekit/protocol`, `@livekit/mutex`, `events`, `jose`, `loglevel`, `machina`,
`sdp-transform`, `tslib`, `webrtc-adapter`, each under the MIT, BSD-3-Clause or Apache-2.0 licence its package states). It is not a
dependency: `live-audio.ts` loads it lazily, only when a program joins a live audio room (`LiveAudioRoom.join`). Its licence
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
