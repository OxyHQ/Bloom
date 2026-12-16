# Third-party licence: `hls.min.js`

`hls.min.js` is hls.js 1.7.4's `dist/hls.min.mjs`, byte for byte (https://github.com/video-dev/hls.js). It is not a
dependency: `video-hls.ts` loads it lazily, only where a browser lacks HLS of its own and a video plays a `.m3u8` playlist. It is the
full build, not `hls.light.min.mjs`: the light build leaves out alternate audio (`EXT-X-MEDIA:TYPE=AUDIO` renditions with a playlist of
their own, its audio controllers are empty stubs), which the player's Audio menu needs; `video-hls.ts` turns the full build's subtitle
and caption controllers off. To update it, copy `dist/hls.min.mjs` of the new release over this file and `hls.min.d.ts` follows the
slice `video-hls.ts` uses. Its licence follows.

```
Copyright (c) 2017 Dailymotion (http://www.dailymotion.com)

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

src/remux/mp4-generator.js and src/demux/exp-golomb.ts implementation in this project
are derived from the HLS library for video.js (https://github.com/videojs/videojs-contrib-hls)

That work is also covered by the Apache 2 License, following copyright:
Copyright (c) 2013-2015 Brightcove


THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
