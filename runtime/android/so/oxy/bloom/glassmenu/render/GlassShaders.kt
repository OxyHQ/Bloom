/*
   Copyright 2025 Kyant

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
 */

// The glass's shaders. Kyant's AGSL from AndroidLiquidGlass (https://github.com/Kyant0/AndroidLiquidGlass, commit e09a0cb,
// `backdrop/src/commonMain/kotlin/com/kyant/backdrop/internal/Shaders.kt`; see NOTICE) is copied verbatim: `RoundedRectSDF`
// (`radiusAt`, `sdRoundedRect`, `gradSdRoundedRect`), `circleMap`, and the bodies of `RoundedRectRefractionShaderString`,
// `RoundedRectRefractionWithDispersionShaderString` and `DefaultHighlightShaderString`. Bloom changed (Apache-2.0 §4(b)):
// his three `main`s are functions of one program, named after his shaders, taking Bloom's field (and the highlight its
// colour, a uniform in his: this program's `color`s are locals); `content.eval` is `glassContent`, the same read kept inside
// this node's pixels; and where the glass is not one rounded rectangle (a menu growing out of its trigger, a group of
// glasses) his formulas read Bloom's field for `sd` and the normal, the lines marked `bloomFieldShape()`. Everything else
// here (the field, coverage, the face, the menu's outer band, the press, the highlight's stroke) is Bloom's.
package so.oxy.bloom.glassmenu.render

// Kyant's `RoundedRectSDF`, verbatim.
private const val RoundedRectSDF = """
float radiusAt(float2 centeredCoord, float4 radii) {
    if (centeredCoord.x >= 0.0) {
        if (centeredCoord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (centeredCoord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sign(coord) * normalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}"""

// Kyant's `circleMap` (both refraction shaders'), verbatim.
private const val CircleMap = """

float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}
"""

private const val SdfFunctions = """
float2 nativeGlassSafeNormal(float2 v) {
    return v / max(length(v), 0.000001);
}
float3 nativeGlassRoundedField(float2 point, float2 halfExtent, float2 radii, float normalMix) {
    if (min(abs(radii.x), abs(radii.y)) <= 0.000001) {
        float2 edge = abs(point) - halfExtent;
        float2 signs = float2(point.x < 0.0 ? -1.0 : 1.0, point.y < 0.0 ? -1.0 : 1.0);
        float2 normal = signs * (edge.x > edge.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
        float2 oval = nativeGlassSafeNormal(float2(point.x, point.y * halfExtent.x / max(halfExtent.y, 0.000001)));
        return float3(max(edge.x, edge.y), nativeGlassSafeNormal(mix(normal, oval, normalMix)));
    }
    float2 r = max(abs(radii), float2(0.001));
    float radius = min(r.x, r.y);
    float2 inverseAxis = radius / r;
    float2 local = point * inverseAxis;
    float2 extent = halfExtent * inverseAxis;
    float expandedRadius = radius * 1.5286649465560913;
    float2 curvature = clamp(2.8915570351735034 -
        1.4457785175867517 * (extent * 2.0) / expandedRadius, 0.0, 1.0);
    float baseRadius = mix(expandedRadius, radius, max(curvature.x, curvature.y));
    float2 edge = abs(local) - extent;
    float2 circle = edge + baseRadius;
    float interior = min(max(circle.x, circle.y), 0.0);
    float2 z = max((edge + expandedRadius) / expandedRadius, 0.0);
    float largest = max(z.x, z.y);
    float t = largest > 0.0 ? clamp(min(z.x, z.y) / largest, 0.0, 1.0) : 0.0;
    float d = length(z);
    float polynomial = ((((-0.926054 * t + 3.15601) * t - 3.64122) * t +
        1.26803) * t + 0.268531) * t * t;
    float raw = d + 1.0 - 1.0 / (1.0 - polynomial * clamp(d, 0.0, 1.0));
    float alternate = 0.3458344340324402 +
        0.6541655659675598 * length(max(1.5286649465560913 * z - 0.528665, 0.0));
    float weight = clamp((z.y > z.x ? 1.0 : -1.0) * (t - 1.0) + 0.5, 0.0, 1.0);
    float corrected = mix(mix(raw, alternate, curvature.x), mix(raw, alternate, curvature.y), weight);
    float distance = interior + expandedRadius * (corrected - 1.0);
    float2 positiveNormal = nativeGlassSafeNormal(max(circle, 0.0));
    if (positiveNormal.x + positiveNormal.y <= 0.0)
        positiveNormal = circle.x > circle.y ? float2(1.0, 0.0) : float2(0.0, 1.0);
    float2 normal = positiveNormal * float2(local.x < 0.0 ? -1.0 : 1.0, local.y < 0.0 ? -1.0 : 1.0);
    float2 oval = nativeGlassSafeNormal(float2(local.x, local.y * extent.x / max(extent.y, 0.000001)));
    normal = nativeGlassSafeNormal(mix(normal, oval, normalMix));
    return float3(distance, normal * inverseAxis);
}
"""
// The glass's own outline (Bloom's continuous corners, what Kyant clips his layer to): `fieldHalfSize` and `fieldRadii`, not
// `halfSize` and `cornerRadii`, which name Kyant's local and his per-corner uniform in the material.
private const val FieldFunctions = SdfFunctions + """
uniform float2 center;
uniform float2 fieldHalfSize;
uniform float2 fieldRadii;
uniform float4 physicalCorners;
uniform float secondaryEnabled;
uniform float2 secondaryCenter;
uniform float2 secondaryHalfSize;
uniform float2 secondaryRadii;
uniform float smoothing;
uniform float memberCount;
uniform float memberBlend;
uniform float4 members[7];
uniform float memberRadii[7];
uniform shader smoothedField;
uniform float smoothedFieldEnabled;
uniform float2 fieldCoordinateScale;
uniform float2 fieldCoordinateOffset;
uniform float2 fieldExtent;
float3 nativeGlassSmoothUnion(float3 a, float3 b, float blend) {
    float k = blend * clamp(0.5 - 0.5 * dot(a.yz, b.yz), 0.0, 1.0);
    if (k <= 0.000001) return a.x < b.x ? a : b;
    float h = clamp(0.5 + 0.5 * (a.x - b.x) / k, 0.0, 1.0);
    return float3(mix(a.x, b.x, h) - k * h * (1.0 - h), mix(a.yz, b.yz, h));
}
// A trigger of several shapes (a group of glasses): its other shapes (center, half size; radius), blended into its first.
// 7: GlassShapes.Capacity less the first. Where two shapes meet, the union's gradient is the mean of normals that face
// each other, short at the neck: the glass there still faces outward, so the group's normal is of unit length.
float3 liquidMemberField(float2 point, float3 first) {
    if (memberCount < 0.5) return first;
    for (int i = 0; i < 7; i++) {
        if (float(i) >= memberCount) break;
        float3 member = nativeGlassRoundedField(point - members[i].xy, members[i].zw, float2(memberRadii[i]), 0.5);
        first = nativeGlassSmoothUnion(first, member, memberBlend);
    }
    return float3(first.x, nativeGlassSafeNormal(first.yz));
}
// The glass's field: the incoming shape, and in a morph the trigger it grows out of (the secondary shape). The
// trigger's other shapes, if it has any, are drawn where the trigger is: the secondary in a morph, else the incoming.
float3 liquidAnalyticFieldGradient(float2 point) {
    float2 local = point - center;
    float2 radii = fieldRadii;
    if (physicalCorners.x >= 0.0) {
        float r = local.y < 0.0
            ? (local.x < 0.0 ? physicalCorners.x : physicalCorners.y)
            : (local.x < 0.0 ? physicalCorners.z : physicalCorners.w);
        radii = float2(min(r, min(fieldHalfSize.x, fieldHalfSize.y)));
    }
    float3 a = nativeGlassRoundedField(local, fieldHalfSize, radii, 0.5);
    if (secondaryEnabled < 0.5) return liquidMemberField(point, a);
    float3 b = liquidMemberField(point,
        nativeGlassRoundedField(point - secondaryCenter, secondaryHalfSize, secondaryRadii, 0.5));
    return nativeGlassSmoothUnion(a, b, smoothing);
}
float3 smoothedFieldSample(float2 pixel) {
    float2 st = pixel - 0.5;
    float2 base = floor(st);
    float2 f = st - base;
    float2 f2 = f * f;
    float2 f3 = f2 * f;
    float2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
    float2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    float2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
    float2 w3 = f3 / 6.0;
    float2 g0 = w0 + w1;
    float2 g1 = w2 + w3;
    float2 h0 = base + 0.5 + w1 / g0 - 1.0;
    float2 h1 = base + 0.5 + w3 / g1 + 1.0;
    float3 top = float3(smoothedField.eval(float2(h0.x, h0.y)).rgb) * g0.x
        + float3(smoothedField.eval(float2(h1.x, h0.y)).rgb) * g1.x;
    float3 bottom = float3(smoothedField.eval(float2(h0.x, h1.y)).rgb) * g0.x
        + float3(smoothedField.eval(float2(h1.x, h1.y)).rgb) * g1.x;
    return top * g0.y + bottom * g1.y;
}
float3 liquidFieldGradient(float2 point) {
    if (smoothedFieldEnabled > 0.5) {
        float2 pixel = point * fieldCoordinateScale + fieldCoordinateOffset;
        if (pixel.x >= 1.5 && pixel.y >= 1.5 &&
            pixel.x <= fieldExtent.x - 1.5 && pixel.y <= fieldExtent.y - 1.5) {
            return smoothedFieldSample(pixel);
        }
    }
    return liquidAnalyticFieldGradient(point);
}
"""
private const val EdgeFunctions = """
float nativeGlassShapeCoverage(float3 field) {
    float aa = max(abs(field.y) + abs(field.z), 0.0001);
    return clamp(.5 - field.x / aa, 0.0, 1.0);
}
// The normal distribution's CDF (Abramowitz and Stegun's 7.1.26 erf): how much of a Gaussian blur of an edge lies on
// one side, for Kyant's highlight stroke under Android's `BlurMaskFilter`.
float gaussianCdf(float x) {
    float z = abs(x) * 0.7071067811865476;
    float t = 1.0 / (1.0 + 0.3275911 * z);
    float tail = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-z * z);
    return 0.5 + 0.5 * sign(x) * (1.0 - tail);
}
"""

// The glass: Kyant's lens and highlight over Bloom's outline. His `lens(refractionHeight, refractionAmount, depthEffect,
// chromaticAberration)` bends what is behind (vibrancy and a blur come first, `GlassRenderer`); the face (his vibrancy's
// saturation matrix, a menu's levels, the surface's tint) colours it; the coverage clips it to the outline, as his layer is
// clipped; his highlight is added on top: a stroke `2 · ceil(0.5 dp)` px wide centred on the outline, blurred by Android's
// mask filter (σ = 0.57735 · 0.25 dp + 0.5), clipped inside, `|dot(normal, 45°)|` of white at the paint's alpha 0.5,
// `BlendMode.Plus`. No frost veil, no dark ring, no sweep: the body is the backdrop, clear.
const val GlassMaterialShader = """
uniform shader content;

uniform float2 size;
uniform float2 offset;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;
uniform float angle;
uniform float falloff;

uniform float2 nodeOrigin;
uniform float2 sampleExtent;
uniform float density;
uniform float outerHeight;
uniform float outerAmount;
uniform float4 face;
uniform float4 faceFill;
uniform float4 tint;
uniform float highlightAlpha;
uniform float highlightWidth;
uniform float highlightSigma;
uniform float surfaceOpacity;
uniform float4 press;
uniform float pressLift;
uniform float rimLift;
""" + RoundedRectSDF + CircleMap + FieldFunctions + EdgeFunctions + """
// Bloom: Kyant's `content.eval`, kept inside this node's pixels. Outside them the recorded backdrop is transparent (his
// layer is padded by the blur instead).
half4 glassContent(float2 coord) {
    return content.eval(clamp(coord, float2(0.5), sampleExtent - float2(0.5)));
}
// Bloom: a menu growing out of its trigger or a group of glasses is not one rounded rectangle; there Kyant's formulas read
// the distance and the normal of Bloom's field.
bool bloomFieldShape() {
    return secondaryEnabled > 0.5 || memberCount > 0.5 || smoothedFieldEnabled > 0.5;
}

// Kyant's `RoundedRectRefractionShaderString` `main`.
half4 refraction(float2 coord, float3 field) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (bloomFieldShape()) sd = field.x;
    if (-sd >= refractionHeight) {
        return glassContent(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));
    if (bloomFieldShape()) grad = field.yz;

    float2 refractedCoord = coord + d * grad;
    return glassContent(refractedCoord);
}

// Kyant's `RoundedRectRefractionWithDispersionShaderString` `main`.
half4 refractionWithDispersion(float2 coord, float3 field) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (bloomFieldShape()) sd = field.x;
    if (-sd >= refractionHeight) {
        return glassContent(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));
    if (bloomFieldShape()) grad = field.yz;

    float2 refractedCoord = coord + d * grad;
    float dispersionIntensity = chromaticAberration * ((centeredCoord.x * centeredCoord.y) / (halfSize.x * halfSize.y));
    float2 dispersedCoord = d * grad * dispersionIntensity;

    half4 color = half4(0.0);

    half4 red = glassContent(refractedCoord + dispersedCoord);
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;

    half4 orange = glassContent(refractedCoord + dispersedCoord * (2.0 / 3.0));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;

    half4 yellow = glassContent(refractedCoord + dispersedCoord * (1.0 / 3.0));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;

    half4 green = glassContent(refractedCoord);
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;

    half4 cyan = glassContent(refractedCoord - dispersedCoord * (1.0 / 3.0));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;

    half4 blue = glassContent(refractedCoord - dispersedCoord * (2.0 / 3.0));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;

    half4 purple = glassContent(refractedCoord - dispersedCoord);
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;

    return color;
}

// Kyant's `DefaultHighlightShaderString` `main`: `coord` is the rounded rect's own, as on his highlight layer.
half4 defaultHighlight(float2 coord, float3 field, half4 color) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    if (bloomFieldShape()) grad = field.yz;
    float2 normal = float2(cos(angle), sin(angle));
    float d = dot(grad, normal);
    float intensity = pow(abs(d), falloff);
    return color * intensity;
}

float glassDisplacement(float signedDistance, float height, float amount) {
    float u = clamp(-signedDistance / height, 0.0, 1.0);
    return circleMap(1.0 - u) * amount;
}
float3 glassSample(float2 coord) {
    half4 color = glassContent(coord);
    return float3(color.rgb) / max(float(color.a), 0.000001);
}
// The face: Kyant's vibrancy (`colorControls(saturation)`, his luma weights 0.213 / 0.715 / 0.072), a menu's levels and
// roll-off, the surface's fill and tint.
float3 glassFace(float3 sampled) {
    float3 color = sampled;
    float luminance = dot(color, float3(0.213, 0.715, 0.072));
    if (face.w > 0.0) {
        float gain = clamp(1.0 - luminance * face.w, 0.0, 1.0);
        color = mix(float3(luminance * gain), color * gain, 1.0 + .3 * (1.0 - gain));
        luminance = dot(color, float3(0.213, 0.715, 0.072));
    }
    color = (luminance * (face.z - face.y) + face.y) + (color - luminance) * face.x;
    color = mix(color, faceFill.rgb, faceFill.a);
    return mix(color, tint.rgb, tint.a);
}
half4 main(float2 coord) {
    float2 p = coord + nodeOrigin;
    float3 field = liquidFieldGradient(p);
    float depth = -field.x;
    float coverage = nativeGlassShapeCoverage(field);
    if (coverage <= 0.0) return half4(0.0);

    // Kyant's `lens`: none without a height or an amount (his returns before adding the effect), the amount negated as his
    // sets it; his plain refraction without dispersion, else the seven reads.
    half4 lensed = half4(0.0);
    if (refractionHeight > 0.0 && refractionAmount < 0.0) {
        if (chromaticAberration > 0.0) lensed = refractionWithDispersion(coord, field);
        else lensed = refraction(coord, field);
    } else {
        lensed = glassContent(coord);
    }
    float3 filtered = float3(lensed.rgb) / max(float(lensed.a), 0.000001);
    // A menu as it opens: a wider band at its rim bends too (Bloom's).
    float weight = clamp((field.x + density) / density, 0.0, 1.0) * .6;
    if (outerHeight > 0.0 && weight > 0.0) {
        float3 outer = glassSample(coord + glassDisplacement(field.x, outerHeight, outerAmount) * field.yz);
        filtered = mix(filtered, outer, weight);
    }

    float4 covered = float4(glassFace(filtered), 1.0) * coverage;

    float pool = 0.0;
    if (press.w > 0.0 || pressLift > 0.0) {
        float2 v = p - press.xy;
        pool = exp(-dot(v, v) / (2.0 * press.z * press.z));
        covered.rgb += (pressLift + pool * press.w) * coverage;
    }

    // Kyant's highlight (`HighlightModifier`): his stroke `highlightWidth` px either side of the outline, blurred by
    // `highlightSigma`, clipped inside (the coverage); his shader's white with its alpha 1, times the paint's alpha and the
    // layer's (`highlightAlpha`), added (`BlendMode.Plus`).
    if ((highlightAlpha > 0.0 || rimLift > 0.0) && depth < highlightWidth + 4.0 * highlightSigma) {
        float stroke = gaussianCdf((highlightWidth - depth) / highlightSigma) -
            gaussianCdf((-highlightWidth - depth) / highlightSigma);
        float strip = stroke * coverage;
        covered += float4(defaultHighlight(coord + offset, field, half4(1.0))) * highlightAlpha * strip;
        covered.rgb += rimLift * (.45 + .55 * pool) * strip;
        covered = min(covered, float4(1.0));
    }
    return half4(covered * surfaceOpacity);
}
"""
const val GlassPortalShader = """
uniform shader content;
uniform float2 nodeOrigin;
uniform float height;
uniform float amount;
""" + FieldFunctions + """
half4 main(float2 coord) {
    float2 p = coord + nodeOrigin;
    float3 field = liquidFieldGradient(p);
    float inside = -field.x;
    float aa = max(abs(field.y) + abs(field.z), 0.0001);
    float coverage = inside < -5.0 ? 0.0 : clamp(inside / aa + 0.5, 0.0, 1.0);
    if (coverage < 0.0039215686) return half4(0.0);
    float t = clamp(inside / max(height, 0.0001), 0.0, 1.0);
    float profile = sqrt(max(1.0 - (1.0 - t) * (1.0 - t), 0.0));
    float innerAA = clamp((height - inside) / aa + 0.5, 0.0, 1.0);
    return content.eval(coord + amount * field.yz * (1.0 - profile) * innerAA) * half(coverage);
}
"""
