import React, { useMemo, useRef } from 'react';
import { View, PanResponder } from 'react-native';
import { Canvas, Path, Skia, Circle, Line, vec } from '@shopify/react-native-skia';
import { curveAt } from '../edit/curve';
import { C } from '../ui/theme';

const SIZE = 260;
const PAD = 10;
const INNER = SIZE - PAD * 2;

interface Props {
  points: number[];
  onChange: (index: number, value: number) => void;
  onCommit: () => void;
}

export function ToneCurve({ points, onChange, onCommit }: Props) {
  const active = useRef(-1);
  const pts = useRef(points);
  pts.current = points;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const x = (e.nativeEvent.locationX - PAD) / INNER;
          active.current = Math.min(4, Math.max(0, Math.round(x * 4)));
          move(e.nativeEvent.locationY);
        },
        onPanResponderMove: (e) => move(e.nativeEvent.locationY),
        onPanResponderRelease: () => { active.current = -1; onCommit(); },
      }),
    [],
  );

  function move(y: number) {
    if (active.current < 0) return;
    const v = 1 - (y - PAD) / INNER;
    onChange(active.current, Math.min(1, Math.max(0, v)));
  }

  const path = Skia.Path.Make();
  for (let i = 0; i <= 64; i++) {
    const x = i / 64;
    const px = PAD + x * INNER;
    const py = PAD + (1 - curveAt(points, x)) * INNER;
    if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
  }

  return (
    <View style={{ alignItems: 'center', paddingVertical: 8 }}>
      <View {...pan.panHandlers} style={{ width: SIZE, height: SIZE }}>
        <Canvas style={{ width: SIZE, height: SIZE }} pointerEvents="none">
          {[0, 1, 2, 3, 4].map((i) => (
            <Line key={'v' + i} p1={vec(PAD + (i / 4) * INNER, PAD)} p2={vec(PAD + (i / 4) * INNER, PAD + INNER)} color={C.line} strokeWidth={1} />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <Line key={'h' + i} p1={vec(PAD, PAD + (i / 4) * INNER)} p2={vec(PAD + INNER, PAD + (i / 4) * INNER)} color={C.line} strokeWidth={1} />
          ))}
          <Line p1={vec(PAD, PAD + INNER)} p2={vec(PAD + INNER, PAD)} color="#44444b" strokeWidth={1} />
          <Path path={path} style="stroke" strokeWidth={2.5} color="#fff" />
          {points.map((v, i) => (
            <Circle key={i} cx={PAD + (i / 4) * INNER} cy={PAD + (1 - v) * INNER} r={7} color={C.accent} />
          ))}
        </Canvas>
      </View>
    </View>
  );
}
