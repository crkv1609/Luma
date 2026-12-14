import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, Pressable, ScrollView, StyleSheet, Alert, TextInput, ActivityIndicator, LayoutChangeEvent,
} from 'react-native';
import { useStore, photoUri } from '../store';
import {
  EditParams, DEFAULT_PARAMS, DEFAULT_GEO, BUILTIN_PRESETS, applyPreset, cloneParams, normalizeParams,
  BANDS, BAND_COLORS, Aspect, MaskParams, Geo, Stroke, Spot, MAX_SPOTS,
} from '../edit/params';
import { getLayout } from '../edit/geometry';
import { TouchLayer } from '../ui/TouchLayer';
import { exportPhoto } from '../edit/render';
import { EditCanvas } from '../ui/EditCanvas';
import { SliderRow } from '../ui/SliderRow';
import { ToneCurve } from '../ui/ToneCurve';
import { C } from '../ui/theme';

const TABS = ['Presets', 'Light', 'Color', 'Mixer', 'Curve', 'Detail', 'Effects', 'Mask', 'Heal', 'Crop', 'Info'] as const;
type Tab = (typeof TABS)[number];
const ASPECTS: Aspect[] = ['original', '1:1', '4:5', '5:4', '3:2', '2:3', '16:9', '9:16'];

export function Editor({ id, onClose }: { id: string; onClose: () => void }) {
  const photo = useStore((s) => s.photos.find((p) => p.id === id));
  const { albums, presets, clipboard } = useStore();
  const st = useStore.getState;

  const [params, setParams] = useState<EditParams>(() => normalizeParams(photo?.edits));
  const [past, setPast] = useState<EditParams[]>([]);
  const [future, setFuture] = useState<EditParams[]>([]);
  const [tab, setTab] = useState<Tab>('Light');
  const [bypass, setBypass] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [band, setBand] = useState(0);
  const [presetName, setPresetName] = useState('');
  const [tagText, setTagText] = useState('');
  const [busy, setBusy] = useState(false);
  // brush tool
  const [brushSize, setBrushSize] = useState(0.06);
  const [brushFeather, setBrushFeather] = useState(0.5);
  const [erase, setErase] = useState(false);
  const [showMask, setShowMask] = useState(true);
  // heal / clone tool
  const [healMode, setHealMode] = useState<'heal' | 'clone'>('heal');
  const [healSize, setHealSize] = useState(0.05);
  const [healFeather, setHealFeather] = useState(0.4);
  const [healOpacity, setHealOpacity] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const strokeRef = useRef<{ base: Stroke[]; cur: Stroke } | null>(null);
  const dragRef = useRef<{ target: { i: number; part: 'src' | 'dst' } | null; x0: number; y0: number; moved: boolean } | null>(null);

  const paramsRef = useRef(params);
  paramsRef.current = params;
  const gestureStart = useRef<EditParams | null>(null);

  // Persist edits (debounced) and on close.
  useEffect(() => {
    const t = setTimeout(() => st().setEdits(id, params), 350);
    return () => clearTimeout(t);
  }, [params]);
  useEffect(() => () => st().setEdits(id, paramsRef.current), []);

  /** Live (slider drag) change: no history entry until commit(). */
  const live = useCallback((patch: Partial<EditParams>) => {
    if (!gestureStart.current) gestureStart.current = cloneParams(paramsRef.current);
    setParams((p) => ({ ...p, ...patch }));
  }, []);

  const commit = useCallback(() => {
    const start = gestureStart.current;
    gestureStart.current = null;
    if (start && JSON.stringify(start) !== JSON.stringify(paramsRef.current)) {
      setPast((h) => [...h.slice(-49), start]);
      setFuture([]);
    }
  }, []);

  /** One-shot change (buttons): records history immediately. */
  const apply = useCallback((next: EditParams) => {
    setPast((h) => [...h.slice(-49), cloneParams(paramsRef.current)]);
    setFuture([]);
    setParams(next);
  }, []);

  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [cloneParams(params), ...f]);
    setParams(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((h) => [...h, cloneParams(params)]);
    setParams(future[0]);
    setFuture(future.slice(1));
  };

  if (!photo) return null;

  const num = (key: keyof EditParams, label: string, min: number, max: number, step = 1, def = 0, decimals = 0) => (
    <SliderRow
      key={key}
      label={label}
      value={params[key] as number}
      min={min} max={max} step={step} def={def} decimals={decimals}
      onChange={(v) => live({ [key]: v } as any)}
      onCommit={commit}
    />
  );

  const setGeo = (g: Partial<Geo>) => apply({ ...params, geo: { ...params.geo, ...g } });
  const liveGeo = (g: Partial<Geo>) => live({ geo: { ...paramsRef.current.geo, ...g } });
  const liveMask = (m: Partial<MaskParams>) => live({ mask: { ...paramsRef.current.mask, ...m } });
  const setMask = (m: Partial<MaskParams>) => apply({ ...params, mask: { ...params.mask, ...m } });

  const setArr = (key: 'hue' | 'sat' | 'lum', i: number, v: number) => {
    const arr = [...(paramsRef.current[key] as number[])];
    arr[i] = v;
    live({ [key]: arr } as any);
  };

  const doExport = () => {
    const run = async (edge?: number) => {
      setBusy(true);
      try {
        const r = await exportPhoto(photoUri(photo), params, edge);
        Alert.alert('Saved to Photos', `${r.width} × ${r.height}px`);
      } catch (e: any) {
        Alert.alert('Export failed', String(e?.message || e));
      } finally {
        setBusy(false);
      }
    };
    Alert.alert('Export', 'Choose a size', [
      { text: 'Full size', onPress: () => run() },
      { text: '2048 px', onPress: () => run(2048) },
      { text: '1080 px', onPress: () => run(1080) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const lay = box.w > 0 ? getLayout(photo.width, photo.height, params.geo, box.w, box.h) : null;
  const minDim = lay ? Math.min(lay.outW, lay.outH) : 1;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const brushActive = tab === 'Mask' && params.mask.type === 'brush';
  const healActive = tab === 'Heal';

  // ---- brush painting ----
  const brushDown = (x: number, y: number) => {
    if (!lay) return;
    const base = paramsRef.current.mask.strokes ?? [];
    const cur: Stroke = { pts: [clamp01(x / lay.outW), clamp01(y / lay.outH)], r: brushSize, feather: brushFeather, erase };
    strokeRef.current = { base, cur };
    live({ mask: { ...paramsRef.current.mask, strokes: [...base, cur] } });
  };
  const brushMove = (x: number, y: number) => {
    const sr = strokeRef.current;
    if (!sr || !lay) return;
    const nx = clamp01(x / lay.outW);
    const ny = clamp01(y / lay.outH);
    const n = sr.cur.pts.length;
    const moved = Math.hypot((nx - sr.cur.pts[n - 2]) * lay.outW, (ny - sr.cur.pts[n - 1]) * lay.outH);
    if (moved < Math.max(2, sr.cur.r * minDim * 0.25)) return;
    sr.cur = { ...sr.cur, pts: [...sr.cur.pts, nx, ny] };
    live({ mask: { ...paramsRef.current.mask, strokes: [...sr.base, sr.cur] } });
  };
  const brushUp = () => { strokeRef.current = null; commit(); };

  // ---- heal / clone spots ----
  const healDown = (x: number, y: number) => {
    if (!lay) return;
    const spots = paramsRef.current.spots;
    const nx = x / lay.outW;
    const ny = y / lay.outH;
    const dist = (ax: number, ay: number) => Math.hypot((ax - nx) * lay.outW, (ay - ny) * lay.outH);
    let target: { i: number; part: 'src' | 'dst' } | null = null;
    if (sel != null && spots[sel]) {
      const sp = spots[sel];
      if (dist(sp.sx, sp.sy) < 32) target = { i: sel, part: 'src' };
      else if (dist(sp.x, sp.y) < Math.max(32, sp.r * minDim)) target = { i: sel, part: 'dst' };
    }
    if (!target) {
      for (let i = spots.length - 1; i >= 0; i--) {
        if (dist(spots[i].x, spots[i].y) < Math.max(28, spots[i].r * minDim)) { target = { i, part: 'dst' }; break; }
      }
    }
    dragRef.current = { target, x0: x, y0: y, moved: false };
    if (target) setSel(target.i);
  };
  const healMove = (x: number, y: number) => {
    const d = dragRef.current;
    if (!d || !lay) return;
    if (Math.hypot(x - d.x0, y - d.y0) > 6) d.moved = true;
    if (!d.target || !d.moved) return;
    const nx = clamp01(x / lay.outW);
    const ny = clamp01(y / lay.outH);
    const t = d.target;
    live({
      spots: paramsRef.current.spots.map((sp, i) =>
        i !== t.i ? sp
          : t.part === 'src' ? { ...sp, sx: nx, sy: ny }
          : { ...sp, x: nx, y: ny, sx: clamp01(sp.sx + (nx - sp.x)), sy: clamp01(sp.sy + (ny - sp.y)) }),
    });
  };
  const healUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || !lay) return;
    if (d.target) { commit(); return; }
    if (d.moved) return;
    const spots = paramsRef.current.spots;
    if (spots.length >= MAX_SPOTS) { Alert.alert('Spot limit reached', `Up to ${MAX_SPOTS} spots per photo.`); return; }
    const nx = clamp01(d.x0 / lay.outW);
    const ny = clamp01(d.y0 / lay.outH);
    // Default source: just beside the spot, on the side with more room.
    const dir = nx < 0.5 ? 1 : -1;
    const sx = clamp01(nx + (dir * healSize * minDim * 2.6) / lay.outW);
    const spot: Spot = { x: nx, y: ny, sx, sy: ny, r: healSize, feather: healFeather, mode: healMode, opacity: healOpacity };
    apply({ ...paramsRef.current, spots: [...spots, spot] });
    setSel(spots.length);
  };
  const updSpot = (patch: Partial<Spot>) => {
    if (sel == null || !paramsRef.current.spots[sel]) return;
    live({ spots: paramsRef.current.spots.map((sp, i) => (i === sel ? { ...sp, ...patch } : sp)) });
  };
  const selSpot = sel != null ? params.spots[sel] : undefined;

  const shown = bypass ? { ...DEFAULT_PARAMS, geo: params.geo } : params;

  const renderPanel = () => {
    switch (tab) {
      case 'Presets':
        return (
          <View style={{ padding: 12 }}>
            <View style={s.chipWrap}>
              <Chip label="Original" onPress={() => apply({ ...cloneParams(DEFAULT_PARAMS), geo: params.geo, mask: params.mask, spots: params.spots })} />
              {BUILTIN_PRESETS.map((p) => (
                <Chip key={p.name} label={p.name} onPress={() => apply(applyPreset(params, p.values))} />
              ))}
            </View>
            {presets.length > 0 && <Text style={s.section}>My presets (long-press to delete)</Text>}
            <View style={s.chipWrap}>
              {presets.map((p) => (
                <Chip
                  key={p.name}
                  label={p.name}
                  onPress={() => apply(applyPreset(params, p.values))}
                  onLongPress={() => Alert.alert('Delete preset?', p.name, [
                    { text: 'Delete', style: 'destructive', onPress: () => st().deletePreset(p.name) },
                    { text: 'Cancel', style: 'cancel' },
                  ])}
                />
              ))}
            </View>
            <Text style={s.section}>Save current look as preset</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={s.input} placeholder="Preset name" placeholderTextColor={C.dim}
                value={presetName} onChangeText={setPresetName}
              />
              <Pressable
                style={s.btn}
                onPress={() => {
                  if (!presetName.trim()) return;
                  st().savePreset(presetName.trim(), params);
                  setPresetName('');
                }}
              >
                <Text style={s.btnText}>Save</Text>
              </Pressable>
            </View>
          </View>
        );

      case 'Light':
        return (
          <>
            {num('exposure', 'Exposure', -5, 5, 0.05, 0, 2)}
            {num('contrast', 'Contrast', -100, 100)}
            {num('highlights', 'Highlights', -100, 100)}
            {num('shadows', 'Shadows', -100, 100)}
            {num('whites', 'Whites', -100, 100)}
            {num('blacks', 'Blacks', -100, 100)}
          </>
        );

      case 'Color':
        return (
          <>
            {num('temp', 'Temperature', -100, 100)}
            {num('tint', 'Tint', -100, 100)}
            {num('vibrance', 'Vibrance', -100, 100)}
            {num('saturation', 'Saturation', -100, 100)}
          </>
        );

      case 'Mixer':
        return (
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 10, gap: 10 }}>
              {BANDS.map((b, i) => (
                <Pressable key={b} onPress={() => setBand(i)} style={[s.swatch, { backgroundColor: BAND_COLORS[i] }, band === i && s.swatchOn]} />
              ))}
            </ScrollView>
            <Text style={[s.section, { paddingHorizontal: 14 }]}>{BANDS[band]}</Text>
            <SliderRow label="Hue" color={BAND_COLORS[band]} value={params.hue[band]} min={-100} max={100}
              onChange={(v) => setArr('hue', band, v)} onCommit={commit} />
            <SliderRow label="Saturation" color={BAND_COLORS[band]} value={params.sat[band]} min={-100} max={100}
              onChange={(v) => setArr('sat', band, v)} onCommit={commit} />
            <SliderRow label="Luminance" color={BAND_COLORS[band]} value={params.lum[band]} min={-100} max={100}
              onChange={(v) => setArr('lum', band, v)} onCommit={commit} />
          </View>
        );

      case 'Curve':
        return (
          <View>
            <ToneCurve
              points={params.curve}
              onChange={(i, v) => {
                const c = [...paramsRef.current.curve];
                c[i] = v;
                live({ curve: c });
              }}
              onCommit={commit}
            />
            <Pressable style={[s.btn, { alignSelf: 'center', marginBottom: 10 }]} onPress={() => apply({ ...params, curve: [...DEFAULT_PARAMS.curve] })}>
              <Text style={s.btnText}>Reset curve</Text>
            </Pressable>
          </View>
        );

      case 'Detail':
        return (
          <>
            {num('clarity', 'Clarity', -100, 100)}
            {num('dehaze', 'Dehaze', -100, 100)}
            {num('sharpen', 'Sharpening', 0, 100)}
          </>
        );

      case 'Effects':
        return (
          <>
            {num('vignette', 'Vignette', -100, 100)}
            {num('grain', 'Grain', 0, 100)}
          </>
        );

      case 'Mask': {
        const m = params.mask;
        return (
          <View>
            <View style={[s.chipWrap, { padding: 12 }]}>
              {(['none', 'linear', 'radial', 'brush'] as const).map((t) => (
                <Chip key={t} label={t === 'none' ? 'Off' : t === 'linear' ? 'Linear' : t === 'radial' ? 'Radial' : 'Brush'}
                  active={m.type === t} onPress={() => setMask({ type: t })} />
              ))}
              {m.type !== 'none' && <Chip label={m.invert ? 'Inverted' : 'Invert'} active={m.invert} onPress={() => setMask({ invert: !m.invert })} />}
            </View>
            {m.type === 'brush' && (
              <>
                <View style={[s.chipWrap, { paddingHorizontal: 12, paddingBottom: 6 }]}>
                  <Chip label="Paint" active={!erase} onPress={() => setErase(false)} />
                  <Chip label="Erase" active={erase} onPress={() => setErase(true)} />
                  <Chip label={showMask ? 'Overlay on' : 'Overlay off'} active={showMask} onPress={() => setShowMask(!showMask)} />
                  <Chip label="Undo stroke" onPress={() => {
                    if (m.strokes.length) apply({ ...params, mask: { ...m, strokes: m.strokes.slice(0, -1) } });
                  }} />
                  <Chip label="Clear" onPress={() => apply({ ...params, mask: { ...m, strokes: [] } })} />
                </View>
                <Text style={[s.dim, { paddingHorizontal: 14 }]}>Paint on the photo to choose where the adjustments below apply.</Text>
                <SliderRow label="Brush size" value={brushSize} min={0.01} max={0.25} step={0.005} def={0.06} decimals={3}
                  onChange={setBrushSize} onCommit={() => {}} />
                <SliderRow label="Brush feather" value={brushFeather} min={0} max={1} step={0.01} def={0.5} decimals={2}
                  onChange={setBrushFeather} onCommit={() => {}} />
              </>
            )}
            {m.type !== 'none' && (
              <>
                {(m.type === 'linear' || m.type === 'radial') && (
                  <>
                    <SliderRow label="Position X" value={m.cx} min={0} max={1} step={0.01} def={0.5} decimals={2} onChange={(v) => liveMask({ cx: v })} onCommit={commit} />
                    <SliderRow label="Position Y" value={m.cy} min={0} max={1} step={0.01} def={0.5} decimals={2} onChange={(v) => liveMask({ cy: v })} onCommit={commit} />
                  </>
                )}
                {m.type === 'linear' && (
                  <SliderRow label="Angle" value={m.angle} min={0} max={360} def={90} onChange={(v) => liveMask({ angle: v })} onCommit={commit} />
                )}
                {m.type === 'radial' && (
                  <SliderRow label="Size" value={m.size} min={0.05} max={1.2} step={0.01} def={0.4} decimals={2} onChange={(v) => liveMask({ size: v })} onCommit={commit} />
                )}
                {m.type !== 'brush' && (
                  <SliderRow label="Feather" value={m.feather} min={0.02} max={1} step={0.01} def={0.3} decimals={2} onChange={(v) => liveMask({ feather: v })} onCommit={commit} />
                )}
                <Text style={[s.section, { paddingHorizontal: 14 }]}>Local adjustments</Text>
                <SliderRow label="Exposure" value={m.exposure} min={-3} max={3} step={0.05} decimals={2} onChange={(v) => liveMask({ exposure: v })} onCommit={commit} />
                <SliderRow label="Contrast" value={m.contrast} min={-100} max={100} onChange={(v) => liveMask({ contrast: v })} onCommit={commit} />
                <SliderRow label="Saturation" value={m.saturation} min={-100} max={100} onChange={(v) => liveMask({ saturation: v })} onCommit={commit} />
                <SliderRow label="Temperature" value={m.temp} min={-100} max={100} onChange={(v) => liveMask({ temp: v })} onCommit={commit} />
                <Text style={[s.dim, { paddingHorizontal: 14, marginTop: 8 }]}>Masks follow the crop frame, so set your crop first.</Text>
              </>
            )}
          </View>
        );
      }

      case 'Heal':
        return (
          <View>
            <View style={[s.chipWrap, { padding: 12 }]}>
              <Chip label="Heal" active={(selSpot?.mode ?? healMode) === 'heal'}
                onPress={() => { setHealMode('heal'); if (selSpot) apply({ ...params, spots: params.spots.map((sp, i) => (i === sel ? { ...sp, mode: 'heal' } : sp)) }); }} />
              <Chip label="Clone" active={(selSpot?.mode ?? healMode) === 'clone'}
                onPress={() => { setHealMode('clone'); if (selSpot) apply({ ...params, spots: params.spots.map((sp, i) => (i === sel ? { ...sp, mode: 'clone' } : sp)) }); }} />
              <Chip label="Delete spot" onPress={() => {
                if (sel == null) return;
                apply({ ...params, spots: params.spots.filter((_, i) => i !== sel) });
                setSel(null);
              }} />
              <Chip label="Clear all" onPress={() => { apply({ ...params, spots: [] }); setSel(null); }} />
            </View>
            <Text style={[s.dim, { paddingHorizontal: 14 }]}>
              Tap a blemish to remove it. Drag the white circle to move the spot, or the blue circle to choose which area is copied.
              {' '}{params.spots.length}/{MAX_SPOTS} spots. Do this after cropping.
            </Text>
            <SliderRow label="Size" value={selSpot?.r ?? healSize} min={0.01} max={0.2} step={0.005} def={0.05} decimals={3}
              onChange={(v) => { setHealSize(v); updSpot({ r: v }); }} onCommit={commit} />
            <SliderRow label="Feather" value={selSpot?.feather ?? healFeather} min={0.02} max={1} step={0.01} def={0.4} decimals={2}
              onChange={(v) => { setHealFeather(v); updSpot({ feather: v }); }} onCommit={commit} />
            <SliderRow label="Opacity" value={selSpot?.opacity ?? healOpacity} min={0} max={1} step={0.01} def={1} decimals={2}
              onChange={(v) => { setHealOpacity(v); updSpot({ opacity: v }); }} onCommit={commit} />
          </View>
        );

      case 'Crop': {
        const g = params.geo;
        return (
          <View>
            <View style={[s.chipWrap, { padding: 12 }]}>
              {ASPECTS.map((a) => (
                <Chip key={a} label={a === 'original' ? 'Original' : a} active={g.aspect === a} onPress={() => setGeo({ aspect: a })} />
              ))}
            </View>
            <View style={[s.chipWrap, { paddingHorizontal: 12, paddingBottom: 8 }]}>
              <Chip label="⟲ 90°" onPress={() => setGeo({ rot90: (g.rot90 + 3) % 4 })} />
              <Chip label="⟳ 90°" onPress={() => setGeo({ rot90: (g.rot90 + 1) % 4 })} />
              <Chip label="Flip H" active={g.flipH} onPress={() => setGeo({ flipH: !g.flipH })} />
              <Chip label="Flip V" active={g.flipV} onPress={() => setGeo({ flipV: !g.flipV })} />
              <Chip label="Reset" onPress={() => setGeo({ ...DEFAULT_GEO })} />
            </View>
            <SliderRow label="Straighten" value={g.straighten} min={-45} max={45} step={0.1} decimals={1} onChange={(v) => liveGeo({ straighten: v })} onCommit={commit} />
            <SliderRow label="Zoom" value={g.zoom} min={1} max={3} step={0.01} def={1} decimals={2} onChange={(v) => liveGeo({ zoom: v })} onCommit={commit} />
          </View>
        );
      }

      case 'Info':
        return (
          <View style={{ padding: 12 }}>
            <Text style={s.section}>Rating</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} onPress={() => st().setRating([id], photo.rating === n ? 0 : n)}>
                  <Text style={{ fontSize: 28, color: n <= photo.rating ? C.gold : C.line }}>★</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.section}>Flag</Text>
            <View style={[s.chipWrap, { marginBottom: 12 }]}>
              <Chip label="⚑ Pick" active={photo.flag === 'pick'} onPress={() => st().setFlag([id], photo.flag === 'pick' ? 'none' : 'pick')} />
              <Chip label="✕ Reject" active={photo.flag === 'reject'} onPress={() => st().setFlag([id], photo.flag === 'reject' ? 'none' : 'reject')} />
            </View>
            <Text style={s.section}>Tags</Text>
            <View style={s.chipWrap}>
              {photo.tags.map((t) => (
                <Chip key={t} label={`#${t}  ✕`} onPress={() => st().removeTag(id, t)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8 }}>
              <TextInput style={s.input} placeholder="Add tag" placeholderTextColor={C.dim} value={tagText}
                onChangeText={setTagText} autoCapitalize="none"
                onSubmitEditing={() => { st().addTag(id, tagText); setTagText(''); }} />
              <Pressable style={s.btn} onPress={() => { st().addTag(id, tagText); setTagText(''); }}>
                <Text style={s.btnText}>Add</Text>
              </Pressable>
            </View>
            {albums.length > 0 && <Text style={s.section}>Albums</Text>}
            <View style={s.chipWrap}>
              {albums.map((a) => (
                <Chip key={a.id} label={a.name} active={a.photoIds.includes(id)} onPress={() => st().toggleInAlbum(a.id, [id])} />
              ))}
            </View>
            <Text style={[s.section, { marginTop: 14 }]}>Settings</Text>
            <View style={s.chipWrap}>
              <Chip label="Copy settings" onPress={() => st().copyEdits(id)} />
              <Chip label={clipboard ? 'Paste settings' : 'Paste (empty)'} onPress={() => {
                if (!clipboard) return;
                apply({ ...normalizeParams(clipboard), geo: params.geo, mask: params.mask, spots: params.spots });
              }} />
              <Chip label="Reset all" onPress={() => Alert.alert('Reset all edits?', undefined, [
                { text: 'Reset', style: 'destructive', onPress: () => { setSel(null); apply(cloneParams(DEFAULT_PARAMS)); } },
                { text: 'Cancel', style: 'cancel' },
              ])} />
            </View>
            <Text style={[s.dim, { marginTop: 14 }]}>{photo.width} × {photo.height}px</Text>
          </View>
        );
    }
  };

  return (
    <View style={s.root}>
      <View style={s.top}>
        <Pressable onPress={onClose} hitSlop={10}><Text style={s.topBtn}>‹ Library</Text></Pressable>
        <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
          <Pressable onPress={undo} hitSlop={8}><Text style={[s.topBtn, !past.length && s.off]}>↶</Text></Pressable>
          <Pressable onPress={redo} hitSlop={8}><Text style={[s.topBtn, !future.length && s.off]}>↷</Text></Pressable>
          <Pressable onPressIn={() => setBypass(true)} onPressOut={() => setBypass(false)} hitSlop={8}>
            <Text style={[s.topBtn, bypass && { color: C.accent }]}>◐</Text>
          </Pressable>
          <Pressable onPress={doExport} hitSlop={8}><Text style={[s.topBtn, { color: C.accent }]}>Export</Text></Pressable>
        </View>
      </View>

      <View style={s.canvasWrap} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {box.w > 0 && (
          <EditCanvas uri={photoUri(photo)} params={shown} boxW={box.w} boxH={box.h} showMask={brushActive && showMask && !bypass} />
        )}
        {lay && (brushActive || healActive) && (
          <TouchLayer
            style={{ left: (box.w - lay.outW) / 2, top: (box.h - lay.outH) / 2, width: lay.outW, height: lay.outH }}
            onDown={brushActive ? brushDown : healDown}
            onMove={brushActive ? brushMove : healMove}
            onUp={brushActive ? brushUp : healUp}
          >
            {healActive && params.spots.map((sp, i) => {
              const R = Math.max(sp.r * minDim, 6);
              const on = i === sel;
              return (
                <React.Fragment key={i}>
                  <View pointerEvents="none" style={{
                    position: 'absolute', left: sp.x * lay.outW - R, top: sp.y * lay.outH - R, width: R * 2, height: R * 2,
                    borderRadius: R, borderWidth: on ? 2.5 : 1.5, borderColor: on ? '#fff' : 'rgba(255,255,255,0.6)',
                  }} />
                  {on && (
                    <View pointerEvents="none" style={{
                      position: 'absolute', left: sp.sx * lay.outW - R, top: sp.sy * lay.outH - R, width: R * 2, height: R * 2,
                      borderRadius: R, borderWidth: 2.5, borderColor: C.accent, borderStyle: 'dashed',
                    }} />
                  )}
                </React.Fragment>
              );
            })}
          </TouchLayer>
        )}
        {busy && (
          <View style={s.busy}><ActivityIndicator color="#fff" size="large" /><Text style={{ color: '#fff', marginTop: 8 }}>Exporting…</Text></View>
        )}
      </View>

      <View style={s.tabs}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }}>
          {TABS.map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={s.tab}>
              <Text style={[s.tabText, tab === t && { color: C.accent }]}>{t}</Text>
              {tab === t && <View style={s.tabBar} />}
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView style={s.panel} keyboardShouldPersistTaps="handled">
        {renderPanel()}
        <View style={{ height: 30 }} />
      </ScrollView>
    </View>
  );
}

function Chip({ label, onPress, onLongPress, active }: { label: string; onPress: () => void; onLongPress?: () => void; active?: boolean }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[s.chip, active && { backgroundColor: C.accent }]}>
      <Text style={[s.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingTop: 54, paddingBottom: 10 },
  topBtn: { color: C.text, fontSize: 17 },
  off: { opacity: 0.3 },
  canvasWrap: { flex: 1, backgroundColor: '#000' },
  busy: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  tabs: { backgroundColor: C.panel, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  tab: { paddingHorizontal: 12, paddingVertical: 12, alignItems: 'center' },
  tabText: { color: C.dim, fontSize: 14, fontWeight: '600' },
  tabBar: { height: 2, backgroundColor: C.accent, width: '100%', marginTop: 4, borderRadius: 1 },
  panel: { height: 250, backgroundColor: C.panel },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: C.card, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  chipText: { color: C.text, fontSize: 14 },
  section: { color: C.dim, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 12, marginBottom: 8 },
  dim: { color: C.dim, fontSize: 13 },
  input: { flex: 1, backgroundColor: C.card, color: C.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  btn: { backgroundColor: C.card, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 10, paddingVertical: 9 },
  btnText: { color: C.text, fontWeight: '600' },
  swatch: { width: 30, height: 30, borderRadius: 15, opacity: 0.75 },
  swatchOn: { opacity: 1, borderWidth: 3, borderColor: '#fff' },
});
