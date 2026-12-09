import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useThemeMode } from '../lib/Theme';
import { themedStyle } from './ThemedNative';

type Props = PressableProps & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
};

export default function AnimatedPressable({ onPressIn, onPressOut, style, ...props }: Props) {
  const [scale] = useState(() => new Animated.Value(1));
  const { isDark } = useThemeMode();

  function pressIn(event: Parameters<NonNullable<PressableProps['onPressIn']>>[0]) {
    Animated.spring(scale, {
      damping: 16,
      stiffness: 260,
      toValue: 0.97,
      useNativeDriver: true,
    }).start();
    onPressIn?.(event);
  }

  function pressOut(event: Parameters<NonNullable<PressableProps['onPressOut']>>[0]) {
    Animated.spring(scale, {
      damping: 16,
      stiffness: 260,
      toValue: 1,
      useNativeDriver: true,
    }).start();
    onPressOut?.(event);
  }

  function getStyle(state: { pressed: boolean }) {
    const resolvedStyle = typeof style === 'function' ? style(state) : style;
    return isDark ? themedStyle(resolvedStyle, true) : resolvedStyle;
  }

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable {...props} style={getStyle} onPressIn={pressIn} onPressOut={pressOut} />
    </Animated.View>
  );
}
