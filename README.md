# Lumen – a Lightroom-style photo editor (React Native / Expo)

GPU-accelerated editing with `@shopify/react-native-skia` (one SkSL shader does all the adjustments, so sliders update in real time and export uses the exact same pipeline).

## Run it

```bash
npm install
npx expo install --fix     # aligns native module versions with your Expo SDK
npx expo start             # scan the QR code with Expo Go (iOS / Android)
```

Saving exports to the camera roll works best in a development build on Android (`npx expo run:android`); Expo Go on Android restricts media-library writes.

## What's included

**Library** – import (multi-select), grid, star ratings, pick/reject flags, tags + tag search, albums, filters (rating/flag/album), multi-select actions, copy / paste edit settings, edited badge.

**Light** – exposure, contrast, highlights, shadows, whites, blacks.
**Color** – temperature, tint, vibrance, saturation.
**Mixer** – HSL per colour (8 bands: hue / saturation / luminance).
**Curve** – draggable 5-point tone curve.
**Detail** – clarity, dehaze, sharpening.
**Effects** – post-crop vignette, film grain.
**Mask** – linear, radial and **brush** masks (paint / erase, size, feather, red overlay, undo stroke) with local exposure / contrast / saturation / temperature, feather, invert.
**Heal** – tap-to-remove **healing and clone spots** (up to 16): drag the white circle to move a spot, the blue circle to pick the source area; size / feather / opacity per spot. Heal mode colour-matches the copied pixels to their surroundings.
**Crop** – aspect ratios, 90° rotate, straighten, flip H/V, zoom.
**Presets** – 10 built-in looks, save/delete your own.
**Editor** – undo / redo (50 steps), hold ◐ for before/after, non-destructive edits (originals untouched), export full size / 2048 / 1080.

## Not included (honest list)

RAW decoding (DNG/CR3/ARW), AI features (generative remove, denoise, subject/sky masks), lens/profile corrections, HDR & panorama merge, cloud sync, print/web modules, histogram, auto-tone, drag-to-reposition crop. These are good next steps – the shader/uniform design makes new sliders a ~3-line change (add to `params.ts`, `shader.ts`, `uniforms.ts`).

## Notes on masks and spots

Brush strokes and spots are stored relative to the *cropped frame*, so change the crop first; changing it afterwards will shift them. Heal is a lightweight colour-matched clone (not content-aware fill), so it works best on small blemishes, dust spots and wires over simple backgrounds.

## Layout

```
App.tsx                  screen switch (Library <-> Editor)
src/store.ts             catalog (zustand + AsyncStorage), photos in documentDirectory
src/edit/params.ts       edit model, defaults, presets
src/edit/shader.ts       SkSL shader (all adjustments)
src/edit/uniforms.ts     params -> shader uniforms (order must match shader.ts)
src/edit/geometry.ts     crop / rotate / straighten layout math
src/edit/brush.ts        brush-stroke -> alpha mask renderer (incremental)
src/edit/render.ts       full-resolution offscreen export
src/ui/*                 canvas, slider, tone curve, touch layer
src/screens/*            Library, Editor
```

## Caveats

This was written without being able to install or run it in my environment, so expect to fix small version-specific issues on first launch (Skia API details vary slightly between releases; if `render.ts` complains, check the Skia changelog for `makeShaderOptions` / `Surface.MakeOffscreen`).
