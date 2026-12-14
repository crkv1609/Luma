import React, { useMemo, useRef } from 'react';
import { View, PanResponder, ViewStyle } from 'react-native';

interface Handlers {
  onDown: (x: number, y: number) => void;
  onMove: (x: number, y: number) => void;
  onUp: () => void;
}

/**
 * Transparent touch surface. Reports positions in the layer's own pixel coordinates.
 * Handlers are read through a ref so callers can pass fresh closures every render.
 */
export function TouchLayer({
  style, children, ...handlers
}: Handlers & { style: ViewStyle; children?: React.ReactNode }) {
  const ref = useRef<Handlers>(handlers);
  ref.current = handlers;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => ref.current.onDown(e.nativeEvent.locationX, e.nativeEvent.locationY),
        onPanResponderMove: (e) => ref.current.onMove(e.nativeEvent.locationX, e.nativeEvent.locationY),
        onPanResponderRelease: () => ref.current.onUp(),
        onPanResponderTerminate: () => ref.current.onUp(),
      }),
    [],
  );

  return (
    <View {...pan.panHandlers} style={[{ position: 'absolute' }, style]}>
      {children}
    </View>
  );
}
