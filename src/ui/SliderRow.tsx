import React, { memo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Slider from '@react-native-community/slider';
import { C } from './theme';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  def?: number;
  decimals?: number;
  color?: string;
  onChange: (v: number) => void;
  onCommit: () => void;
}

function SliderRowBase({ label, value, min, max, step = 1, def = 0, decimals = 0, color, onChange, onCommit }: Props) {
  const changed = Math.abs(value - def) > 1e-6;
  return (
    <View style={s.row}>
      <View style={s.head}>
        <Pressable onPress={() => { onChange(def); onCommit(); }} hitSlop={8}>
          <Text style={[s.label, changed && { color: C.text }]}>{label}</Text>
        </Pressable>
        <Text style={[s.val, changed && { color: C.accent }]}>
          {value > 0 && min < 0 ? '+' : ''}{value.toFixed(decimals)}
        </Text>
      </View>
      <Slider
        style={{ height: 30 }}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value}
        minimumTrackTintColor={color || C.accent}
        maximumTrackTintColor={C.line}
        thumbTintColor="#fff"
        onValueChange={onChange}
        onSlidingComplete={onCommit}
      />
    </View>
  );
}

export const SliderRow = memo(SliderRowBase);

const s = StyleSheet.create({
  row: { paddingHorizontal: 14, paddingTop: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: C.dim, fontSize: 13 },
  val: { color: C.dim, fontSize: 13, fontVariant: ['tabular-nums'] },
});
