import {
  Skia, ImageFormat, TileMode, FilterMode, MipmapMode,
} from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { SKSL } from './shader';
import { EditParams } from './params';
import { getLayout } from './geometry';
import { buildUniforms, flattenUniforms } from './uniforms';
import { BrushMask, emptyMaskImage } from './brush';

export const effect = Skia.RuntimeEffect.Make(SKSL);

/** Renders the photo with its edits at full (or capped) resolution and saves it to the camera roll. */
export async function exportPhoto(fileUri: string, params: EditParams, maxEdge?: number, quality = 92) {
  if (!effect) throw new Error('Shader failed to compile');
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) throw new Error('Photo library permission denied');

  const data = await Skia.Data.fromURI(fileUri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('Could not decode image');

  const L = getLayout(image.width(), image.height(), params.geo, 1, 1, maxEdge || 100000);

  const m = Skia.Matrix();
  m.translate(L.outW / 2, L.outH / 2);
  m.rotate(L.theta);
  m.scale(L.f * L.k * L.flipX, L.f * L.k * L.flipY);
  m.translate(-L.iw / 2, -L.ih / 2);

  const imgShader = image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None, m);
  const strokes = params.mask.type === 'brush' ? params.mask.strokes ?? [] : [];
  const maskImg = (strokes.length ? new BrushMask().sync(strokes, L.outW, L.outH) : null) ?? emptyMaskImage();
  const maskShader = maskImg.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);
  const shader = effect.makeShaderWithChildren(flattenUniforms(buildUniforms(params, L)), [imgShader, maskShader]);

  const surface = Skia.Surface.MakeOffscreen(L.outW, L.outH);
  if (!surface) throw new Error('Could not allocate export surface (try a smaller size)');
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setShader(shader);
  canvas.drawRect(Skia.XYWHRect(0, 0, L.outW, L.outH), paint);
  surface.flush();

  const b64 = surface.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, quality);
  const path = `${FileSystem.cacheDirectory}lumen_${Date.now()}.jpg`;
  await FileSystem.writeAsStringAsync(path, b64, { encoding: FileSystem.EncodingType.Base64 });
  await MediaLibrary.saveToLibraryAsync(path);
  return { width: L.outW, height: L.outH };
}
