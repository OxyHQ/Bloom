// The renderer of Bloom's glass on the web (`glass.ts`, ADR 0014): Liquid Glass UI's engine (`engine.ts`, MIT, © 2026 Bilal Abdullah
// Gürşen, https://github.com/bilalgursen/liquid-glass, NOTICE): one shared WebGL2 context that draws every glass island and copies each
// frame into the island's own 2D <canvas>. The shader (`FRAGMENT`) is theirs, copied whole and unchanged: the bevel's height field, the
// bend at the rim with its colours split, the blur that deepens towards the rim, the tint, the top reflection, the inner shading and its
// dark ring, the rim light and its fresnel, and what the rim mirrors of the page around it. So are the uniforms it is given and the
// numbers they carry (`draw`), the textures and how they are kept, and the frame loop that runs only while something changes.
//
// What Bloom leaves out, by its owner's rules: the drop shadow (glass casts none), the light of a press and the pointer's light (a press
// only scales the button a little), the light that leans to the cursor, the pull and the melting of buttons into one another, and every
// spring (nothing on the glass moves by itself, so there is nothing to step). Their uniforms stay in the shader and are given nothing.
//
// Cost (theirs): the loop runs only while a surface is dirty; at rest it stops completely. Off-screen surfaces are not drawn, and neither
// is a frame that would come out exactly as the one on the canvas: nothing is asked of the GPU for it. If WebGL2 is missing or the
// context is lost, every surface falls back to its CSS look.

export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

/** One frame of one glass shape. Lengths in CSS px; origin = the canvas's top-left. */
export type GlassLens = {
  /** Canvas position inside its positioned parent, and its size. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** CSS px per design unit (the shading is designed for a 120-unit-tall lens). */
  unit: number;
  /** Body centre and half size. */
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  radius: number;
  /** The radius of each corner where they differ: top left, top right, bottom right, bottom left (CSS px). */
  corners?: [number, number, number, number];
  /** Bevel width (design units). */
  bevel: number;
  /** Width of the band that bends the backdrop (design units), when it must not follow the bevel (square corners). */
  band?: number;
  /** 0 = flat liquid (no light), 1 = full glass lighting. */
  strength: number;
  color: Rgb;
  surface: Rgb;
  /** How much the rim thins towards the surface colour (tinted glass). */
  edgeClear: number;
  /** Textured lens: paints what lies beneath and bends it. */
  refraction?: {
    /** Return `false` when the picture came out exactly as the last time: it is not uploaded again. */
    paint: (back: CanvasRenderingContext2D) => boolean;
    refract: number;
    magnify: number;
    dispersion: number;
    blurCenter: number;
    blurEdge: number;
    /** 1 = frosted (flat `color`), 0 = perfectly clear. */
    frost: number;
    /** Frosted blur of the backdrop: a gaussian deviation in CSS px, like CSS `blur()`. 0 or omitted = sharp. */
    blur?: number;
  };
  /**
   * What the rim mirrors, while the glass is clear: the page around it (see MIRROR). `paint` draws it into a context whose origin is the
   * canvas's top-left, `reach` CSS px past the canvas on every side. `height` is the glass's own height at rest.
   */
  reflection?: { paint: (around: CanvasRenderingContext2D, reach: number) => void; height: number };
};

export type GlassView = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dirty: boolean;
  /** Set it (and wake the engine) when what lies behind the glass may have changed and the glass itself has not, as on scroll. */
  repaint?: boolean;
  /** Set it with `repaint` when the surroundings the rim mirrors may have changed too (the page has come to rest after a scroll). */
  remirror?: boolean;
  visible: boolean;
  /** The shape to draw, or null to clear. `refresh`: re-read sizes and colours. */
  lens: (refresh: boolean) => GlassLens | null;
  /** (Bloom) True while the page moves under the glass (a scroll): the surroundings are not pictured again until it rests. */
  busy?: () => boolean;
  /** The first frame reached the canvas. */
  drawn?: () => void;
  /** The GPU context is gone: return to the plain CSS look. */
  lost: () => void;
};

export type GlassEngine = {
  add: (view: GlassView) => void;
  remove: (view: GlassView) => void;
  /** Schedule a frame. */
  wake: () => void;
  /** Any CSS colour (oklch, var(), color-mix…) → 0..1 RGBA. */
  resolveColor: (css: string) => Rgba;
};

/**
 * What the rim mirrors of the page around the glass (theirs, unchanged). Each point of the rim looks outwards and takes the colour of
 * what it faces, where that differs from the surface the glass sits on. Only clear glass mirrors. These values are the look.
 */
export const MIRROR = {
  line: 1,
  band: 0.7,
  depth: 0.58,
  fall: 1,
  soft: 1,
  gain: 1.8,
  dim: 0.65,
  under: 0.08,
  underFull: 0.24,
  reach: 0.55,
  reachMin: 24,
  reachMax: 96,
  near: 0.25,
  mid: 0.35,
  far: 0.4,
  bounce: 0.6,
  tint: 1,
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
export const rgbCss = (c: Rgb) =>
  `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;

const isVisibleColor = (c: string) =>
  !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c);

/** The colour an element sits on: the first ancestor with a painted background. */
export function surfaceColorOf(el: Element | null): string {
  for (let a = el; a; a = a.parentElement) {
    const c = getComputedStyle(a).backgroundColor;
    if (isVisibleColor(c)) return c;
  }
  return getComputedStyle(document.documentElement).colorScheme.includes('dark')
    ? 'black'
    : 'white';
}

/** The lens is designed 120 units tall; every optic below is in those units. */
export const DESIGN_HEIGHT = 120;

const VERTEX = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf, uLightDir;
uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;
// The body's four corners, where they differ (GlassLens.corners): top left, top right, bottom
// right, bottom left. uCorners is their radius, uFieldCorners the radius the bend follows at each
// (as uRadius and uFieldRadius, which all four equal on every other glass).
uniform vec4 uCorners, uFieldCorners;
uniform vec3 uDrop;
// More droplets (GlassLens.droplets), four at most: centre, radius, bridge softness.
uniform vec4 uDrops[4];
uniform float uDropCount;
uniform vec4 uBlob;
uniform vec2 uBlobShape, uBlobNeck, uBlobFade;
uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;
uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;
uniform float uLightMix, uEdgeClear;
uniform vec3 uSurface, uColor, uBorder;
uniform float uBorderWidth, uBorderAlpha;
// An outline (GlassLens.outline): its colour and opacity, and its width.
uniform vec4 uOutline;
uniform float uOutlineWidth;
uniform sampler2D uBack, uFront;
uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;
uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;
uniform vec2 uRadial;
uniform vec4 uBezel;
uniform float uBezelShine;
uniform vec4 uGlow;
uniform vec2 uGlowHalo;
uniform float uGlowBlob;
uniform vec4 uLight;
uniform vec4 uBlobMat;
uniform vec4 uBlobLine;
uniform vec4 uBlobLook;
// The frost of large glass, worked out beforehand at a fraction of the size (FROST_PASS in the
// engine). uFrostPass.x: 0 = no such picture, the frost is worked out here as ever; 1 = this draw
// is that picture; 2 = this draw reads it. Then how many pixels one of its texels covers each
// way, and 1 / (that x the picture's size), to find a pixel in it.
uniform sampler2D uFrostPic;
uniform vec4 uFrostPass;
// How many halvings smaller the picture of the page was painted (BACK_SKIP in the engine): its
// mip levels are read that many lower.
uniform float uBackSkip;
uniform float uCssPx;
uniform sampler2D uAround;
uniform vec4 uAroundBox;
uniform float uAroundScale, uReach;
uniform vec4 uMirror, uSeen;
uniform vec2 uBounce;
uniform float uFall, uSoft;
uniform vec2 uUnder;
// The glass this one melts into (COHESION), up to four, in this glass's design units. uNear: centre
// (from the lens centre) and half size. uNearShape: corner radius, the radius its bend follows (as
// uFieldRadius), the bridge's softness, bevel. What the two share across the bridge: uNearTint
// (tint colour and how much of it covers clear glass, or the colour of tinted glass), uNearLine
// (rim line colour and opacity), uNearLook (bend, 1 = clear, rim line width, cursor light angle),
// uNearShade (shadow, its softness and offset, its design unit in this glass's), uNearMirror (as
// uMirror.z, uReach and uSoft, and how much it mirrors, × this glass's) and the light of a press,
// uNearGlow and uNearLight (as uGlow and uLight).
// uNearPair: 1 = that glass's canvas lies over this one's; how joined the two are (0 = apart, 1 =
// the bridge between them has some body: the light of a press on either fills both).
uniform float uNearCount;
uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];
uniform vec2 uNearPair[4];
// How far the light of a press runs into the glass it reaches before it has faded (× its half height).
uniform float uNearFade;
out vec4 outColor;

// design units -> texture uv (textures are uploaded flipped: top row at v = 1)
vec2 toUv(vec2 d) {
  vec2 q = d * uUnit;
  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));
}
vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// What surrounds the glass (GlassLens.reflection), at a point of the canvas in design units and
// blurred over spread. Where the picture is empty, or there is none, it is the surface colour.
vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// Frosted glass: the backdrop under a gaussian blur of deviation sigma (design units),
// gathered from 32 taps on a golden-angle spiral out to 2.5 deviations. Each tap reads a
// mip about as wide as the gap between taps, so the frost stays smooth while the backdrop moves.
vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}
// The sharp bend: the backdrop at p pushed by bend, its colours split slightly.
vec3 bent(vec2 p, vec2 bend, float split, float lod) {
  return vec3(
    backdrop(toUv(p + bend * (1.0 + split)), lod).r,
    backdrop(toUv(p + bend), lod).g,
    backdrop(toUv(p + bend * (1.0 - split)), lod).b);
}
float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// The body: a rounded box with a radius of its own in each corner. (The four distances agree
// where the quadrants meet: away from a corner, a rounded box does not depend on its radius.)
float bodyRect(vec2 p, vec4 r) {
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}
float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}
// The glass shape: a pill body, smoothly unioned with a separating droplet.
float bodyShape(vec2 p) {
  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    float k = max(uDrop.z, 1e-3);
    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);
    body = mix(d, body, h) - k * h * (1.0 - h);
  }
  // A row of droplets: each melts into the body and the droplets before it, so they leave as a chain.
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));
  }
  return body;
}
// ...and with the optional second box (uBlobShape.y = its bridge softness, 0 = none).
float blobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    // A peaked falloff: as the softness drops, the bridge thins into a thread before it breaks.
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  // On a small body the bridge belongs to the side that faces the second box: towards the far
  // edge the softness fades out (uBlobFade: how much, and how far in), or it raises a ridge there.
  if (uBlobFade.x > 0.0) {
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}
// The glass's own shape: the body, its droplet and its blob.
float selfShape(vec2 p) {
  float s = bodyShape(p);
  if (uBlobShape.y <= 0.0) return s;
  return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));
}
// A glass this one melts into (COHESION): a rounded box.
float nearBox(int i, vec2 p) {
  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);
}
// The shape: its own, melted into every glass within reach.
float shape(vec2 p) {
  float s = selfShape(p);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));
  }
  return s;
}
// What casts the drop shadow: the body alone once a blob has a glass of its own.
float caster(vec2 p) {
  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);
}
// The body with corners at least as round as the bend is deep (see uBand in main).
float field(vec2 p) {
  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);
  if (uBlobShape.y > 0.0) f = melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), f, blobSoft(p));
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));
  }
  return f;
}
// The reference darkens linear colour; on sRGB values the same factor is k^(1/2.2).
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}
// Radial bend (the SVG card's): towards the centre, strongest at the rim, fading over the
// half size. uRadial is the full bend per axis (design units); uEdgeBand / 0.35 = bendDepth.
float radialRatio(float d) {
  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);
}
// d = shape(q): the caller has it already.
vec2 radialBend(vec2 q, float d) {
  vec2 c = q - vec2(uBodyX, 0.0);
  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);
  return -c / max(length(c), 1e-4) * k * uRadial;
}
// Frost after the bend: every tap is bent on its own, and taps outside the glass are left
// out (the SVG filter saw nothing beyond the card), so the rim keeps its colour.
vec3 frostedRadial(vec2 q, float dq, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    vec2 t = q + r * vec2(cos(a), sin(a));
    // One shape per tap: it masks the tap and bends it.
    float dt = shape(t);
    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);
    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;
    total += w;
  }
  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);
}
// How much of the frost this deep in the glass is read from the picture (0 = worked out here).
// Within four of the picture's texels of the rim it is worked out in full: it changes too fast
// there for a smaller picture. The picture fades in over the inner half of that band.
float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}
vec3 frostPicture() {
  return texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb;
}

void main() {
  // The frost's own pass draws one texel for every uFrostPass.y pixels each way, and a little
  // past the rim, so that a pixel on the rim finds its neighbours in the picture.
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = shape(local);

  // Melted into other glass (COHESION), both canvases draw one body: each its own side of the line
  // where the two glasses are as near (side: how much nearer the nearest neighbour is here). What
  // the look depends on is shared across the bridge: a neighbour takes r / (1 + Σ r) of it, none
  // deep in this glass, half on that line, all of it deep in its own glass. Both canvases work out
  // the same values on the line, so it does not show. Without neighbours, each is this glass's own.
  float side = -1.0;
  float share = 1.0;
  float mine = dist;
  float nearTotal = 1.0;
  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float scale = 1.0;
  float bevel = uBevel;
  float refract = uRefract;
  float blurShift = uBlurShift;
  float shadowAmount = uShadow;
  float shadowSoft = uShadowSoft;
  float shadowOffset = uShadowOffset;
  float ny = local.y / uHalf.y;
  float nx = (local.x - uBodyX) / uHalf.x;
  float ly = local.y;
  vec2 lightDir = uLightDir;
  vec3 lineColor = uBorder;
  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;
  float lineWidth = uBorderWidth;
  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);
  float glowNear = 0.0;
  float lightNear = 0.0;
  float ownLight = 1.0;
  if (uNearCount > 0.0) {
    mine = selfShape(local);
    float nearest = 1e9;
    float sumScale = 1.0;
    float sumBevel = uBevel;
    float sumRefract = uRefract;
    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);
    vec3 sumPlace = vec3(ny, nx, ly);
    vec2 sumDir = uLightDir;
    vec3 sumLine = uBorder * lineAlpha;
    float sumAlpha = lineAlpha;
    float sumWidth = uBorderWidth * lineAlpha;
    vec3 sumMirror = mirrorShape;
    float apartAll = 0.0;
    float glowJoined = 0.0;
    float lightJoined = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float d = nearBox(i, local);
      nearD[i] = d;
      nearest = min(nearest, d);
      // How far this point has gone over to the neighbour: 0 to 1 across the bridge's softness.
      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);
      nearT[i] = t;
      float r = t / max(1.0 - t, 1e-4);
      nearTotal += r;
      vec4 n = uNear[i];
      sumScale += r * uNearShade[i].w;
      sumBevel += r * uNearShape[i].w;
      sumRefract += r * uNearLook[i].x;
      sumShadow += r * uNearShade[i].xyz;
      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);
      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));
      float a = uNearLine[i].w;
      sumLine += r * a * uNearLine[i].rgb;
      sumAlpha += r * a;
      sumWidth += r * a * uNearLook[i].z;
      sumMirror += r * uNearMirror[i].xyz;
      // The light of a press on either glass: shared like the rest while they are apart, and all of
      // it everywhere once they are joined, so it runs on through the whole body.
      // ...fading as it goes deeper into this glass from the line between them, as a reflection would.
      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));
      float apart = r * (1.0 - join);
      apartAll += apart;
      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);
      float glow = uNearGlow[i].w * exp(-dot(gd, gd));
      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);
      glowNear += apart * glow;
      lightNear += apart * light;
      glowJoined += join * glow;
      lightJoined += join * light;
    }
    side = mine - nearest;
    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);
    // Lengths built into the look (in design units) follow the shared design unit.
    scale = sumScale / nearTotal;
    bevel = sumBevel / nearTotal;
    refract = sumRefract / nearTotal;
    blurShift = uBlurShift + log2(max(scale, 1e-3));
    shadowAmount = sumShadow.x / nearTotal;
    shadowSoft = sumShadow.y / nearTotal;
    shadowOffset = sumShadow.z / nearTotal;
    ny = sumPlace.x / nearTotal;
    nx = sumPlace.y / nearTotal;
    ly = sumPlace.z / nearTotal;
    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);
    lineAlpha = sumAlpha / nearTotal;
    if (sumAlpha > 1e-4) {
      lineColor = sumLine / sumAlpha;
      lineWidth = sumWidth / sumAlpha;
    }
    mirrorShape = sumMirror / nearTotal;
    glowNear = glowNear / nearTotal + glowJoined;
    lightNear = lightNear / nearTotal + lightJoined;
    ownLight = 1.0 - apartAll / nearTotal;
  }

  // Drop shadow: tight + ambient, kept near the glass, faded before the canvas edge.
  float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;
  // (uShadowFlush: the shadow is whole from the edge on, with no lighter band between it and the glass.)
  float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);
  float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));
  float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));
  float border = min(min(px.x, px.y), min(uSize.x - px.x, uSize.y - px.y));
  float sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));

  // Glow (see below): its strength here. It stays inside the glass unless a halo is asked for
  // (uGlowHalo: 1 = around the body, 2 = around the blob; and how much).
  float glowAt = 0.0;
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    glowAt = uGlow.w * exp(-dot(gd, gd));
    if (uGlowHalo.x > 0.5) {
      // Past that edge it brightens the page the same way: the page's own colour at its
      // brightest, laid over just thick enough to lift the surface colour to L^(1 / (1 + halo)).
      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);
      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);
      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);
      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);
      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));
    }
  }

  // Outside the glass the shadow (and the halo) is the whole pixel: about half of every canvas
  // stops here, before the bevel, the bend and the light are worked out.
  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  // Past the line, the neighbour's own canvas draws the body: here only this glass's share of the
  // shadow the two cast together. Along the line the two canvases cross-fade over a few px: the
  // one beneath draws its glass a little past the line, and the one above fades in over it, so
  // what little the two pictures differ by (each blurs its own picture of the page) does not show
  // as a line. cover: how much of the glass this canvas draws here.
  float cover = 1.0;
  if (uNearCount > 0.0) {
    outsideCol *= share;
    float fade = 4.0 * uCssPx;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float s = mine - nearD[i];
      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);
      else cover *= smoothstep(fade, -fade, s);
    }
    if (cover <= 0.0 && !pre) {
      outColor = outsideCol * (1.0 - mask);
      return;
    }
  }
  if (mask <= 0.0 && !pre) {
    outColor = outsideCol;
    return;
  }

  // The lighting belongs to the body. A melted blob takes none of it (no reflection, inner
  // shading, rim light or caustic): its face stays flat, and the light fades out where it begins.
  float lit = 1.0;
  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));
  // A blob with a glass of its own: its tint, frost and bend take over where the light leaves.
  float own = (1.0 - lit) * uBlobLine.z;
  float frostCover = mix(uFrost, uBlobMat.x, own);
  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);
  float bendCurve = mix(uBendCurve, uBlobMat.z, own);
  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);

  // Surface normal from the bevel height field.
  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  vec3 glass;
  if (uTextured > 0.5 && uBezel.x > 0.0) {
    // Bezel bend (Glisse's optics, MIT). uBezel: the bevel's width, the pull at the very edge
    // (design units), the zoom, and how far apart the colours are read along the pull.
    // The way in from the rim turns smoothly round each corner: that of a shape whose corners
    // are at least as round as the bevel is wide (the field; see uFieldRadius).
    float fd = field(local);
    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
    float x = clamp(-dist / uBezel.x, 0.0, 1.0);
    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));
    vec2 middle = uCenter + vec2(uBodyX, 0.0);
    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;
    vec2 spread = way * pull * uBezel.w;
    // (Read apart by under a fifth of a device px, the colours are one reading.)
    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted: each colour gathers its own patch, where the weight of its readings lies.
      // (Deep in large glass it is read from the frost's own picture, as on every other bend.)
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) {
        vec3 here = split
          ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b)
          : frosted(base, frostBlur);
        frost = mix(here, frost, deep);
      }
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = frost;
    } else if (split) {
      // Seven readings along the bend: red weighted to the far end, blue to the near, green
      // between, each as soft as the readings are apart, so the colours run into each other.
      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);
      vec3 a = backdrop(toUv(base + spread), wide);
      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);
      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);
      vec3 d = backdrop(toUv(base), wide);
      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);
      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);
      vec3 k = backdrop(toUv(base - spread), wide);
      glass = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
        (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);
    } else {
      glass = backdrop(toUv(base), 0.0);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {
    // Radial bend, then frost: the old SVG card's rim.
    float ratio = radialRatio(dist);
    float sharpLod = max(uBlurShift, 0.0);
    if (uFrostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;
    } else {
      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5) {
    // Refraction: magnify the middle, bend inwards at the rim, split colours slightly.
    // A lens with square corners (uBand > 0) bends deeper than its corner radius. The
    // bend then follows a shape whose corners are at least that round: on the real
    // shape its direction would break along the diagonals. Mask and light keep the real shape.
    float bendEdge = edge;
    vec2 bendDir = dir;
    if (uBand > 0.0) {
      float fd = field(local);
      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);
    }
    vec2 magnified = local / (uMag * h + 1.0);
    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);
    float split = uDisp * 0.35 * (1.0 - own);
    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);
    vec2 at = uCenter + magnified;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted (inside the glass only: outside, nothing of it shows). The frost hides the
      // colour split, so one bent point is enough; uFrostMix lets the sharp bend show through.
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;
    } else {
      glass = bent(at, bend, split, lod);
    }
    // Vibrancy: what shows through, more (or less) saturated; a blob's own glass has its own.
    float vivid = mix(uSaturation, uBlobLook.w, own);
    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);
  } else {
    // Tinted glass: its own colour in the middle, thinning towards the rim.
    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);
  }

  // (The frost's own pass ends here: where there is no frost, its picture is empty.)
  if (pre) {
    outColor = vec4(0.0);
    return;
  }

  // Top reflection.
  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;
  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);
  glass *= topDim;
  vec3 seenThrough = glass;

  // Frosted resting state: a still lens is the flat highlight colour.
  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));
  // Melted into a neighbour (COHESION), the glass turns into that one's tint or colour across the
  // bridge. Clear glass beside tinted turns all the way by the line, for the tinted side cannot
  // draw what lies behind: that one keeps its own look, and the clear side meets it there.
  float mirrorShare = 1.0;
  if (uNearCount > 0.0) {
    vec3 sumLook = glass;
    float sumW = 1.0;
    float sumMirrors = 1.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      bool clearNear = uNearLook[i].y > 0.5;
      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));
      float w = t / max(1.0 - t, 1e-4);
      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;
      sumLook += w * look;
      sumW += w;
      sumMirrors += w * uNearMirror[i].w;
    }
    glass = sumLook / sumW;
    // What it mirrors is shared the same way: towards tinted glass, which mirrors nothing, it fades
    // out. Each canvas mirrors its own picture of the surroundings, so the mirror fades out across
    // the bridge too, to nothing on the line: the middle of one body mirrors nothing anyway.
    mirrorShare = sumMirrors / sumW;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);
    }
  }

  // Inner shading: just inside the rim, a wide band on the left, a deep ring.
  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = uInner * lit;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  // Rim light + fresnel; leans a little towards the cursor when there is one.
  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float lean = uLightMix * 0.4;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  float back = mix(left, away, lean);
  // What this point of the glass mirrors. The bevel is a curved mirror: its very edge looks far
  // out, the way the rim faces there, and the look shortens with depth, down to nothing at the
  // band's inner end (uMirror.z). So a neighbour's picture is squeezed into the rim, deepest
  // where it is nearest and thinner as the rim turns away from it: a crescent on a round glass,
  // on a pill a band that tapers round the ends. Each point gathers a soft patch of the
  // surroundings (uSoft wide) at three places along its look, so the picture has no hard edge.
  // What the glass lies on is gathered the same way on the rim's inner side, as far in as the
  // look goes out (no further than the glass's shorter half): the mirror shows what differs from
  // that, so a picture the glass lies on is not taken for a neighbour. It counts once it differs
  // from the page's surface by more than a neighbour's colour can reach in through those soft
  // patches (uUnder: from where, and where in full): on a plain page it is the surface itself.
  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);
  float look = mirrorShape.y * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;
  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;
  float inside = min(uHalf.x, uHalf.y);
  vec3 seen = vec3(0.0);
  vec3 under = mirrors ? vec3(0.0) : uSurface;
  for (int i = 0; i < 3; i++) {
    float ahead = look * (0.4 + 0.3 * float(i));
    vec2 at = rimAt + dir * ahead;
    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];
    if (mirrors) {
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];
    }
  }
  vec3 lies = abs(under - uSurface);
  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
  // The light is white where it lands; the far side and the bottom are lit by what bounces back
  // from the surroundings, and take their colour (white from anything dark or grey).
  float seenMax = max(max(seen.r, seen.g), seen.b);
  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);
  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);
  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);
  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;

  // Reflection: the rim mirrors what differs from what the glass lies on (the page's surface, or
  // the picture under it). A neighbour of another colour shows on the rim that faces it; a darker
  // one dims it a little. What lies under the glass itself shows through it and is mirrored
  // nowhere: the tint covers the glass to its edge.
  // (uMirror: on the line, in the band inside it, that band's depth, the dimming. uSeen.w: the gain.)
  // much: how far what is seen differs from what is under; hue: that difference at full strength.
  vec3 differs = (seen - under) * uSeen.w;
  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
  vec3 hue = differs / max(much, 1e-4);
  much = min(much, 1.0);
  // On the rim it is the rim light's own line, no thicker; the band begins inside that line.
  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);
  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;
  // What it lacks of the colour under the glass is taken out of the glass; then the glass is
  // lifted towards the neighbour's colour: dark glass mirrors it on any page.
  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;
  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;

  // Glow: light let in at one point, fading smoothly with distance. It brightens whatever glass
  // is near, evenly from the middle to the rim, a melted blob included (the halo is above),
  // unless the light is kept to the body (uGlowBlob: how much of it the blob takes).
  // Melted, the light of a press on a neighbour runs on into this side of the bridge.
  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);
  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;
  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;

  // Pointer light (LIGHT): white laid over the glass, strongest where the press landed and falling
  // off evenly to nothing at its radius. (uLight: its centre, its radius, how white.)
  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
  if (uNearCount > 0.0) white = white * ownLight + lightNear;
  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));

  // Caustic: warm light gathering inside the bottom edge.
  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;

  // Bordered body (outline buttons): a flat line just inside the edge.
  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);
  // An outline on the very edge, over that line: what is left of the line shows just inside it.
  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);
  // The light on a bezel's rim (Glisse's, as iOS draws it): a line brightest at the very edge
  // and gone 1.22px in, slightly bowed. A light from the upper left lights the left side and the
  // top, its echo the right side and the bottom; it fades out over the corners between and is a
  // little wider on the two it faces.
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
  }
  // ...and the line of a blob with its own glass, in its own shade.
  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);
  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);
  // Front layer (selected labels) sits on the frosted pill and fades as the lens clears.
  vec4 fg = texture(uFront, gl_FragCoord.xy / uSize) * mask * cover * uFrost * step(0.5, uTextured);
  outColor = fg + col * (1.0 - fg.a);
}
`;

function createEngine(): GlassEngine | null {
  const glCanvas = document.createElement('canvas');
  const gl = glCanvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  // A shader's own status is asked for only when linking fails: every such question waits for the GPU.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    for (const s of [vs, fs])
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        console.warn('[bloom glass] shader failed to compile', gl.getShaderInfoLog(s));
    return null;
  }
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook.
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

  const layer = () => {
    const canvas = document.createElement('canvas');
    return { canvas, ctx: canvas.getContext('2d') };
  };
  const filters = (mipmapped: boolean) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
  };
  const texture = (mipmapped: boolean) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    filters(mipmapped);
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  };
  /** A picture on the GPU, and the size its storage was made for (0 = none yet). */
  type Picture = { tex: WebGLTexture | null; w: number; h: number };
  /**
   * Puts a canvas into a picture, on the texture unit that is active. Its storage is made once for a size (with every mip level) and a
   * canvas of that size is then written into it in place: asking for a new image on every upload makes the GPU give it new storage.
   */
  const upload = (to: Picture, from: HTMLCanvasElement, mipmapped: boolean) => {
    const w = from.width;
    const h = from.height;
    if (!to.tex || to.w !== w || to.h !== h) {
      if (to.tex) gl.deleteTexture(to.tex);
      to.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, to.tex);
      filters(mipmapped);
      gl.texStorage2D(
        gl.TEXTURE_2D,
        mipmapped ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1,
        gl.RGBA8,
        w,
        h,
      );
      to.w = w;
      to.h = h;
    } else gl.bindTexture(gl.TEXTURE_2D, to.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, from);
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
  };
  // The page's picture is painted into a canvas kept per size, for the sizes last drawn: one canvas sized to every view in turn was
  // given a new backing store for each of them, on every frame.
  type Layer = ReturnType<typeof layer>;
  const LAYER_SIZES = 12;
  const layersOf = new Map<string, { back: Layer; used: number }>();
  let layerUse = 0;
  const layerFor = (w: number, h: number): Layer => {
    const key = `${w}x${h}`;
    let l = layersOf.get(key);
    if (!l) {
      if (layersOf.size >= LAYER_SIZES) {
        // The size drawn longest ago gives its canvas back.
        let oldest = '';
        let least = Number.POSITIVE_INFINITY;
        for (const [k, o] of layersOf)
          if (o.used < least) {
            oldest = k;
            least = o.used;
          }
        const gone = layersOf.get(oldest);
        if (gone) gone.back.canvas.width = gone.back.canvas.height = 0;
        layersOf.delete(oldest);
      }
      const back = layer();
      back.canvas.width = w;
      back.canvas.height = h;
      l = { back, used: 0 };
      layersOf.set(key, l);
    }
    l.used = ++layerUse;
    return l.back;
  };
  type Painted = { back: Picture; w: number; h: number; at: number };
  const painted = new Map<GlassView, Painted>();
  // A small canvas for what surrounds a lens (its reflection), and each view's own texture of it.
  const around = layer();
  if (!around.ctx) return null;
  type Mirrored = {
    pic: Picture;
    w: number;
    h: number;
    at: number;
    left: number;
    top: number;
    reach: number;
    due: boolean;
    timer: number;
  };
  const mirrored = new Map<GlassView, Mirrored>();
  /** Texels per CSS px of that picture: it is only ever seen blurred. */
  const AROUND_SCALE = 0.5;
  /** It is taken again this often, at most (ms). */
  const AROUND_EVERY = 400;
  // What a lens without layers samples (and ignores): a texture unit is never left empty.
  const blank = { back: texture(true), front: texture(false) };
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, blank.front);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, blank.front);
  gl.activeTexture(gl.TEXTURE0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.uniform1i(gl.getUniformLocation(program, 'uBack'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uFront'), 1);
  gl.uniform1i(gl.getUniformLocation(program, 'uAround'), 2);
  gl.uniform1i(gl.getUniformLocation(program, 'uFrostPic'), 3);
  gl.uniform4f(gl.getUniformLocation(program, 'uFrostPass'), 0, 1, 0, 0);
  const locations = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name) ?? null;
  };
  // Every uniform of a frame goes through `set`, which keeps the values: a view whose frame would come out exactly as the one already on
  // its canvas is not drawn again. A frame that is drawn sends only those that differ from what the program already holds.
  const sent: number[] = [];
  const names: string[] = [];
  const sizes: number[] = [];
  const set = (name: string, a: number, b?: number, c?: number, d?: number) => {
    names.push(name);
    sizes.push(b === undefined ? 1 : c === undefined ? 2 : d === undefined ? 3 : 4);
    sent.push(a, b ?? 0, c ?? 0, d ?? 0);
  };
  const held = new Map<string, [number, number, number, number]>();
  const send = () => {
    for (let i = 0; i < names.length; i++) {
      const at = i * 4;
      const a = sent[at] ?? 0;
      const b = sent[at + 1] ?? 0;
      const c = sent[at + 2] ?? 0;
      const d = sent[at + 3] ?? 0;
      const name = names[i] ?? '';
      let h = held.get(name);
      if (h && h[0] === a && h[1] === b && h[2] === c && h[3] === d) continue;
      if (!h) {
        h = [a, b, c, d];
        held.set(name, h);
      } else {
        h[0] = a;
        h[1] = b;
        h[2] = c;
        h[3] = d;
      }
      const to = u(name);
      if (sizes[i] === 1) gl.uniform1f(to, a);
      else if (sizes[i] === 2) gl.uniform2f(to, a, b);
      else if (sizes[i] === 3) gl.uniform3f(to, a, b, c);
      else gl.uniform4f(to, a, b, c, d);
    }
  };
  /** What a view's canvas shows now: its uniforms (empty = nothing usable) and its CSS box. */
  const shown = new WeakMap<GlassView, { sent: number[]; box: string }>();

  const views = new Set<GlassView>();
  let dead = false;

  // Colour resolving: paint any CSS colour into a 1×1 canvas and read it back.
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = probeCanvas.height = 1;
  const probe = probeCanvas.getContext('2d', { willReadFrequently: true });
  // A colour that means the same on every page and in every theme is resolved once.
  const ABSOLUTE =
    /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|black|white|transparent)$/i;
  const resolved = new Map<string, Rgba>();
  const resolveColor = (css: string): Rgba => {
    if (!probe) return [1, 1, 1, 1];
    const fixed = ABSOLUTE.test(css) && !/currentcolor/i.test(css);
    const known = fixed ? resolved.get(css) : undefined;
    if (known) return [known[0], known[1], known[2], known[3]];
    const span = document.createElement('span');
    span.style.color = css;
    span.setAttribute('data-bl-glass-probe', '');
    // Measured on <body>, never inside a host whose children are observed.
    document.body.appendChild(span);
    const computed = getComputedStyle(span).color;
    span.remove();
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = computed;
    probe.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = probe.getImageData(0, 0, 1, 1).data;
    if (fixed) {
      if (resolved.size > 400) resolved.clear();
      resolved.set(css, [r / 255, g / 255, b / 255, a / 255]);
    }
    return [r / 255, g / 255, b / 255, a / 255];
  };

  /**
   * Where a frame of the glass is anything but empty, in device px of its canvas (the top row first): the body, a few px around it.
   * Null: all of the canvas, or most of it anyway. (Theirs, `shownOf`, with no shadow: Bloom's glass casts none.)
   */
  const SHOWN = { pad: 3, most: 0.85 };
  const shownOf = (m: GlassLens, dpr: number, devW: number, devH: number) => {
    const unit = m.unit;
    const hx = Math.max(m.hx / unit, 0.5);
    const hy = Math.max(m.hy / unit, 0.5);
    const k = unit * dpr;
    const cx = m.cx / unit;
    const cy = m.cy / unit;
    const x0 = Math.max(0, Math.floor((cx - hx) * k) - SHOWN.pad);
    const x1 = Math.min(devW, Math.ceil((cx + hx) * k) + SHOWN.pad);
    const y0 = Math.max(0, Math.floor((cy - hy) * k) - SHOWN.pad);
    const y1 = Math.min(devH, Math.ceil((cy + hy) * k) + SHOWN.pad);
    if (!(x1 > x0 && y1 > y0)) return null;
    return (x1 - x0) * (y1 - y0) < SHOWN.most * devW * devH
      ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
      : null;
  };

  /** The page behind a still lens is read again this often when it is asked to draw again (ms). */
  const REPAINT_EVERY = 120;

  const draw = (v: GlassView, refresh: boolean, repaint: boolean) => {
    const m = v.lens(refresh);
    let on = shown.get(v);
    if (!on) {
      on = { sent: [], box: '' };
      shown.set(v, on);
    }
    if (!m || m.width < 2 || m.height < 2) {
      v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
      on.sent.length = 0;
      return;
    }
    // The canvas's box is written only when it changes.
    const box = `${m.left}|${m.top}|${m.width}|${m.height}`;
    if (box !== on.box) {
      on.box = box;
      const st = v.canvas.style;
      st.left = `${m.left}px`;
      st.top = `${m.top}px`;
      st.width = `${m.width}px`;
      st.height = `${m.height}px`;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const devW = Math.max(2, Math.round(m.width * dpr));
    const devH = Math.max(2, Math.round(m.height * dpr));
    if (v.canvas.width !== devW || v.canvas.height !== devH) {
      v.canvas.width = devW;
      v.canvas.height = devH;
      on.sent.length = 0;
    }

    // Nothing is asked of the GPU until this frame is known to differ from the one on the canvas: the picture is painted here, on a
    // plain 2D canvas, and put into its texture at the end.
    const unit = m.unit;
    const r = m.refraction;
    let fresh = true;
    let p: Painted | undefined;
    let back: Layer | undefined;
    if (r) {
      p = painted.get(v);
      if (!p) {
        p = { back: { tex: null, w: 0, h: 0 }, w: 0, h: 0, at: 0 };
        painted.set(v, p);
      }
      const now = performance.now();
      const sized = p.w === devW && p.h === devH;
      fresh = !repaint && sized && now - p.at < REPAINT_EVERY;
      if (!fresh) {
        const l = layerFor(devW, devH);
        const c = l.ctx as CanvasRenderingContext2D;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, devW, devH);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        // A painter that says nothing changed keeps the texture it already has.
        fresh = r.paint(c) === false && sized;
        if (!fresh) {
          back = l;
          p.w = devW;
          p.h = devH;
          p.at = now;
        }
      }
    }
    sent.length = names.length = sizes.length = 0;
    // The surroundings, for the reflection: taken when first needed, and again when sizes and colours are re-read, the canvas changes
    // size or the page has come to rest (`remirror`), AROUND_EVERY apart at most. A scroll takes none.
    const clear = r ? clamp((1 - r.frost) / 0.4) : 0;
    const mirror = m.strength * clear;
    const f = mirror > 1e-3 ? m.reflection : undefined;
    let picture: Mirrored | undefined;
    if (f) {
      let a = mirrored.get(v);
      if (!a) {
        a = {
          pic: { tex: null, w: 0, h: 0 },
          w: 0,
          h: 0,
          at: 0,
          left: 0,
          top: 0,
          reach: 0,
          due: true,
          timer: 0,
        };
        mirrored.set(v, a);
      }
      const taken = a;
      const reach = clamp(
        f.height * MIRROR.reach,
        MIRROR.reachMin,
        Math.max(MIRROR.reachMin, MIRROR.reachMax),
      );
      const aw = Math.max(2, Math.ceil((m.width + 2 * reach) * AROUND_SCALE));
      const ah = Math.max(2, Math.ceil((m.height + 2 * reach) * AROUND_SCALE));
      const now = performance.now();
      if (refresh || v.remirror || a.w !== aw || a.h !== ah || a.reach !== reach) a.due = true;
      v.remirror = false;
      if (a.due && a.w && v.busy?.()) {
        // The page moves under the glass: the picture it has is kept, and taken again once it rests (their AROUND_WAIT).
      } else if (a.due && a.w && now - a.at < AROUND_EVERY) {
        if (!a.timer)
          a.timer = window.setTimeout(
            () => {
              taken.timer = 0;
              if (mirrored.get(v) !== taken) return;
              v.repaint = true;
              wake();
            },
            AROUND_EVERY - (now - a.at),
          );
      } else if (a.due) {
        a.due = false;
        if (around.canvas.width !== aw || around.canvas.height !== ah) {
          around.canvas.width = aw;
          around.canvas.height = ah;
        }
        const c = around.ctx as CanvasRenderingContext2D;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, aw, ah);
        c.setTransform(
          AROUND_SCALE,
          0,
          0,
          AROUND_SCALE,
          reach * AROUND_SCALE,
          reach * AROUND_SCALE,
        );
        f.paint(c, reach);
        picture = a;
        a.w = aw;
        a.h = ah;
        a.at = now;
        a.left = m.left;
        a.top = m.top;
        a.reach = reach;
        fresh = false;
      }
      set(
        'uAroundBox',
        (a.left - m.left - a.reach) / unit,
        (a.top - m.top - a.reach) / unit,
        a.w / AROUND_SCALE / unit,
        a.h / AROUND_SCALE / unit,
      );
      set('uAroundScale', AROUND_SCALE * unit);
      set('uReach', reach / unit);
    } else {
      set('uAroundBox', 0, 0, 1, 1);
      set('uAroundScale', 1);
      set('uReach', 0);
    }
    set('uTextured', r ? 1 : 0);
    set('uRefract', r?.refract ?? 0);
    set('uMag', r?.magnify ?? 0);
    set('uDisp', r?.dispersion ?? 0);
    set('uBlurCenter', r?.blurCenter ?? 0);
    set('uBlurEdge', r?.blurEdge ?? 0);
    // Blur level follows screen density (reference: 2.27 device px per design unit).
    set('uBlurShift', Math.log2(Math.max((unit * dpr) / 2.27, 1e-3)));
    set('uFrost', r?.frost ?? 0);
    set('uBackSkip', 0);
    set('uFrostBlur', Math.max(0, r?.blur ?? 0) / unit);
    set('uFrostMix', 1);
    set('uRadial', 0, 0);
    set('uBezel', 0, 0, 1, 0);
    set('uBezelShine', 0);
    set('uCssPx', 1 / unit);
    set('uSize', devW, devH);
    set('uUnit', unit * dpr);
    set('uDevicePx', 1 / (unit * dpr));
    set('uCenter', m.cx / unit, m.cy / unit);
    set('uHalf', Math.max(m.hx / unit, 0.5), Math.max(m.hy / unit, 0.5));
    const radius = Math.max(0, Math.min(m.radius, m.hx - 0.5, m.hy - 0.5) / unit);
    set('uRadius', radius);
    const band = r ? (m.band ?? 0) : 0;
    set('uBand', band);
    const field = (corner: number) =>
      Math.min(Math.max(corner, band), Math.max(0, (Math.min(m.hx, m.hy) - 0.5) / unit));
    set('uFieldRadius', field(radius));
    // Each corner's own radius, where the lens gives one; the body's radius in all four otherwise.
    const [tl = 0, tr = 0, br = 0, bl = 0] = m.corners
      ? m.corners.map((corner) => Math.max(0, Math.min(corner, m.hx - 0.5, m.hy - 0.5) / unit))
      : [radius, radius, radius, radius];
    set('uCorners', tl, tr, br, bl);
    set('uFieldCorners', field(tl), field(tr), field(br), field(bl));
    set('uBodyX', 0);
    set('uDrop', 0, 0, 0);
    set('uDropCount', 0);
    set('uBlob', 0, 0, 0, 0);
    set('uBlobShape', 0, 0);
    set('uBlobNeck', 0, 0);
    set('uBlobFade', 0, 0.5);
    set('uBlobMat', 0, 0, 1.6, 0.35);
    set('uBlobLine', 0, 0, 0, 1);
    set('uBlobLook', m.color[0], m.color[1], m.color[2], 1);
    set('uBevel', Math.max(m.bevel, 2));
    set('uRim', 0.55 * m.strength);
    set('uCaustic', 0.08 * m.strength);
    set('uInner', 0.1 * m.strength);
    set('uTopRefl', 0.3 * m.strength);
    set('uTopBase', 0.02 * m.strength);
    set('uRimWidth', 1);
    set('uFresnel', 0.02);
    // The band is as deep as a share of the glass's shorter half, and of its reach on glass taller than that.
    const reached = m.reflection
      ? clamp(
          m.reflection.height * MIRROR.reach,
          MIRROR.reachMin,
          Math.max(MIRROR.reachMin, MIRROR.reachMax),
        )
      : 0;
    const deep =
      (Math.max(0.01, MIRROR.depth) *
        Math.max(1, Math.min(m.hx, m.hy, reached || Number.POSITIVE_INFINITY))) /
      unit;
    set('uMirror', clamp(MIRROR.line) * mirror, MIRROR.band * mirror, deep, clamp(MIRROR.dim));
    set('uSoft', (Math.max(0, MIRROR.soft) * reached) / unit);
    const shares = Math.max(MIRROR.near + MIRROR.mid + MIRROR.far, 1e-3);
    set(
      'uSeen',
      MIRROR.near / shares,
      MIRROR.mid / shares,
      MIRROR.far / shares,
      Math.max(0, MIRROR.gain),
    );
    // The far side of the rim light takes the surroundings' colour on clear glass only.
    set('uBounce', Math.max(0, MIRROR.bounce), clamp(MIRROR.tint) * clear);
    set('uFall', Math.max(0.05, MIRROR.fall));
    set('uUnder', Math.max(0, MIRROR.under), Math.max(MIRROR.under + 1e-3, MIRROR.underFull));
    set('uBendCurve', 1.6);
    set('uEdgeBand', 0.35);
    set('uSaturation', 1);
    set('uFrostEdge', 1);
    // No drop shadow: Bloom's glass casts none.
    set('uShadow', 0);
    set('uShadowSoft', 34);
    set('uShadowOffset', 22);
    set('uShadowFlush', 0);
    set('uSurface', ...m.surface);
    set('uColor', ...m.color);
    set('uEdgeClear', m.edgeClear);
    set('uBorder', ...m.color);
    set('uBorderWidth', 0);
    set('uOutline', ...m.color, 0);
    set('uOutlineWidth', 0);
    set('uBorderAlpha', 1);
    // The light comes from straight above and never leans to a cursor; no press lights the glass.
    set('uLightDir', Math.cos(-Math.PI / 2), Math.sin(-Math.PI / 2));
    set('uLightMix', 0);
    set('uGlow', 0, 0, 0, 0);
    set('uGlowHalo', 0, 0);
    set('uGlowBlob', 1);
    set('uLight', 0, 0, 1, 0);
    set('uNearCount', 0);
    // The same picture and the same uniforms as the frame on the canvas: nothing to draw.
    if (fresh && on.sent.length === sent.length && sent.every((value, i) => value === on.sent[i]))
      return;
    on.sent = sent.slice();
    // The shared GL canvas only grows; each view is drawn into its bottom-left corner.
    if (glCanvas.width < devW || glCanvas.height < devH) {
      glCanvas.width = Math.max(glCanvas.width, devW);
      glCanvas.height = Math.max(glCanvas.height, devH);
    }
    gl.viewport(0, 0, devW, devH);
    gl.activeTexture(gl.TEXTURE0);
    if (p && back) upload(p.back, back.canvas, true);
    else gl.bindTexture(gl.TEXTURE_2D, p?.back.tex ?? blank.back);
    gl.activeTexture(gl.TEXTURE2);
    if (picture) upload(picture.pic, around.canvas, true);
    else gl.bindTexture(gl.TEXTURE_2D, (f && mirrored.get(v)?.pic.tex) || blank.back);
    send();
    // Only where this frame is anything but empty (see `shownOf`): the rest of the canvas is cleared.
    const only = shownOf(m, dpr, devW, devH);
    if (only) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(only.x, devH - only.y - only.h, only.w, only.h);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    v.ctx.clearRect(0, 0, devW, devH);
    if (only) {
      gl.disable(gl.SCISSOR_TEST);
      v.ctx.drawImage(
        glCanvas,
        only.x,
        glCanvas.height - devH + only.y,
        only.w,
        only.h,
        only.x,
        only.y,
        only.w,
        only.h,
      );
    } else v.ctx.drawImage(glCanvas, 0, glCanvas.height - devH, devW, devH, 0, 0, devW, devH);
    v.drawn?.();
  };

  let raf = 0;
  const frame = () => {
    raf = 0;
    if (dead) return;
    for (const v of views) {
      if (!v.visible) continue;
      if (v.dirty || v.repaint) {
        const refresh = v.dirty;
        v.dirty = false;
        v.repaint = false;
        draw(v, refresh, true);
      }
    }
  };
  const wake = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  };
  const invalidateAll = () => {
    for (const v of views) v.dirty = true;
    wake();
  };

  // Theme switches (a class, Bloom's scheme, color-scheme) re-read every colour.
  new MutationObserver(invalidateAll).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme', 'data-bloom-scheme', 'data-bloom-theme-mode'],
  });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', invalidateAll);
  window.addEventListener('resize', invalidateAll, { passive: true });
  glCanvas.addEventListener('webglcontextlost', () => {
    dead = true;
    for (const v of views) {
      v.lost();
      v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
    }
    engine = undefined;
  });

  return {
    add: (v) => {
      views.add(v);
      wake();
    },
    remove: (v) => {
      views.delete(v);
      const a = mirrored.get(v);
      if (a) {
        mirrored.delete(v);
        clearTimeout(a.timer);
        gl.deleteTexture(a.pic.tex);
      }
      const p = painted.get(v);
      if (!p) return;
      painted.delete(v);
      gl.deleteTexture(p.back.tex);
    },
    wake,
    resolveColor,
  };
}

let engine: GlassEngine | null | undefined;

/** The shared engine (created on first use, client only). `null` = no WebGL2: the CSS look. */
export function getGlassEngine(): GlassEngine | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (engine === undefined) {
    try {
      engine = createEngine();
    } catch {
      engine = null;
    }
  }
  return engine;
}
