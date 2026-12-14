import { Geo } from './params';

const ASPECT: Record<string, number | null> = {
  original: null, '1:1': 1, '4:5': 0.8, '5:4': 1.25, '3:2': 1.5, '2:3': 2 / 3, '16:9': 16 / 9, '9:16': 9 / 16,
};

export interface Layout {
  outW: number;
  outH: number;
  f: number; // full-res crop px -> output px
  k: number; // extra scale so rotated image always covers the crop
  theta: number; // radians, quarter turns + straighten
  flipX: number;
  flipY: number;
  iw: number;
  ih: number;
}

/**
 * Computes how the source image maps onto the output canvas.
 * Pass boxW/boxH for an on-screen preview, or maxEdge (px) for export.
 */
export function getLayout(iw: number, ih: number, geo: Geo, boxW: number, boxH: number, maxEdge?: number): Layout {
  const odd = geo.rot90 % 2 === 1;
  const bw = odd ? ih : iw;
  const bh = odd ? iw : ih;
  const r = ASPECT[geo.aspect] ?? bw / bh;
  let fw: number, fh: number;
  if (r >= bw / bh) { fw = bw; fh = bw / r; } else { fh = bh; fw = bh * r; }

  const a = Math.abs((geo.straighten * Math.PI) / 180);
  const k =
    Math.max((fw * Math.cos(a) + fh * Math.sin(a)) / bw, (fw * Math.sin(a) + fh * Math.cos(a)) / bh) *
    Math.max(1, geo.zoom);

  let f = Math.min(boxW / fw, boxH / fh);
  if (maxEdge) f = Math.min(1, maxEdge / Math.max(fw, fh));

  return {
    outW: Math.max(1, Math.round(fw * f)),
    outH: Math.max(1, Math.round(fh * f)),
    f, k,
    theta: (geo.rot90 * Math.PI) / 2 + (geo.straighten * Math.PI) / 180,
    flipX: geo.flipH ? -1 : 1,
    flipY: geo.flipV ? -1 : 1,
    iw, ih,
  };
}
