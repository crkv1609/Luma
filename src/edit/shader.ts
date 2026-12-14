// SkSL runtime effect. Uniform declaration order MUST match UNIFORM_ORDER in uniforms.ts.
export const SKSL = `
uniform shader image;
uniform shader brushMask;
uniform float2 size;
uniform float srcPx;
uniform float exposure;
uniform float contrast;
uniform float highlights;
uniform float shadows;
uniform float whites;
uniform float blacks;
uniform float temp;
uniform float tint;
uniform float vibrance;
uniform float saturation;
uniform float clarity;
uniform float dehaze;
uniform float sharpen;
uniform float vignette;
uniform float grain;
uniform float c0;
uniform float c1;
uniform float c2;
uniform float c3;
uniform float c4;
uniform float hueS[8];
uniform float satS[8];
uniform float lumS[8];
uniform float maskType;
uniform float2 maskPos;
uniform float maskSize;
uniform float maskAngle;
uniform float maskFeather;
uniform float maskInvert;
uniform float mExp;
uniform float mCon;
uniform float mSat;
uniform float mTemp;
uniform float spotCount;
uniform float spotDx[16];
uniform float spotDy[16];
uniform float spotSx[16];
uniform float spotSy[16];
uniform float spotR[16];
uniform float spotF[16];
uniform float spotM[16];
uniform float spotO[16];

// Image sample with healing / clone spots applied (retouching happens before any tonal edit).
half4 samp(float2 p) {
  half4 col = image.eval(p);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= spotCount) { break; }
    float2 dstN = float2(spotDx[i], spotDy[i]);
    float2 dst = dstN * size;
    float R = spotR[i] * min(size.x, size.y);
    float d = length(p - dst) / max(R, 1.0);
    if (d < 1.0) {
      float w = (1.0 - smoothstep(1.0 - spotF[i], 1.0, d)) * spotO[i];
      float2 off = (float2(spotSx[i], spotSy[i]) - dstN) * size;
      half4 s = image.eval(p + off);
      if (spotM[i] > 0.5) {
        // Heal: shift the copied pixels so their surroundings match the destination surroundings.
        float3 dm = float3(0.0);
        float3 sm = float3(0.0);
        for (int k = 0; k < 8; k++) {
          float a = float(k) * 0.785398;
          float2 e = float2(cos(a), sin(a)) * R * 1.1;
          dm += float3(image.eval(dst + e).rgb);
          sm += float3(image.eval(dst + off + e).rgb);
        }
        s.rgb = half3(clamp(float3(s.rgb) + (dm - sm) * 0.125, 0.0, 1.0));
      }
      col = mix(col, s, half(w));
    }
  }
  return col;
}

float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }

float3 rgb2hsl(float3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  float h = 0.0;
  float s = 0.0;
  if (d > 0.00001) {
    s = d / (1.0 - abs(2.0 * l - 1.0) + 0.00001);
    if (mx == c.r) { h = mod((c.g - c.b) / d, 6.0); }
    else if (mx == c.g) { h = (c.b - c.r) / d + 2.0; }
    else { h = (c.r - c.g) / d + 4.0; }
    h *= 60.0;
  }
  return float3(h, s, l);
}

float3 hsl2rgb(float3 hsl) {
  float h = hsl.x / 60.0;
  float c = (1.0 - abs(2.0 * hsl.z - 1.0)) * hsl.y;
  float x = c * (1.0 - abs(mod(h, 2.0) - 1.0));
  float m = hsl.z - c * 0.5;
  float3 r;
  if (h < 1.0) { r = float3(c, x, 0.0); }
  else if (h < 2.0) { r = float3(x, c, 0.0); }
  else if (h < 3.0) { r = float3(0.0, c, x); }
  else if (h < 4.0) { r = float3(0.0, x, c); }
  else if (h < 5.0) { r = float3(x, 0.0, c); }
  else { r = float3(c, 0.0, x); }
  return r + m;
}

float bandW(float h, float center) {
  float d = abs(h - center);
  d = min(d, 360.0 - d);
  float w = clamp(1.0 - d / 50.0, 0.0, 1.0);
  return w * w * (3.0 - 2.0 * w);
}

float cr(float a, float b, float c, float d, float f) {
  return 0.5 * ((2.0 * b) + (-a + c) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (-a + 3.0 * b - 3.0 * c + d) * f * f * f);
}

float curveAt(float x) {
  float t = clamp(x, 0.0, 1.0) * 4.0;
  float y;
  if (t < 1.0) { y = cr(2.0 * c0 - c1, c0, c1, c2, t); }
  else if (t < 2.0) { y = cr(c0, c1, c2, c3, t - 1.0); }
  else if (t < 3.0) { y = cr(c1, c2, c3, c4, t - 2.0); }
  else { y = cr(c2, c3, c4, 2.0 * c4 - c3, t - 3.0); }
  return clamp(y, 0.0, 1.0);
}

float hash(float2 p) {
  return fract(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453);
}

half4 main(float2 xy) {
  half4 src = samp(xy);
  float3 rgb = float3(src.rgb);
  float2 uv = xy / size;

  // ---- local mask ----
  float m = 0.0;
  if (maskType > 0.5) {
    float asp = size.x / size.y;
    float2 d = (uv - maskPos) * float2(asp, 1.0);
    if (maskType < 1.5) {
      float a = radians(maskAngle);
      float dist = dot(d, float2(cos(a), sin(a)));
      m = smoothstep(-maskFeather, maskFeather, dist);
    } else if (maskType < 2.5) {
      float r = length(d);
      m = 1.0 - smoothstep(maskSize * (1.0 - maskFeather), maskSize, r);
    } else {
      m = float(brushMask.eval(xy).a);
    }
    if (maskInvert > 0.5) { m = 1.0 - m; }
  }

  // ---- detail layers sampled from the untouched source ----
  float l0 = luma(rgb);
  float r1 = max(srcPx, 1.0);
  float blurS = 0.0;
  blurS += luma(float3(samp(xy + float2(r1, 0.0)).rgb));
  blurS += luma(float3(samp(xy - float2(r1, 0.0)).rgb));
  blurS += luma(float3(samp(xy + float2(0.0, r1)).rgb));
  blurS += luma(float3(samp(xy - float2(0.0, r1)).rgb));
  blurS *= 0.25;
  float detailFine = l0 - blurS;

  float r2 = r1 * 10.0;
  float blurL = 0.0;
  blurL += luma(float3(samp(xy + float2(r2, 0.0)).rgb));
  blurL += luma(float3(samp(xy - float2(r2, 0.0)).rgb));
  blurL += luma(float3(samp(xy + float2(0.0, r2)).rgb));
  blurL += luma(float3(samp(xy - float2(0.0, r2)).rgb));
  blurL += luma(float3(samp(xy + float2(r2, r2) * 0.7071).rgb));
  blurL += luma(float3(samp(xy - float2(r2, r2) * 0.7071).rgb));
  blurL += luma(float3(samp(xy + float2(r2, -r2) * 0.7071).rgb));
  blurL += luma(float3(samp(xy - float2(r2, -r2) * 0.7071).rgb));
  blurL *= 0.125;
  float detailCoarse = l0 - blurL;

  // ---- exposure (linear light) ----
  float3 lin = pow(max(rgb, float3(0.0)), float3(2.2));
  lin *= exp2(exposure + mExp * m);
  rgb = pow(max(lin, float3(0.0)), float3(1.0 / 2.2));

  // ---- white balance ----
  float t = temp + mTemp * m;
  rgb.r *= 1.0 + t * 0.25;
  rgb.b *= 1.0 - t * 0.25;
  rgb.g *= 1.0 - tint * 0.15;
  rgb.r *= 1.0 + tint * 0.05;
  rgb.b *= 1.0 + tint * 0.05;

  // ---- tonal range ----
  float l = clamp(luma(rgb), 0.0, 1.0);
  float shMask = (1.0 - l) * (1.0 - l);
  float hiMask = l * l;
  rgb += shadows * 0.4 * shMask;
  rgb += highlights * 0.4 * hiMask;
  rgb += whites * 0.25 * smoothstep(0.5, 1.0, l);
  rgb += blacks * 0.25 * (1.0 - smoothstep(0.0, 0.5, l));

  // ---- contrast ----
  float con = contrast + mCon * m;
  rgb = (rgb - 0.5) * (1.0 + con * 0.8) + 0.5;

  // ---- dehaze ----
  if (dehaze != 0.0) {
    float a = dehaze * 0.25;
    rgb = (rgb - a * 0.5) / (1.0 - abs(a) * 0.6);
    float g = luma(rgb);
    rgb = mix(float3(g), rgb, 1.0 + dehaze * 0.25);
  }

  // ---- clarity / sharpen ----
  rgb += detailCoarse * clarity * 0.9;
  rgb += detailFine * sharpen * 1.6;

  // ---- vibrance / saturation ----
  float mx = max(rgb.r, max(rgb.g, rgb.b));
  float mn = min(rgb.r, min(rgb.g, rgb.b));
  float curSat = mx - mn;
  float g2 = luma(rgb);
  float satAmt = 1.0 + saturation + mSat * m + vibrance * (1.0 - curSat);
  rgb = mix(float3(g2), rgb, max(satAmt, 0.0));
  rgb = clamp(rgb, 0.0, 1.0);

  // ---- HSL colour mixer ----
  float3 hsl = rgb2hsl(rgb);
  if (hsl.y > 0.01) {
    float w0 = bandW(hsl.x, 0.0) + bandW(hsl.x, 360.0);
    float w1 = bandW(hsl.x, 30.0);
    float w2 = bandW(hsl.x, 60.0);
    float w3 = bandW(hsl.x, 120.0);
    float w4 = bandW(hsl.x, 180.0);
    float w5 = bandW(hsl.x, 240.0);
    float w6 = bandW(hsl.x, 285.0);
    float w7 = bandW(hsl.x, 325.0);
    float dh = w0 * hueS[0] + w1 * hueS[1] + w2 * hueS[2] + w3 * hueS[3] + w4 * hueS[4] + w5 * hueS[5] + w6 * hueS[6] + w7 * hueS[7];
    float ds = w0 * satS[0] + w1 * satS[1] + w2 * satS[2] + w3 * satS[3] + w4 * satS[4] + w5 * satS[5] + w6 * satS[6] + w7 * satS[7];
    float dl = w0 * lumS[0] + w1 * lumS[1] + w2 * lumS[2] + w3 * lumS[3] + w4 * lumS[4] + w5 * lumS[5] + w6 * lumS[6] + w7 * lumS[7];
    hsl.x = mod(hsl.x + dh * 30.0 + 360.0, 360.0);
    hsl.y = clamp(hsl.y * (1.0 + ds), 0.0, 1.0);
    hsl.z = clamp(hsl.z + dl * 0.25 * hsl.y, 0.0, 1.0);
    rgb = hsl2rgb(hsl);
  }

  // ---- tone curve ----
  rgb = float3(curveAt(rgb.r), curveAt(rgb.g), curveAt(rgb.b));

  // ---- vignette (post-crop) ----
  if (vignette != 0.0) {
    float d = distance(uv, float2(0.5)) * 1.4142;
    float s = smoothstep(0.35, 1.05, d);
    if (vignette < 0.0) { rgb *= 1.0 + vignette * s * 0.95; }
    else { rgb = mix(rgb, float3(1.0), vignette * s * 0.7); }
  }

  // ---- grain ----
  if (grain > 0.0) {
    float n = hash(floor(xy / max(srcPx, 1.0))) - 0.5;
    float lw = 1.0 - abs(2.0 * clamp(luma(rgb), 0.0, 1.0) - 1.0) * 0.6;
    rgb += n * grain * 0.3 * lw;
  }

  return half4(half3(clamp(rgb, 0.0, 1.0)), src.a);
}
`;
