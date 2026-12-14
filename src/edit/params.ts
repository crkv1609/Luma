export type Aspect = 'original' | '1:1' | '4:5' | '5:4' | '3:2' | '2:3' | '16:9' | '9:16';

export interface Geo {
  rot90: number; // 0..3 quarter turns clockwise
  straighten: number; // degrees, -45..45
  flipH: boolean;
  flipV: boolean;
  aspect: Aspect;
  zoom: number; // 1..3
}

/** One brush stroke. pts = flat [x0,y0,x1,y1,...] normalized to the cropped frame (0..1). */
export interface Stroke {
  pts: number[];
  r: number; // radius as a fraction of min(outW, outH)
  feather: number; // 0..1
  erase: boolean;
}

/** A healing / clone spot. All coordinates normalized to the cropped frame. */
export interface Spot {
  x: number; // destination (the blemish)
  y: number;
  sx: number; // source (where pixels are copied from)
  sy: number;
  r: number; // radius, fraction of min(outW, outH)
  feather: number; // 0.02..1
  mode: 'heal' | 'clone';
  opacity: number; // 0..1
}

export const MAX_SPOTS = 16;

export interface MaskParams {
  type: 'none' | 'linear' | 'radial' | 'brush';
  strokes: Stroke[];
  cx: number; // 0..1 position in the cropped frame
  cy: number;
  size: number; // radial radius (relative to image height)
  angle: number; // linear gradient direction, degrees
  feather: number; // 0.02..1
  invert: boolean;
  exposure: number; // EV
  contrast: number; // -100..100
  saturation: number;
  temp: number;
}

export interface EditParams {
  exposure: number; // EV -5..5
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temp: number;
  tint: number;
  vibrance: number;
  saturation: number;
  clarity: number;
  dehaze: number;
  sharpen: number;
  vignette: number;
  grain: number;
  curve: number[]; // 5 control points, outputs at x = 0, .25, .5, .75, 1
  hue: number[]; // 8 bands: red, orange, yellow, green, aqua, blue, purple, magenta
  sat: number[];
  lum: number[];
  mask: MaskParams;
  spots: Spot[];
  geo: Geo;
}

export const BANDS = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
export const BAND_COLORS = ['#e5484d', '#f08a24', '#e9c46a', '#46a758', '#2ec4b6', '#3e63dd', '#8e4ec6', '#d6409f'];

export const DEFAULT_GEO: Geo = { rot90: 0, straighten: 0, flipH: false, flipV: false, aspect: 'original', zoom: 1 };

export const DEFAULT_MASK: MaskParams = {
  type: 'none', strokes: [], cx: 0.5, cy: 0.5, size: 0.4, angle: 90, feather: 0.3, invert: false,
  exposure: 0, contrast: 0, saturation: 0, temp: 0,
};

export const DEFAULT_PARAMS: EditParams = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temp: 0, tint: 0, vibrance: 0, saturation: 0,
  clarity: 0, dehaze: 0, sharpen: 0, vignette: 0, grain: 0,
  curve: [0, 0.25, 0.5, 0.75, 1],
  hue: [0, 0, 0, 0, 0, 0, 0, 0],
  sat: [0, 0, 0, 0, 0, 0, 0, 0],
  lum: [0, 0, 0, 0, 0, 0, 0, 0],
  mask: DEFAULT_MASK,
  spots: [],
  geo: DEFAULT_GEO,
};

export function cloneParams(p: EditParams): EditParams {
  return JSON.parse(JSON.stringify(p));
}

/** Fills in fields missing from edits saved by older versions of the app. */
export function normalizeParams(p?: Partial<EditParams> | null): EditParams {
  const src = cloneParams((p ?? DEFAULT_PARAMS) as EditParams);
  return {
    ...cloneParams(DEFAULT_PARAMS),
    ...src,
    mask: { ...cloneParams(DEFAULT_PARAMS).mask, ...(src.mask ?? {}), strokes: src.mask?.strokes ?? [] },
    geo: { ...DEFAULT_GEO, ...(src.geo ?? {}) },
    spots: src.spots ?? [],
  };
}

export function isEdited(p: EditParams): boolean {
  return JSON.stringify(normalizeParams(p)) !== JSON.stringify(DEFAULT_PARAMS);
}

/** Preset = partial look. Geometry and mask are never touched by presets. */
export type Preset = { name: string; values: Partial<EditParams> };

export const BUILTIN_PRESETS: Preset[] = [
  { name: 'Vivid', values: { contrast: 18, vibrance: 40, saturation: 12, clarity: 15, shadows: 10 } },
  { name: 'Matte', values: { contrast: -12, blacks: 35, highlights: -15, saturation: -8, curve: [0.07, 0.27, 0.5, 0.74, 0.95] } },
  { name: 'B&W', values: { saturation: -100, vibrance: 0, contrast: 22, clarity: 20 } },
  { name: 'B&W High Key', values: { saturation: -100, exposure: 0.4, contrast: -10, whites: 30, shadows: 30 } },
  { name: 'Warm Film', values: { temp: 22, tint: 5, contrast: 8, saturation: -8, grain: 25, vignette: -15, curve: [0.04, 0.26, 0.52, 0.76, 0.97] } },
  { name: 'Cool Fade', values: { temp: -20, tint: -4, contrast: -8, blacks: 25, saturation: -12, curve: [0.06, 0.26, 0.5, 0.74, 0.96] } },
  { name: 'Cinematic', values: { contrast: 20, highlights: -25, shadows: 15, temp: 8, vibrance: 15, dehaze: 12, vignette: -25, clarity: 10 } },
  { name: 'Portrait Soft', values: { clarity: -22, highlights: -12, shadows: 14, temp: 6, vibrance: 10, exposure: 0.15 } },
  { name: 'Punchy HDR', values: { contrast: 25, highlights: -60, shadows: 60, clarity: 40, dehaze: 15, vibrance: 25 } },
  { name: 'Sunset Glow', values: { temp: 30, tint: 8, vibrance: 35, saturation: 8, contrast: 10, highlights: -20 } },
];

export function applyPreset(base: EditParams, preset: Partial<EditParams>): EditParams {
  const keep = { mask: base.mask, geo: base.geo, spots: base.spots };
  return { ...cloneParams(DEFAULT_PARAMS), ...cloneParams(preset as EditParams), ...keep };
}
