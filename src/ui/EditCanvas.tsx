import React, { useMemo, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Canvas, Fill, Shader, ImageShader, Mask, useImage } from '@shopify/react-native-skia';
import { EditParams } from '../edit/params';
import { getLayout } from '../edit/geometry';
import { buildUniforms } from '../edit/uniforms';
import { effect } from '../edit/render';
import { BrushMask, emptyMaskImage } from '../edit/brush';

interface Props {
  uri: string;
  params: EditParams;
  boxW: number;
  boxH: number;
  /** Tint the brush mask red (shown while painting). */
  showMask?: boolean;
}

export function EditCanvas({ uri, params, boxW, boxH, showMask }: Props) {
  const image = useImage(uri);
  const brush = useRef(new BrushMask());

  const layout = useMemo(
    () => (image ? getLayout(image.width(), image.height(), params.geo, boxW, boxH) : null),
    [image, params.geo, boxW, boxH],
  );

  if (!image || !layout || !effect) {
    return (
      <View style={{ width: boxW, height: boxH, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  const s = layout.f * layout.k;
  const uniforms = buildUniforms(params, layout);

  const isBrush = params.mask.type === 'brush';
  const strokes = params.mask.strokes ?? [];
  const maskImg =
    (isBrush && strokes.length ? brush.current.sync(strokes, layout.outW, layout.outH) : null) ?? emptyMaskImage();

  return (
    <View style={{ width: boxW, height: boxH, alignItems: 'center', justifyContent: 'center' }}>
      <Canvas style={{ width: layout.outW, height: layout.outH }}>
        <Fill>
          <Shader source={effect} uniforms={uniforms as any}>
            <ImageShader
              image={image}
              fit="none"
              tx="clamp"
              ty="clamp"
              fm="linear"
              mm="linear"
              transform={[
                { translateX: layout.outW / 2 },
                { translateY: layout.outH / 2 },
                { rotate: layout.theta },
                { scaleX: s * layout.flipX },
                { scaleY: s * layout.flipY },
                { translateX: -layout.iw / 2 },
                { translateY: -layout.ih / 2 },
              ]}
            />
            <ImageShader image={maskImg} fit="none" tx="clamp" ty="clamp" fm="linear" mm="none" />
          </Shader>
        </Fill>
        {showMask && isBrush && strokes.length > 0 && (
          <Mask
            mode="alpha"
            mask={
              <Fill>
                <ImageShader image={maskImg} fit="none" tx="decal" ty="decal" fm="linear" mm="none" />
              </Fill>
            }
          >
            <Fill color="rgba(255,60,60,0.5)" />
          </Mask>
        )}
      </Canvas>
    </View>
  );
}
