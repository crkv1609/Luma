import { EditParams, MAX_SPOTS } from './params';
import { Layout } from './geometry';

// Must match the declaration order in shader.ts (the `image` child shader is not a uniform).
export const UNIFORM_ORDER = [
  'size', 'srcPx', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
  'temp', 'tint', 'vibrance', 'saturation', 'clarity', 'dehaze', 'sharpen', 'vignette', 'grain',
  'c0', 'c1', 'c2', 'c3', 'c4', 'hueS', 'satS', 'lumS',
  'maskType', 'maskPos', 'maskSize', 'maskAngle', 'maskFeather', 'maskInvert',
  'mExp', 'mCon', 'mSat', 'mTemp',
  'spotCount', 'spotDx', 'spotDy', 'spotSx', 'spotSy', 'spotR', 'spotF', 'spotM', 'spotO',
];

export type Uniforms = Record<string, number | number[]>;

export function buildUniforms(p: EditParams, L: Layout): Uniforms {
  const m = p.mask;
  const sp = (p.spots ?? []).slice(0, MAX_SPOTS);
  const pad = (f: (s: (typeof sp)[number]) => number) =>
    Array.from({ length: MAX_SPOTS }, (_, i) => (sp[i] ? f(sp[i]) : 0));
  return {
    size: [L.outW, L.outH],
    srcPx: L.f * L.k, // canvas pixels per source pixel
    exposure: p.exposure,
    contrast: p.contrast / 100,
    highlights: p.highlights / 100,
    shadows: p.shadows / 100,
    whites: p.whites / 100,
    blacks: p.blacks / 100,
    temp: p.temp / 100,
    tint: p.tint / 100,
    vibrance: p.vibrance / 100,
    saturation: p.saturation / 100,
    clarity: p.clarity / 100,
    dehaze: p.dehaze / 100,
    sharpen: p.sharpen / 100,
    vignette: p.vignette / 100,
    grain: p.grain / 100,
    c0: p.curve[0], c1: p.curve[1], c2: p.curve[2], c3: p.curve[3], c4: p.curve[4],
    hueS: p.hue.map((v) => v / 100),
    satS: p.sat.map((v) => v / 100),
    lumS: p.lum.map((v) => v / 100),
    maskType: m.type === 'linear' ? 1 : m.type === 'radial' ? 2 : m.type === 'brush' ? 3 : 0,
    maskPos: [m.cx, m.cy],
    maskSize: Math.max(m.size, 0.01),
    maskAngle: m.angle,
    maskFeather: Math.max(m.feather, 0.02),
    maskInvert: m.invert ? 1 : 0,
    mExp: m.exposure,
    mCon: m.contrast / 100,
    mSat: m.saturation / 100,
    mTemp: m.temp / 100,
    spotCount: sp.length,
    spotDx: pad((s) => s.x),
    spotDy: pad((s) => s.y),
    spotSx: pad((s) => s.sx),
    spotSy: pad((s) => s.sy),
    spotR: pad((s) => Math.max(s.r, 0.003)),
    spotF: pad((s) => Math.max(s.feather, 0.02)),
    spotM: pad((s) => (s.mode === 'heal' ? 1 : 0)),
    spotO: pad((s) => s.opacity),
  };
}

export function flattenUniforms(u: Uniforms): number[] {
  return UNIFORM_ORDER.flatMap((k) => {
    const v = u[k];
    return Array.isArray(v) ? v : [v as number];
  });
}
