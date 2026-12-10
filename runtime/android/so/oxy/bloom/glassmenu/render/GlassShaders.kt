// The lens's shaders. The material's lens, dispersion and rim adapt Kyant's Backdrop (AndroidLiquidGlass,
// https://github.com/Kyant0/AndroidLiquidGlass, Copyright 2025 Kyant, Apache License 2.0; see NOTICE).
package so.oxy.bloom.glassmenu.render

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
private const val FieldFunctions = SdfFunctions + """
uniform float2 center;
uniform float2 halfSize;
uniform float2 cornerRadii;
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
    float2 radii = cornerRadii;
    if (physicalCorners.x >= 0.0) {
        float r = local.y < 0.0
            ? (local.x < 0.0 ? physicalCorners.x : physicalCorners.y)
            : (local.x < 0.0 ? physicalCorners.z : physicalCorners.w);
        radii = float2(min(r, min(halfSize.x, halfSize.y)));
    }
    float3 a = nativeGlassRoundedField(local, halfSize, radii, 0.5);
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
float nativeGaussianTail(float value) {
    float x = clamp(value, -2.0, 2.0);
    float q = x * x;
    return (((0.00295448 * q - 0.03445430) * q + 0.168213) * q - 0.560546) * x + 0.5;
}
float nativeGlassShapeCoverage(float3 field) {
    float aa = max(abs(field.y) + abs(field.z), 0.0001);
    return clamp(.5 - field.x / aa, 0.0, 1.0);
}
"""
// The glass, Kyant's lens (AndroidLiquidGlass, Apache-2.0, © 2025 Kyant: `RoundedRectRefractionWithDispersionShaderString`
// and `DefaultHighlightShaderString`, rewritten here over Bloom's own field): what is behind is sampled shifted along the
// shape's normal by `circleMap(1 - depth / lensHeight) · lensAmount` inside the rim's bevel, the colour channels spread a
// little where the rim curves (dispersion), then the vibrancy (saturation) and the tint; the rim is a thin specular line of
// added light, `|dot(normal, 45°)|`, full at the top left and 60 % at the bottom right; a sweep is a strip of added light
// crossing once (`sweep`, 0 to 1; below 0 none). No frost veil, no dark ring: the body is the backdrop, clear.
const val GlassMaterialShader = """
uniform shader content;
uniform float2 nodeOrigin;
uniform float2 sampleExtent;
uniform float density;
uniform float lensHeight;
uniform float lensAmount;
uniform float outerHeight;
uniform float outerAmount;
uniform float dispersion;
uniform float4 face;
uniform float4 faceFill;
uniform float4 tint;
uniform float rimAlpha;
uniform float rimWidth;
uniform float sweep;
uniform float surfaceOpacity;
uniform float4 press;
uniform float pressLift;
uniform float rimLift;
uniform float magnify;
""" + FieldFunctions + EdgeFunctions + """
float circleMap(float x) {
    return 1.0 - sqrt(max(1.0 - x * x, 0.0));
}
float glassDisplacement(float signedDistance, float height, float amount) {
    float u = clamp(-signedDistance / height, 0.0, 1.0);
    return circleMap(1.0 - u) * amount;
}
float3 glassSample(float2 coord) {
    half4 color = content.eval(clamp(coord, float2(0.5), sampleExtent - float2(0.5)));
    return float3(color.rgb) / max(float(color.a), 0.000001);
}
float3 glassFace(float3 sampled) {
    float3 color = sampled;
    float luminance = dot(color, float3(.2126, .7152, .0722));
    if (face.w > 0.0) {
        float gain = clamp(1.0 - luminance * face.w, 0.0, 1.0);
        color = mix(float3(luminance * gain), color * gain, 1.0 + .3 * (1.0 - gain));
        luminance = dot(color, float3(.2126, .7152, .0722));
    }
    color = (luminance * (face.z - face.y) + face.y) + (color - luminance) * face.x;
    color = mix(color, faceFill.rgb, faceFill.a);
    return mix(color, tint.rgb, tint.a);
}
half4 main(float2 coord) {
    float2 p = coord + nodeOrigin;
    float2 magOffset = float2(0.0);
    if (magnify != 1.0) magOffset = (center + (p - center) / magnify) - p;
    float3 field = liquidFieldGradient(p);
    float depth = -field.x;
    float coverage = nativeGlassShapeCoverage(field);
    if (coverage <= 0.0) return half4(0.0);

    float2 at = coord + magOffset;
    float3 filtered = float3(0.0);
    float2 grad = field.yz;
    if (lensHeight > 0.0 && depth < lensHeight) {
        float d = glassDisplacement(field.x, lensHeight, lensAmount);
        float2 refracted = at + d * grad;
        if (dispersion > 0.0) {
            // Kyant's dispersion: strongest where the rim turns (the corners), red and blue either side of green.
            float2 local = p - center;
            float spread = dispersion * abs(local.x * local.y) / max(halfSize.x * halfSize.y, 1.0);
            float2 shift = d * grad * spread;
            filtered = float3(glassSample(refracted + shift).r, glassSample(refracted).g, glassSample(refracted - shift).b);
        } else {
            filtered = glassSample(refracted);
        }
    } else {
        filtered = glassSample(at);
    }
    float weight = clamp((field.x + density) / density, 0.0, 1.0) * .6;
    if (outerHeight > 0.0 && weight > 0.0) {
        float3 outer = glassSample(at + glassDisplacement(field.x, outerHeight, outerAmount) * grad);
        filtered = mix(filtered, outer, weight);
    }

    float4 covered = float4(glassFace(filtered), 1.0) * coverage;

    float pool = 0.0;
    if (press.w > 0.0 || pressLift > 0.0) {
        float2 v = p - press.xy;
        pool = exp(-dot(v, v) / (2.0 * press.z * press.z));
        covered.rgb += (pressLift + pool * press.w) * coverage;
    }

    // The rim: Kyant's highlight, lit along the 45° diagonal from the top left (60 % on the far side), added light.
    float aa = max(abs(field.y) + abs(field.z), .0001);
    if (rimAlpha > 0.0 && depth < rimWidth + 2.0) {
        float strip = clamp(depth / aa + 0.5, 0.0, 1.0) * clamp((rimWidth - depth) / aa + 0.5, 0.0, 1.0);
        float lit = dot(nativeGlassSafeNormal(grad), float2(-.7071067811865476, -.7071067811865476));
        float light = lit > 0.0 ? lit : -.6 * lit;
        covered.rgb += float3(rimAlpha * light * strip * coverage + rimLift * (.45 + .55 * pool) * strip);
    }
    // The sweep: a soft diagonal strip of light crossing the island once, left to right.
    if (sweep >= 0.0) {
        float2 local = p - center;
        float span = halfSize.x + halfSize.y;
        float x = (local.x + local.y * .45) / max(span, 1.0);
        float c = mix(-1.4, 1.4, sweep);
        float band = exp(-(x - c) * (x - c) / .02);
        covered.rgb += float3(.22 * band * coverage);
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

const val GlassShadowShader = """
uniform float4 shadowParams;
uniform float surfaceOpacity;
""" + FieldFunctions + EdgeFunctions + """
half4 main(float2 p) {
    float distance = liquidFieldGradient(p - float2(0.0, shadowParams.z)).x;
    float shadow = nativeGaussianTail(distance / shadowParams.x) * shadowParams.y * shadowParams.w * surfaceOpacity;
    return half4(0.0, 0.0, 0.0, shadow);
}
"""
