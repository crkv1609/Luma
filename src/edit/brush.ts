import {
  Skia, BlendMode, BlurStyle, PaintStyle, StrokeCap, StrokeJoin, SkSurface, SkImage,
} from '@shopify/react-native-skia';
import { Stroke } from './params';

/**
 * Renders brush strokes into an offscreen alpha mask (white where painted).
 * Strokes are stored normalized, so the same strokes can be rendered at preview
 * or full export resolution. Rendering is incremental while a stroke grows.
 */
export class BrushMask {
  private surface: SkSurface | null = null;
  private w = 0;
  private h = 0;
  private cached: Stroke[] = [];
  private last: SkImage | null = null;

  private reset(w: number, h: number) {
    this.surface = Skia.Surface.MakeOffscreen(w, h);
    this.w = w;
    this.h = h;
    this.cached = [];
    this.last = null;
  }

  private draw(s: Stroke, fromPoint: number) {
    const canvas = this.surface!.getCanvas();
    const minDim = Math.min(this.w, this.h);
    const R = Math.max(s.r * minDim, 0.5);
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color('white'));
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(Math.max(R * 2 * (1 - 0.5 * s.feather), 1));
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
    paint.setBlendMode(s.erase ? BlendMode.DstOut : BlendMode.SrcOver);
    if (s.feather > 0.02) {
      paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, Math.max(R * s.feather * 0.5, 0.5), true));
    }
    const path = Skia.Path.Make();
    const n = s.pts.length / 2;
    const start = Math.max(0, Math.min(fromPoint, n - 1));
    path.moveTo(s.pts[start * 2] * this.w, s.pts[start * 2 + 1] * this.h);
    if (n - 1 === start) {
      path.lineTo(s.pts[start * 2] * this.w + 0.01, s.pts[start * 2 + 1] * this.h); // dot
    }
    for (let i = start + 1; i < n; i++) path.lineTo(s.pts[i * 2] * this.w, s.pts[i * 2 + 1] * this.h);
    canvas.drawPath(path, paint);
  }

  /** Returns an image of the mask (alpha channel = mask), or null if it can't be made. */
  sync(strokes: Stroke[], w: number, h: number): SkImage | null {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (!this.surface || w !== this.w || h !== this.h) this.reset(w, h);
    if (!this.surface) return null;

    // Can we keep what's already drawn and only add new segments?
    const c = this.cached;
    let incremental = strokes.length >= c.length && c.length <= strokes.length;
    for (let i = 0; incremental && i < c.length - 1; i++) if (strokes[i] !== c[i]) incremental = false;
    if (incremental && c.length > 0) {
      const a = c[c.length - 1];
      const b = strokes[c.length - 1];
      const same =
        a === b ||
        (b.pts.length >= a.pts.length && b.r === a.r && b.feather === a.feather && b.erase === a.erase &&
          b.pts[0] === a.pts[0] && b.pts[1] === a.pts[1]);
      if (!same) incremental = false;
    }

    let changed = false;
    if (!incremental) {
      this.surface.getCanvas().clear(Skia.Color('transparent'));
      strokes.forEach((s) => this.draw(s, 0));
      changed = true;
    } else {
      for (let i = Math.max(c.length - 1, 0); i < strokes.length; i++) {
        const prev = i < c.length ? c[i] : null;
        const prevN = prev ? prev.pts.length / 2 : 0;
        const nowN = strokes[i].pts.length / 2;
        if (!prev) { this.draw(strokes[i], 0); changed = true; }
        else if (nowN > prevN) { this.draw(strokes[i], prevN - 1); changed = true; }
      }
    }

    this.cached = strokes.slice();
    if (changed || !this.last) {
      this.surface.flush();
      this.last = this.surface.makeImageSnapshot();
    }
    return this.last;
  }
}

let emptyImg: SkImage | null = null;
/** 1x1 fully transparent image, used when no brush mask is active. */
export function emptyMaskImage(): SkImage {
  if (!emptyImg) {
    const s = Skia.Surface.MakeOffscreen(1, 1)!;
    s.getCanvas().clear(Skia.Color('transparent'));
    s.flush();
    emptyImg = s.makeImageSnapshot();
  }
  return emptyImg;
}
