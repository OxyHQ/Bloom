// sweep — a screen turns behind a wave of colour: an optional transition an app chooses for one navigation (`push(route, transition:
// .sweep(from: .top))`), never a default and never a glass effect. Bloom's own change of screen is `morph.ts`; this one takes the whole
// screen for under two seconds, so it is for the one step that changes everything (signing in, paying, opening the product), not every link.
//
// Ported from Liquid Glass UI's `glass-sweep.ts` (https://github.com/bilalgursen/liquid-glass, MIT, Copyright (c) 2026 Bilal Abdullah
// Gürşen), which ports glimm's "Upgrade to Pro" band (glimm.dev, MIT, Noman Ijaz) and draws its front, wake and edges after the "Center"
// wave of libraries.dev/waves (Jakub Antalik; none of his code is in that band, and none is here). Its words, from its header:
//
//   · the band (FS in glimm's core/shader.ts): a Gaussian crest, exp(−d² × tight), whose ends trail its middle on a parabola, coloured by
//     a cosine palette read across a made-up slope of the crest, with a short wake and a faint halo; the demo's palette (cyan, blue,
//     indigo, purple);
//   · the reveal (playMaskedSweep): the View Transitions API holds a picture of the old page in front of the new one, the browser's own
//     cross-fade is turned off, and the old picture is cut to what is still ahead of the band, on a polygon that follows the band's front.
//     The band is a layer of the transition of its own, so it keeps being drawn. A press, a scroll or a key ends the transition at once,
//     and the press goes on to what was under it;
//   · four colours of your own (`colors`, deep, vivid, light, pale) make the band a front with a wake: a thin pale line at the front, the
//     brightest colour right behind it, a wake that deepens and thins out towards where it came from, a faint dark haze ahead, specks of
//     light in the wake, and on the edges (`edge`) a colour that arrives pale, turns vivid, deepens and goes;
//   · the transition ends as soon as the band's front has left the screen, so the new page takes presses as soon as it can.
//
// The shader, the polygon, the veil and every number of `SWEEP` are the reference's, to the digit. What is not here, and why:
//   · the reference's own look where WebGL2 is, the "wave" (glass-wave-model.ts, glass-wave-renderer.ts), and its lean (`leanPage` of
//     glass-gather.ts) both bend a picture of the page that the kit paints into a canvas, element by element (`drawDom`, its
//     dom-snapshot.ts): a second renderer of the whole page, taken again inside the frame the browser holds still. Bloom does not paint its
//     pages twice. What plays everywhere is the reference's band, which it plays itself wherever there is no WebGL2: the same `from`, the
//     same colours, the same reveal. With no lean there is no ripple out of the control and no `sink` either (both move the lean's picture),
//     and `pullPage`/`warmSweep` (a slide that leans the page as it is pulled) have nothing to lean;
//   · a navigation has no work to wait on: Bloom's screen is there as soon as the route is pushed. So the turn is asked for with no wait
//     (`gather: 0`, `hold: 0`) and `snap` as long as the reference's blow after one (`tune`, its own way to turn faster): the band comes up to
//     its strength at the edge it comes from for 175 ms, and the screen turns;
//   · the shader asks for high precision where the GPU has it: the reference's mediump is half floats on a phone, where a ring drew nothing
//     past 128 CSS px from where it opened (a distance in pixels, squared, passes 65504);
//   · the page's own view transition names are held off as the reference does (`data-sweep-unnamed`), but found by their inline style:
//     Bloom names only the toolbar's controls (`morph.ts`), inline, never in a stylesheet, so no element's style is read;
//   · `engine.drive` of the kit is a frame loop of this file's own (`drive`): it stops the frame after the turn is over.
// Nothing plays under reduced motion, without WebGL, on a hidden page or in a browser without view transitions: `sweepPage` returns false
// and the caller turns the screen as it always does (`morph`). Android and iOS accept the option and play their own push.

/** Where the band comes from: a side of the screen, or `center`, a ring that opens from the control that was pressed. */
export type SweepFrom = 'top' | 'bottom' | 'left' | 'right' | 'center';
const FROM: SweepFrom[] = ['top', 'bottom', 'left', 'right', 'center'];

/**
 * The turn, the reference's numbers (the lean's own are left out with it). Times in ms: `gather` is the least the work is given, `snap` how
 * long the blow takes once it is done, `release` how long the page takes to let go, `run` how long the band travels, `ramp` how long it takes
 * to come up to strength. `hold` and `strike` are how far in the page leans while it waits and once the work is done (here they only time the
 * blow, and the dusk), `beat` how long the blow waits once the work is done, and `peek` how far along its travel the band waits. The band:
 * `tight` is how narrow it is (higher is narrower), `curve` how far its ends trail its middle (a share of the screen's height), `alpha` its
 * strength at the crest, `brightness` its colour on a light page and `dim` on a dark one, `swell` the highlights on the crest. `palette` is
 * a + b × cos(2π(c × t + d)), a triplet each. `colors` is four colours of your own (hex) in place of the palette, read from the back of the
 * wake to its front: deep, vivid, light, pale; `null` keeps the palette. `edge` is how far in from the edges of the screen the band leaves its
 * colour where it has passed (CSS px; 0: none). `tones` is how far the colours run across the band's width and along it. `soft` is how wide
 * the old page runs into the new one under a band from a side, in half-widths of the band either side of its crest (0: cut along the
 * crest), and `dusk` how much the rest of the page darkens while it leans in (0 to 1). `wake` turns a band with `colors` into a front with a
 * wake, and is how long the wake is (CSS px; 0: a crest); `line` is how thick the pale line at the front is (CSS px) and `dots` how many
 * specks of light the wake carries (0 to 1). With a wake, `tones` is how uneven its length is, and `linger` how long the colour stays on an
 * edge: until the front is that many screens past it.
 */
/** Three numbers, one for each of red, green and blue. */
type Triplet = [number, number, number];

export const SWEEP = {
  from: 'top' as SweepFrom,
  colors: null as readonly string[] | null,
  edge: 0,
  tones: 1,
  soft: 0,
  dusk: 0,
  wake: 600,
  line: 30,
  dots: 0.5,
  linger: 0.5,
  gather: 1500,
  hold: 1.35,
  strike: 1.8,
  beat: 0,
  snap: 700,
  release: 1200,
  run: 1700,
  ramp: 140,
  peek: 0.08,
  tight: 15,
  curve: 0.4,
  alpha: 1.1,
  brightness: 1.8,
  dim: 1.8,
  swell: 0.3,
  palette: {
    a: [0.3868, 0.4775, 0.9051] as Triplet,
    b: [0.3987, 0.2431, 0.0931] as Triplet,
    c: [0.5, 0.5, 0.5] as Triplet,
    d: [0.4333, 0.0268, 0.7671] as Triplet,
  },
};

/**
 * The view transition's pictures, placed by hand: the browser's cross-fade is off, the old page stays in front of the new one (the sweep cuts
 * it to what is ahead of the band), and the band is a layer of its own that keeps being drawn. What a ring comes out from under
 * (`data-sweep-kept`, for as long as the turn lasts) is a layer over the band: as it is on the new page when it is still there, and as a
 * picture of what it was when it is not. The pictures stay up until the sweep ends the transition, and take no press. All of it holds only
 * while a sweep is on the screen (`html[data-sweep]`). Added to the page once, on the first sweep. (The reference's, without its lean.)
 */
export const SWEEP_CSS = `
html[data-sweep] { view-transition-name: root !important; }
html[data-sweep] [data-sweep-unnamed] { view-transition-name: none !important; }
html[data-sweep] [data-sweep-band] { view-transition-name: sweep-band !important; }
html[data-sweep] [data-sweep-kept] { view-transition-name: sweep-keep !important; }
@keyframes sweep-hold { from { opacity: 1; } to { opacity: 1; } }
html[data-sweep]::view-transition { pointer-events: none; }
html[data-sweep]::view-transition-group(*) { animation: sweep-hold 86400s linear both; }
html[data-sweep]::view-transition-image-pair(*) { isolation: auto; }
html[data-sweep]::view-transition-old(*),
html[data-sweep]::view-transition-new(*) { animation: none; mix-blend-mode: normal; opacity: 1; }
html[data-sweep]::view-transition-old(root) { z-index: 2; }
html[data-sweep]::view-transition-new(root) { z-index: 1; }
html[data-sweep]::view-transition-group(sweep-band) { z-index: 2147483646; }
html[data-sweep]::view-transition-group(sweep-keep) { z-index: 2147483647; }
html[data-sweep]::view-transition-old(sweep-band),
html[data-sweep]::view-transition-old(sweep-keep) { display: none; }
html[data-sweep]::view-transition-old(sweep-keep):only-child { display: block; }
`;

/** How long the new page may take to be there inside the transition (ms): the browser paints nothing while it waits. */
const FREEZE = 200;
/** What ends the transition at once: the page under it is wanted. */
const INPUT = ['pointerdown', 'wheel', 'keydown'] as const;

const VERTEX = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

// (No backticks in here, not even in a comment: this is a template string.)
// The reference's mediump precision is the GPU's half floats on a phone (a Pixel 10 Pro's): a distance in pixels squared passes
// 65504 past 256 px, so a ring was a disc of 128 CSS px round where it opened and drew nothing beyond. High precision where the GPU has it.
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2  uRes;
uniform float uTime;
uniform float uProgress;    // 0..1 along the travel
uniform float uAlpha;
uniform float uTight;
uniform vec2  uTravel;      // where the crest starts and ends, in screens from the side it leaves
uniform float uFrom;        // 0 top, 1 bottom, 2 left, 3 right, 4 a ring from uOrigin
uniform vec2  uOrigin;      // where the ring opens, in pixels from the top left corner
uniform float uEdge;        // how far in from the edges its colour is left, in pixels (0: none)
uniform float uWake;        // how long the wake behind the front is, in pixels (0: a crest)
uniform float uLine;        // how thick the pale line at the front is, in pixels
uniform float uDots;        // how many specks of light the wake carries, 0..1
uniform float uDpr;
uniform float uLinger;      // how far past an edge the front is when its colour has gone, in screens
uniform vec4  uUnder;       // what a ring comes out from under: its centre and half size, in pixels (no size: nothing)
uniform float uUnderR;      // its corner radius, in pixels
uniform float uUnderA;      // 0..1, how much of it is still kept clear of the band
uniform float uDusk;        // 0..1, how much the page away from uOrigin darkens (while it leans in)
uniform float uTones;       // how far the colours run across the band and along it
uniform float uStops;       // 1: four colours of its own, 0: the palette
uniform vec3  uC0;
uniform vec3  uC1;
uniform vec3  uC2;
uniform vec3  uC3;
uniform float uHue;
uniform float uBrightness;
uniform float uSwell;
uniform float uCurve;       // how far the ends trail the middle, in screen heights
uniform float uCenter;      // where the curve centres, 0..1 across
uniform vec3  uPalA;
uniform vec3  uPalB;
uniform vec3  uPalC;
uniform vec3  uPalD;

#define PI 3.14159265359

vec3 pal(float t) {
  if (uStops < 0.5) return uPalA + uPalB * cos(2.0 * PI * (uPalC * t + uPalD));
  // Four colours in a ring, each run into the next.
  float f = fract(t) * 4.0;
  float k = smoothstep(0.0, 1.0, fract(f));
  if (f < 1.0) return mix(uC0, uC1, k);
  if (f < 2.0) return mix(uC1, uC2, k);
  if (f < 3.0) return mix(uC2, uC3, k);
  return mix(uC3, uC0, k);
}

// The page under the band darkens a little while it leans in, least at the point it leans towards.
vec4 dusked(vec4 c) {
  if (uDusk <= 0.0) return c;
  vec2 at = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float near = exp(-distance(at, uOrigin) / (0.45 * min(uRes.x, uRes.y)));
  return vec4(c.rgb, c.a + (1.0 - c.a) * uDusk * (1.0 - near));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 s = vec2(uv.x, 1.0 - uv.y);   // from the top left corner
  // What a ring comes out from under is left clear: the band is drawn around it, not over it.
  float clear = 1.0;
  if (uUnder.z > 0.0) {
    vec2 q = abs(s * uRes - uUnder.xy) - uUnder.zw + uUnderR;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uUnderR;
    clear = mix(1.0, smoothstep(-0.5 * uDpr, 0.5 * uDpr, edge), uUnderA);
  }
  float pos = uTravel.x + uProgress * (uTravel.y - uTravel.x);
  float cross = s.x;
  float unit = uRes.y;   // what d is measured in, in pixels
  float d;
  if (uFrom > 3.5) {
    // A ring: how far out from where it opened, in screen heights.
    d = distance(s * uRes, uOrigin) / uRes.y - pos;
  } else {
    // A band: away from the side it leaves, down the screen from the top.
    bool sideways = uFrom > 1.5;
    float axis = sideways ? s.x : s.y;
    if (sideways) cross = s.y;
    if (mod(uFrom, 2.0) > 0.5) axis = 1.0 - axis;
    float shape = sideways ? uRes.x / uRes.y : uRes.y / uRes.x;
    if (sideways) unit = uRes.x;

    // The ends trail the middle on a parabola.
    float c = (cross - uCenter) / 0.5;
    float cc = clamp(c, -1.0, 1.0);
    d = axis - pos + uCurve * cc * cc;
    // Measured square to the band, not along its travel: its slanted ends would come out thinner.
    // Past the end of the curve (a band centred on something near a side of the screen runs
    // straight from there on) the measure is let go over a quarter of the screen, not at once:
    // the band would change its width along a line.
    float bend = 2.0 * uCurve * cc / 0.5 * (1.0 - smoothstep(1.0, 1.5, abs(c))) * shape;
    d /= sqrt(1.0 + bend * bend);
  }
  if (uWake > 0.5 && uStops > 0.5) {
    // A front with a wake. From the front back: a pale line, the light colour, the vivid one,
    // then the deep one thinning out; ahead of it, a faint dark haze.
    float far = d * unit;
    vec2 at = s * uRes;
    float turn = uFrom > 3.5 ? atan(at.y - uOrigin.y, at.x - uOrigin.x) / (2.0 * PI) : cross;
    float uneven = 1.0 + uTones * (sin(turn * 2.0 * PI * 3.0 + uTime * 0.6) * 0.18 + sin(turn * 2.0 * PI * 7.0 - uTime * 0.4) * 0.08);
    float b = max(-far, 0.0) / (uWake * uneven);
    float a = max(far, 0.0) / (uWake * 0.3);
    vec3 wakeCol = b < 0.07 ? mix(uC3, uC2, b / 0.07) : b < 0.22 ? mix(uC2, uC1, (b - 0.07) / 0.15) : mix(uC1, uC0, clamp((b - 0.22) / 0.4, 0.0, 1.0));
    float wakeA = step(far, 0.0) * min(0.9 * exp(-b * 4.5) + 0.35 * (1.0 - smoothstep(0.35, 1.0, b)), 1.0);
    float hazeA = step(0.0, far) * 0.45 * exp(-a * a * 1.6);
    vec3 rgb = uC0 * 0.45 * hazeA + wakeCol * wakeA;
    float alpha = hazeA + wakeA;

    // Specks of light in the wake, each in a cell of its own, coming and going.
    vec2 cell = floor(at / (16.0 * uDpr));
    float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 spot = (cell + 0.2 + 0.6 * vec2(fract(h * 17.0), fract(h * 71.0))) * 16.0 * uDpr;
    float speck = step(1.0 - uDots * 0.35, h) * (1.0 - smoothstep(0.5 * uDpr, 1.5 * uDpr, distance(at, spot)));
    speck *= (0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0)) * step(far, 0.0) * (1.0 - smoothstep(0.1, 1.0, b));
    rgb = rgb * (1.0 - speck) + vec3(speck);
    alpha = alpha * (1.0 - speck) + speck;

    // The colour it leaves on the edges of the screen: pale as it arrives, then vivid, then deep, then gone.
    float behindIt = max(-d, 0.0);
    float inset = min(min(at.x, uRes.x - at.x), min(at.y, uRes.y - at.y)) / max(uEdge, 1.0);
    float age = clamp(behindIt / uLinger, 0.0, 1.0);
    vec3 rimCol = age < 0.12 ? mix(uC3, uC2, age / 0.12) : age < 0.4 ? mix(uC2, uC1, (age - 0.12) / 0.28) : mix(uC1, uC0, (age - 0.4) / 0.6);
    rimCol = mix(rimCol, uC0, clamp(inset * 0.6, 0.0, 1.0));
    float rimA = exp(-inset * inset) * smoothstep(0.0, 0.04, behindIt) * (1.0 - smoothstep(0.55, 1.0, age)) * step(0.5, uEdge);
    rgb = rgb * (1.0 - rimA) + rimCol * rimA;
    alpha = alpha * (1.0 - rimA) + rimA;

    // The line at the front, over all of it.
    float line = 0.85 * exp(-far * far / (uLine * uLine));
    rgb = rgb * (1.0 - line) + mix(uC3, vec3(1.0), 0.6) * line;
    alpha = alpha * (1.0 - line) + line;

    float k = min(uAlpha, 1.0);
    gl_FragColor = dusked(vec4(rgb * uBrightness * k, alpha * k) * clear);
    return;
  }

  float band = exp(-d * d * uTight);

  // The slope of the crest, as if it stood up from the page: the colours turn with it.
  float slope = -2.0 * d * uTight * band;
  vec3 N = normalize(vec3(0.0, -slope * 0.18, 1.0));

  // A short, faint wake behind the crest, and a halo while it is mid-screen.
  float behind = max(-d, 0.0);
  float trail = smoothstep(0.0, 0.08, behind) * (1.0 - smoothstep(0.12, 0.65, behind)) * 0.10;
  float halo = exp(-d * d * 2.5) * 0.05 * 4.0 * uProgress * (1.0 - uProgress);
  // The colour it leaves on the edges of the screen, where it has passed.
  vec2 px = s * uRes;
  float inset = min(min(px.x, uRes.x - px.x), min(px.y, uRes.y - px.y)) / max(uEdge, 1.0);
  float rim = exp(-inset * inset) * smoothstep(0.0, 0.12, behind) * step(0.5, uEdge);
  float intensity = clamp(max(band, trail) + halo * (1.0 - band) + rim, 0.0, 1.0);

  float ripple = sin(cross * 12.0 + uv.y * 3.0 + uTime * 0.40) * 0.015;
  float t = N.y * 0.08 + uv.y * 0.90 + cross * 0.16 + ripple + uHue + uTime * 0.04;
  // Several tones at once: the colours run across the band, front to back, and drift along it.
  float along = uFrom > 3.5 ? atan(s.y * uRes.y - uOrigin.y, s.x * uRes.x - uOrigin.x) / (2.0 * PI) : cross;
  t += uTones * (d * 2.4 + sin(along * 2.0 * PI * 2.0 + uTime * 0.30) * 0.14 + sin(along * 2.0 * PI * 5.0 - uTime * 0.22) * 0.06);
  // Neighbouring hues run into one another instead of standing in lanes (less so with tones on: they would run into one).
  float near = mix(0.18, 0.05, clamp(uTones, 0.0, 1.0));
  vec3 col = (pal(t) * 0.50 + pal(t - near) * 0.25 + pal(t + near) * 0.25) * uBrightness;

  vec3 H = normalize(normalize(vec3(0.35, 0.55, 0.9)) + vec3(0.0, 0.0, 1.0));
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 80.0);

  // Weaker as it comes on and as it leaves the screen.
  float entry = mix(0.2, 1.0, 4.0 * uProgress * (1.0 - uProgress));
  float bodyA = intensity * uAlpha * entry;
  float high = band * uAlpha * entry * uSwell;
  vec3 emit = (col * fresnel * 0.55 + vec3(spec) * 1.1) * high;
  gl_FragColor = dusked(vec4(col * bodyA + emit, min(bodyA + (fresnel * 0.4 + spec * 0.9) * high, 1.0)) * clear);
}`;

/** The band's uniforms, by name. */
const UNIFORMS = [
  'uRes',
  'uTime',
  'uProgress',
  'uAlpha',
  'uTight',
  'uTravel',
  'uHue',
  'uBrightness',
  'uSwell',
  'uCurve',
  'uCenter',
  'uFrom',
  'uOrigin',
  'uEdge',
  'uWake',
  'uLine',
  'uDots',
  'uDpr',
  'uLinger',
  'uUnder',
  'uUnderR',
  'uUnderA',
  'uDusk',
  'uTones',
  'uStops',
  'uC0',
  'uC1',
  'uC2',
  'uC3',
  'uPalA',
  'uPalB',
  'uPalC',
  'uPalD',
] as const;

type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

type Band = {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  /** The program's uniforms once it is linked and in use, `null` while the GPU is still compiling it. */
  ready: () => Uniforms | null;
  hue: number;
  born: number;
};

let band: Band | null | undefined;

/** The one band of the page: its canvas, its context and its program, made on the first sweep. `null`: no WebGL. */
function bandOf(): Band | null {
  if (band !== undefined) return band;
  band = null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
  }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  // The GPU compiles the program while the page goes on (KHR_parallel_shader_compile): asking for it at once held the press for 94 ms on
  // a Pixel 10 Pro, the first time. The band is drawn from the first frame it is there; where the browser has no such thing, it is asked
  // for at once, as the reference does.
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as {
    COMPLETION_STATUS_KHR: number;
  } | null;
  let at: Uniforms | null = null;
  const ready = () => {
    if (at || band === null) return at;
    if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return null;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('[sweep] the band shader failed to compile', gl.getShaderInfoLog(fs));
      // (The turn that asked for it plays without its band; no other is asked for.)
      band = null;
      return null;
    }
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook.
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const attr = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
    const found = {} as Uniforms;
    for (const name of UNIFORMS) found[name] = gl.getUniformLocation(program, name);
    at = found;
    return at;
  };
  // Over the whole screen and over everything; it takes no press, and no glass pictures it.
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-glass-skip', '');
  canvas.setAttribute('data-sweep-band', '');
  canvas.style.cssText =
    'position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;margin:0';
  // A context the GPU took back is made again on the next sweep.
  canvas.addEventListener('webglcontextlost', () => {
    canvas.remove();
    band = undefined;
  });
  bringCss();
  const made: Band = { canvas, gl, ready, hue: Math.random() * 0.4, born: performance.now() };
  band = made;
  return made;
}

/** The sweep's own CSS, added to the page once. */
function bringCss() {
  if (document.querySelector('style[data-sweep-css]')) return;
  const css = document.createElement('style');
  css.setAttribute('data-sweep-css', '');
  css.textContent = SWEEP_CSS;
  document.head.appendChild(css);
}

/**
 * The page's own view transition names, held off while a sweep turns it, so that the page is one picture: the elements that carry a name
 * are marked, and the sweep's CSS takes the name off them; `marked` gathers them, the old page's and then the new one's, for `rename`. The
 * reference finds them by their computed style; Bloom names only its toolbars' controls, inline (`morph.ts`), so they are found by that.
 */
function unname(marked: Set<Element>) {
  for (const el of document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]')) {
    if (marked.has(el) || el.hasAttribute('data-sweep-band')) continue;
    const name = el.style.viewTransitionName;
    if (name && name !== 'none') {
      el.setAttribute('data-sweep-unnamed', '');
      marked.add(el);
    }
  }
}
function rename(marked: Set<Element>) {
  for (const el of marked) el.removeAttribute('data-sweep-unnamed');
  marked.clear();
}

/** The frames of a turn, one `step` a frame from the next one on, until it returns false (the kit's `engine.drive`). */
function drive(step: () => boolean) {
  const frame = () => {
    if (step()) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t * t * (3 - 2 * t);
/** A blow: fastest as it starts, slowing as it lands. */
const land = (t: number) => 1 - (1 - t) ** 3;
/** A hex colour as the shader takes it. */
const rgb = (hex: string) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16) || 0;
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
};
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** A press that ended the transition landed on its pictures: it is handed on to what was under it. */
function handOn(press: PointerEvent) {
  const onClick = (event: MouseEvent) => {
    stop();
    if (event.target !== document.documentElement) return;
    const target = document.elementFromPoint(press.clientX, press.clientY);
    if (!(target instanceof HTMLElement) || target === document.documentElement) return;
    event.stopImmediatePropagation();
    target
      .closest<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')
      ?.focus({ preventScroll: true });
    target.click();
  };
  const timer = setTimeout(() => stop(), 1500);
  const stop = () => {
    clearTimeout(timer);
    removeEventListener('click', onClick, true);
  };
  addEventListener('click', onClick, true);
}

/**
 * A veil for the old page: clear behind the band's crest, whole ahead of it, and running from one to the other over `zone` either side of
 * the crest, along the band's own curve (its ends trail its middle by `lag`). It is a picture, laid over a layer of the view transition as
 * its mask and moved with the band: a mask can be soft, which a clip cannot. `length` is how long it is along the travel and `crest` where
 * the middle of the band's crest is in it (CSS px); it is as wide as the screen. Drawn small, and stretched: nothing in it is sharp. `null`
 * where it cannot be made. (Only with `soft` above 0.)
 */
function veilOf({
  zone,
  along,
  lag,
  center,
  sideways,
  far,
}: {
  zone: number;
  along: number;
  lag: number;
  center: number;
  sideways: boolean;
  far: boolean;
}) {
  /** CSS px to one of its own, along the travel, and how many it has across. */
  const coarse = 4;
  const across = 96;
  const crest = lag + zone;
  // (Past the ramp it is whole for a screen and a half: wherever the band is, it reaches the far side.)
  const rows = Math.ceil((crest + zone + 1.5 * along) / coarse);
  const length = rows * coarse;
  const canvas = document.createElement('canvas');
  canvas.width = sideways ? rows : across;
  canvas.height = sideways ? across : rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const picture = ctx.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < across; i++) {
    const cc = clamp(((i + 0.5) / across - center) / 0.5, -1, 1);
    const front = crest - lag * cc * cc;
    for (let j = 0; j < rows; j++) {
      const t = clamp(((j + 0.5) * coarse - front + zone) / (2 * zone));
      const row = far ? rows - 1 - j : j;
      picture.data[(sideways ? i * canvas.width + row : row * canvas.width + i) * 4 + 3] =
        Math.round(255 * t * t * (3 - 2 * t));
    }
  }
  ctx.putImageData(picture, 0, 0);
  const url = canvas.toDataURL('image/png');
  // Read once now, so that it is there when the transition asks for it (a mask that has not
  // been read yet hides its layer). Kept for as long as the turn has it.
  const read = new Image();
  read.src = url;
  read.decode?.().catch(() => {});
  return { url, length, crest, read };
}

let playing = false;

/** Whether a sweep can play here and now: not on a hidden page, not under reduced motion, and with view transitions. */
const canSweep = () =>
  typeof document !== 'undefined' &&
  !document.hidden &&
  typeof document.startViewTransition === 'function' &&
  !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Whether the page is dark: the band's colour is `dim` there, `brightness` on a light one. */
function dark(): boolean {
  const root = document.documentElement;
  const mode = root.getAttribute('data-theme') ?? root.getAttribute('data-bloom-theme-mode');
  if (mode === 'dark' || mode === 'light') return mode === 'dark';
  return !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export type SweepOptions = {
  /** What the band is aimed from: a point of the viewport, CSS px (a ring opens there; a band's middle is in line with it). */
  at: { x: number; y: number };
  /** The element that was pressed: it takes no second press until the turn is over. */
  keep?: Element;
  /**
   * What a ring (`from: 'center'`) comes out from under: the band is drawn around it, not over it, and it stays in front until the ring has
   * left it behind. Default: `keep`. `null`: nothing is kept clear of the ring.
   */
  under?: Element | null;
  /** Where the band comes from: a side of the screen, or `center`, a ring that opens from `at`. Default: `SWEEP.from`. */
  from?: SweepFrom;
  /** Four colours of your own (hex), from the back of the band's wake to its front (deep, vivid, light, pale); `null` is the palette. */
  colors?: readonly string[] | null;
  /** Numbers of `SWEEP` for this turn alone. `from` and `colors` above win over it. */
  tune?: Partial<typeof SWEEP>;
  /** What the page waits on: `SWEEP.gather` ms at the least, and the band leaves when it settles. */
  work: Promise<unknown>;
  /** Turns the page. It runs inside the view transition, so what it returns is waited for (200 ms at most). */
  change: () => unknown;
};

/**
 * Turns the page behind a band. `false` when nothing plays (reduced motion, no WebGL, no view transitions, a hidden page, or a sweep already
 * on the screen): `change` is not called then.
 */
export function sweepPage({
  at: point,
  keep,
  under = keep,
  tune,
  work,
  change,
  ...own
}: SweepOptions): boolean {
  /** The numbers of this turn: `SWEEP`'s, with what this call brings of its own. */
  const S = { ...SWEEP, ...tune };
  const from = own.from ?? S.from;
  const given = own.colors !== undefined ? own.colors : S.colors;
  const b = canSweep() && !playing ? bandOf() : null;
  if (!b) return false;
  playing = true;
  // What was pressed takes no second press until the turn is over. (It gets the focus back if it had it.)
  const pressed = keep instanceof HTMLElement ? keep : null;
  const focused = pressed?.contains(document.activeElement)
    ? (document.activeElement as HTMLElement)
    : null;
  if (pressed) pressed.inert = true;
  const { canvas, gl } = b;
  const root = document.documentElement;
  const W = innerWidth;
  const H = innerHeight;
  const dpr = Math.min(2, devicePixelRatio || 1);
  /** The work is done: the blow waits a beat (`SWEEP.beat`), for the success to show on what was pressed. */
  const after = () => (S.beat > 0 ? wait(S.beat) : undefined);

  // Where the band comes from. A band is measured along the side it crosses (top and bottom: the
  // screen's height, left and right: its width), a ring in screen heights out from the point.
  const colors = given?.length ? given : null;
  const ring = from === 'center';
  const sideways = from === 'left' || from === 'right';
  const far = from === 'bottom' || from === 'right';
  /** How long the band is still seen behind its crest: until its edge is under a hundredth. */
  const waked = S.wake > 0 && !!colors;
  // (With a wake it goes on until the colour on the last edge has gone: that colour ages by how far behind the front it is.)
  const linger = Math.max(0.2, S.linger);
  const tail = waked ? linger : Math.max(0.2, Math.sqrt(4.6 / S.tight));
  /** The farthest corner of the screen from the point, in screen heights. */
  const reach = Math.hypot(Math.max(point.x, W - point.x), Math.max(point.y, H - point.y)) / H;
  // The crest's travel: a band starts off the screen and goes on past the other side, its
  // trailing ends with it; a ring opens from nothing and goes on past the farthest corner.
  const travel = ring ? { start: 0, end: reach + tail } : { start: -0.2, end: 1 + tail + S.curve };
  const center = clamp(sideways ? point.y / H : point.x / W);
  /** A place of the screen, from how far across the band it is and how far along its travel. */
  const place = (across: number, along: number): [number, number] => {
    const a = far ? 1 - along : along;
    return sideways ? [a * W, across * H] : [across * W, a * H];
  };
  /** What is still ahead of the band at `k` of its travel, as a polygon of the screen (moved by dx, dy for a layer that is not at its corner). */
  const ahead = (k: number, dx = 0, dy = 0) => {
    const pos = travel.start + (travel.end - travel.start) * k;
    const points: string[] = [];
    const add = (x: number, y: number) =>
      points.push(`${(x - dx).toFixed(1)}px ${(y - dy).toFixed(1)}px`);
    if (ring) {
      // The screen with a hole in it: its corners, then round the ring.
      const corners = [
        [-0.02, -0.02],
        [1.02, -0.02],
        [1.02, 1.02],
        [-0.02, 1.02],
        [-0.02, -0.02],
      ] as const;
      for (const [x, y] of corners) add(x * W, y * H);
      for (let i = 0; i <= 48; i++) {
        const turn = (i / 48) * Math.PI * 2;
        add(point.x + Math.cos(turn) * pos * H, point.y + Math.sin(turn) * pos * H);
      }
      return `polygon(evenodd, ${points.join(', ')})`;
    }
    for (let i = 0; i <= 32; i++) {
      const u = -0.02 + (1.04 * i) / 32;
      const cc = clamp((u - center) / 0.5, -1, 1);
      add(...place(u, pos - S.curve * cc * cc));
    }
    add(...place(1.02, pos + 3));
    add(...place(-0.02, pos + 3));
    return `polygon(${points.join(', ')})`;
  };
  /**
   * The old page runs into the new one under the band (`soft`): this far either side of the crest, in CSS px. glimm's own: 1.2 half-widths
   * of the band, a half-width being half the travel over the root of `tight`. A band from a side only: a ring cuts.
   */
  const along = sideways ? W : H;
  const zone = ring ? 0 : (Math.max(0, S.soft) * 0.5 * along) / Math.sqrt(S.tight);
  const veil =
    zone > 0 ? veilOf({ zone, along, lag: S.curve * along, center, sideways, far }) : null;
  /** The band's front has left the screen from here on: nothing of the old page is left. */
  const gone =
    ((ring ? reach : 1 + S.curve + zone / along) - travel.start) / (travel.end - travel.start);

  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  // As large as the window, scrollbars included (`100%` of a fixed box leaves a classic scrollbar
  // out): a band squeezed into less would stand a few pixels off everything measured on the page.
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  // A ring comes out from under what was pressed. That one is kept clear of the band until the
  // ring's front is well past it: from `passed[0]` to `passed[1]` of the travel, it goes.
  const over = ring && under ? under.getBoundingClientRect() : null;
  const farthest = over
    ? Math.max(
        Math.hypot(over.left - point.x, over.top - point.y),
        Math.hypot(over.right - point.x, over.top - point.y),
        Math.hypot(over.left - point.x, over.bottom - point.y),
        Math.hypot(over.right - point.x, over.bottom - point.y),
      )
    : 0;
  const passed = [
    (farthest + 24) / (travel.end * H),
    (farthest + 24) / (travel.end * H) + 0.3 / travel.end,
  ].map((v) => clamp(v, 0, 0.98)) as [number, number];
  const kept = (progress: number) =>
    1 - ease(clamp((progress - passed[0]) / Math.max(0.001, passed[1] - passed[0])));
  /** Where it is now: the page that comes may have it at another size (a button with another label). Gone, it is kept clear where it was. */
  const clear = (at: Uniforms) => {
    const box = under?.isConnected ? under.getBoundingClientRect() : null;
    if (!under || !box || box.width <= 0) return;
    const corner = Math.min(
      box.width / 2,
      box.height / 2,
      parseFloat(getComputedStyle(under).borderTopLeftRadius) || 0,
    );
    gl.uniform4f(
      at.uUnder,
      (box.left + box.width / 2) * dpr,
      (box.top + box.height / 2) * dpr,
      (box.width / 2) * dpr,
      (box.height / 2) * dpr,
    );
    gl.uniform1f(at.uUnderR, corner * dpr);
  };
  /** The band's uniforms, set once its program is there (the first frame it is, while the GPU compiles it the first time). */
  let at: Uniforms | null = null;
  const setUp = (found: Uniforms) => {
    at = found;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform1f(at.uTight, S.tight);
    gl.uniform2f(at.uTravel, travel.start, travel.end);
    gl.uniform1f(at.uHue, b.hue);
    gl.uniform1f(at.uBrightness, dark() ? S.dim : S.brightness);
    gl.uniform1f(at.uSwell, S.swell);
    gl.uniform1f(at.uCurve, S.curve);
    gl.uniform1f(at.uCenter, center);
    gl.uniform1f(at.uFrom, FROM.indexOf(from));
    gl.uniform2f(at.uOrigin, point.x * dpr, point.y * dpr);
    gl.uniform1f(at.uEdge, S.edge * dpr);
    gl.uniform1f(at.uTones, S.tones);
    gl.uniform1f(at.uWake, S.wake * dpr);
    gl.uniform1f(at.uLine, Math.max(0.5, S.line) * dpr);
    gl.uniform1f(at.uDots, S.dots);
    gl.uniform1f(at.uDpr, dpr);
    gl.uniform1f(at.uLinger, linger);
    gl.uniform4f(at.uUnder, 0, 0, 0, 0);
    if (over) clear(at);
    gl.uniform1f(at.uStops, colors ? 1 : 0);
    if (colors)
      for (let i = 0; i < 4; i++)
        gl.uniform3f(at[`uC${i}` as 'uC0'], ...rgb(colors[i % colors.length] ?? '#000'));
    const { a, b: pb, c, d } = S.palette;
    gl.uniform3f(at.uPalA, ...a);
    gl.uniform3f(at.uPalB, ...pb);
    gl.uniform3f(at.uPalC, ...c);
    gl.uniform3f(at.uPalD, ...d);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  document.body.appendChild(canvas);
  /** The band's uniforms once its program is there, set up the first time they are. */
  const drawable = (): Uniforms | null => {
    if (at) return at;
    const found = b.ready();
    if (found) setUp(found);
    return found;
  };
  drawable();

  /** The page goes all the way in while it waits (`hold` is no less than `strike`: glimm's `anticipate`): the band comes up to its strength with it. */
  const whole = S.hold >= S.strike;
  /** waiting: the work runs · snap: it is done, the blow lands · turn: the browser is swapping the pages · run: the band crosses. */
  let phase: 'waiting' | 'snap' | 'turn' | 'run' = 'waiting';
  const began = performance.now();
  let readyAt = 0;
  let snapFrom = 0;
  let runAt = 0;
  let rampFrom = 1;
  let breakFrom = 1;
  let now = { gather: 0, progress: 0, strength: 0 };

  let transition: ViewTransition | null = null;
  let clips: Animation[] = [];
  /** What carries a view transition name of its own, on either page (`unname`). */
  const unnamed = new Set<Element>();
  /** The old page goes: only the transition's cut kept the new page clear of it. */
  const leave = () => {
    transition?.skipTransition();
  };
  const release = (event: Event) => {
    leave();
    if (event instanceof PointerEvent && event.isPrimary && event.button === 0) handOn(event);
  };
  /** The transition is over: its pictures have gone, and the page is the page again. */
  const settle = () => {
    transition = null;
    for (const clip of clips) clip.cancel();
    clips = [];
    for (const type of INPUT) removeEventListener(type, release, true);
    root.removeAttribute('data-sweep');
    rename(unnamed);
    keep?.removeAttribute('data-sweep-kept');
  };
  const run = () => {
    runAt = performance.now();
    rampFrom = now.strength;
    breakFrom = now.gather;
    phase = 'run';
  };
  /** The pages are swapped inside a view transition, and the band runs once its pictures are up. */
  const turn = () => {
    phase = 'turn';
    unname(unnamed);
    root.setAttribute('data-sweep', '');
    // What a ring comes out from under is a layer of its own, over the band.
    if (over) keep?.setAttribute('data-sweep-kept', '');
    let changed: Promise<unknown> = Promise.resolve();
    let late = false;
    const vt = document.startViewTransition(async () => {
      changed = Promise.resolve().then(change);
      late = !(await Promise.race([
        changed.then(
          () => true,
          () => true,
        ),
        wait(FREEZE).then(() => false),
      ]));
      if (!late) unname(unnamed);
    });
    transition = vt;
    vt.finished.catch(() => {}).then(settle);
    vt.ready.then(
      () => {
        // A page that took too long is not waited for under a still picture: the band runs over it
        // once it is there, with no pictures to cut.
        if (late) {
          vt.skipTransition();
          changed
            .catch(() => {})
            .then(() => {
              leave();
              requestAnimationFrame(run);
            });
          return;
        }
        const clip = (pseudoElement: string, dx = 0, dy = 0) => {
          try {
            const animation = root.animate(
              { clipPath: [ahead(0, dx, dy), ahead(1, dx, dy)] },
              { duration: 1000, fill: 'both', easing: 'linear', pseudoElement },
            );
            animation.pause();
            clips.push(animation);
          } catch {}
        };
        /** The same, as a dissolve: the veil lies over the layer and travels with the band. */
        const fade = (pseudoElement: string, dx = 0, dy = 0) => {
          if (!veil) return false;
          try {
            // Where the veil's first row is along the travel (CSS px from the side the band leaves), and from that, where its corner is.
            const corner = (k: number) => {
              const a0 = (travel.start + (travel.end - travel.start) * k) * along - veil.crest;
              const from0 = far ? along - a0 - veil.length : a0;
              return sideways
                ? `${(from0 - dx).toFixed(1)}px ${-dy}px`
                : `${-dx}px ${(from0 - dy).toFixed(1)}px`;
            };
            const size = sideways ? `${veil.length}px ${H}px` : `${W}px ${veil.length}px`;
            const image = `url("${veil.url}")`;
            const animation = root.animate(
              {
                maskImage: [image, image],
                maskSize: [size, size],
                maskRepeat: ['no-repeat', 'no-repeat'],
                maskPosition: [corner(0), corner(1)],
              },
              { duration: 1000, fill: 'both', easing: 'linear', pseudoElement },
            );
            animation.pause();
            clips.push(animation);
            return true;
          } catch {
            return false;
          }
        };
        const cut = (pseudoElement: string, dx = 0, dy = 0) =>
          void (fade(pseudoElement, dx, dy) || clip(pseudoElement, dx, dy));
        cut('::view-transition-old(root)');
        // What the ring came out from under goes once the ring has left it behind (the picture
        // of it, that is: a new page that still has it shows it as it is).
        if (over) {
          try {
            const fade = root.animate(
              { opacity: [1, 1, 0, 0], offset: [0, passed[0], passed[1], 1] },
              {
                duration: 1000,
                fill: 'both',
                easing: 'linear',
                pseudoElement: '::view-transition-old(sweep-keep)',
              },
            );
            fade.pause();
            clips.push(fade);
          } catch {}
        }
        for (const type of INPUT) addEventListener(type, release, { capture: true, passive: true });
        run();
      },
      // No transition after all (the browser skipped it): the band still runs, over the new page.
      () =>
        changed
          .catch(() => {})
          .then(() => {
            leave();
            run();
          }),
    );
  };

  const finish = () => {
    transition?.skipTransition();
    canvas.remove();
    playing = false;
    if (pressed) {
      pressed.inert = false;
      if (focused?.isConnected && document.activeElement === document.body)
        focused.focus({ preventScroll: true });
    }
  };
  // (The page is given the time it takes to lean in, however soon the work is done.)
  Promise.all([work, wait(S.gather)])
    .then(after)
    .then(
      () => {
        readyAt = performance.now();
        snapFrom = now.gather;
        phase = 'snap';
      },
      // The work failed: nothing turns.
      finish,
    );

  drive(() => {
    if (!playing) return false;
    const time = performance.now();
    let { gather, progress, strength } = now;
    if (phase === 'waiting' || phase === 'snap') {
      // (Over the beat as well. A turn asked with no gather has waited as long as it is going to.)
      const pull = clamp((time - began) / Math.max(1, S.gather + S.beat));
      gather = Math.max(0, S.hold) * ease(pull) * pull;
      strength = (whole ? 1 : 0.55) * ease(pull);
      progress = S.peek * ease(pull);
      if (phase === 'snap') {
        // The blow: the rest of the way in to `strike`, in a share of `snap` (less from where the lean already is).
        const top = Math.max(S.strike, snapFrom);
        const length = top > 0 ? S.snap * (1 - snapFrom / top) : 0;
        const k = length > 0 ? clamp((time - readyAt) / length) : 1;
        gather = snapFrom + (top - snapFrom) * land(k);
        strength = Math.max(strength, ease(k));
        if (k >= 1) turn();
      }
    } else if (phase === 'run') {
      const since = time - runAt;
      const k = clamp(since / S.run);
      const go = Math.max(0, 1 - since / S.release) ** 2;
      gather = breakFrom * go;
      progress = S.peek + (1 - S.peek) * (1 - (1 - k) ** 2.4);
      // A crest fades all the way along; a front with a wake stays whole while it crosses, and goes at the end.
      strength =
        (waked ? 1 - ease(clamp((k - 0.7) / 0.3)) : (1 - k) ** 1.2) *
        (rampFrom + (1 - rampFrom) * ease(clamp(since / S.ramp)));
      for (const clip of clips) clip.currentTime = clamp(progress) * 1000;
      // Nothing of the old page is left on the screen: the transition ends.
      if (transition && progress >= gone) leave();
      if (k >= 1) {
        finish();
        return false;
      }
    }
    now = { gather, progress, strength };
    // (The GPU may still be compiling the band, the first time: the turn goes on, and the band is drawn from the frame it is there.)
    const u = drawable();
    if (!u) return true;
    gl.uniform1f(u.uTime, (time - b.born) / 1000);
    gl.uniform1f(u.uProgress, progress);
    gl.uniform1f(u.uAlpha, clamp(strength * S.alpha, 0, 1.5));
    gl.uniform1f(u.uUnderA, phase === 'run' ? kept(progress) : 1);
    gl.uniform1f(u.uDusk, clamp(S.dusk) * clamp(gather));
    if (over) clear(u);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  });
  return true;
}

/**
 * What a sweep from a control is given (the reference's `sweepFrom`, without the lean's reach): the point the band is aimed from (for a band
 * from a side, the place on that side of the screen in line with the control, so the band's middle, the first of it to come, is in line with
 * it; for a ring, the control's middle, or the far end of a slider's track, where it ended), the control, which takes no second press, and
 * what a ring comes out from under. What is kept is the control, or the box around it marked `data-sweep-keep`. No control (a turn asked from
 * outside a press): the middle of the screen.
 */
export function sweepFrom(
  control: Element | null,
  from: SweepFrom = SWEEP.from,
): Pick<SweepOptions, 'at' | 'keep' | 'under' | 'from'> {
  const box = control?.getBoundingClientRect();
  const ended = from === 'center' && !!control?.matches('[role="slider"]');
  const middle = box
    ? {
        x: ended ? box.right - box.height / 2 : box.left + box.width / 2,
        y: box.top + box.height / 2,
      }
    : { x: innerWidth / 2, y: innerHeight / 2 };
  const at =
    from === 'top'
      ? { x: middle.x, y: 0 }
      : from === 'bottom'
        ? { x: middle.x, y: innerHeight }
        : from === 'left'
          ? { x: 0, y: middle.y }
          : from === 'right'
            ? { x: innerWidth, y: middle.y }
            : middle;
  return {
    at,
    keep: control ? (control.closest('[data-sweep-keep]') ?? control) : undefined,
    under: control,
    from,
  };
}

// ── Bloom's navigation ──────────────────────────────────────────────────────

/** Where a Bloom `.sweep(from:)` comes from (`SweepEdge`): `leading`/`trailing` are the sides the writing starts and ends on. */
export type SweepEdge = 'top' | 'bottom' | 'leading' | 'trailing' | 'center';

/** `NavigationTransition` of a `.bloom` file, as it reaches the page: `.automatic` (Bloom's own change of screen) or `.sweep(from:)`. */
export interface NavigationTransitionValue {
  readonly kind?: string;
  readonly from?: SweepEdge | string;
}

/** A side of the writing as a side of the screen. */
function edgeOf(edge: string | undefined): SweepFrom {
  if (edge === 'leading' || edge === 'trailing') {
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    return (edge === 'leading') !== rtl ? 'left' : 'right';
  }
  return edge === 'bottom' || edge === 'center' ? edge : 'top';
}

/**
 * The blow a turn lands with once its work is done, as long as the reference's: from where its wait leaves the page (`hold`) to `strike`, a
 * share of `snap` (175 ms). A navigation waits on nothing (`gather: 0`, `hold: 0`: its blow starts from nothing, whether a frame came before
 * the work was done or not), so it is given that share as the whole of its `snap`.
 */
const BLOW = SWEEP.snap * (1 - SWEEP.hold / SWEEP.strike);

/**
 * A screen change behind a sweep: `apply` (what changes the screen in front) runs inside the sweep's view transition, from the control that
 * was pressed (`control`, read by the caller as the press is handled). A navigation has no work to wait on, so the turn is asked with no
 * gather (see the header). `false` when nothing plays: the caller applies the change as it always does, and `apply` has not run.
 */
export function sweepScreen(
  apply: () => void,
  transition: NavigationTransitionValue,
  control: Element | null,
): boolean {
  return sweepPage({
    ...sweepFrom(control?.isConnected ? control : null, edgeOf(transition.from)),
    tune: { gather: 0, hold: 0, snap: BLOW },
    work: Promise.resolve(),
    // A write schedules one flush in a microtask (`reactive.ts`): the turn waits for it, so the new screen has drawn when the browser looks.
    change: () => {
      apply();
      return new Promise<void>((done) => queueMicrotask(done));
    },
  });
}
