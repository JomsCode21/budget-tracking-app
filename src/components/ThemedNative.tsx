import {
  Animated,
  Pressable as NativePressable,
  PressableProps,
  PressableStateCallbackType,
  ScrollView as NativeScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  TextInputProps,
  TextProps,
  TextStyle,
  View as NativeView,
  ViewProps,
  ViewStyle,
} from 'react-native';
import { SafeAreaView as NativeSafeAreaView, SafeAreaViewProps } from 'react-native-safe-area-context';
import { useThemeMode } from '../lib/Theme';

const DARK_BACKGROUND_COLORS: Record<string, string> = {
  '#F6F7FB': '#11131B',
  '#FFFFFF': '#1D2130',
  '#F8F9FC': '#222635',
  '#F7F8FC': '#222635',
  '#F1F2F7': '#222635',
  '#F3F4F8': '#222635',
  '#F3F4F9': '#222635',
  '#F4F5F8': '#222635',
  '#FBFBFD': '#222635',
  '#F5F6F9': '#222635',
  '#F5F6FF': '#25283E',
  '#F1F2FF': '#25283E',
  '#F1F3FF': '#25283E',
  '#EEF0FF': '#292D48',
  '#E9EBFF': '#292D48',
  '#E2E5FF': '#292D48',
  '#D9DEFF': '#292D48',
  '#DDE1FF': '#292D48',
  '#DDF5EA': '#1F352C',
  '#E1F5EB': '#1F352C',
  '#EEF5F1': '#26352D',
  '#FFF0D9': '#3A3020',
  '#FFF5E5': '#3A3020',
  '#FDE5E2': '#3B292B',
  '#FDECE9': '#3B292B',
  '#FFF0EF': '#3B292B',
  '#FDE9E6': '#3B292B',
  '#29304A': '#1D2130',
};

const DARK_TEXT_COLORS: Record<string, string> = {
  '#20263B': '#F1F2F8',
  '#29304A': '#E8EAF2',
  '#252B40': '#E8EAF2',
  '#303755': '#E8EAF2',
  '#303750': '#E8EAF2',
  '#586078': '#AAB0C0',
  '#343B53': '#E1E4EE',
  '#697187': '#B0B6C7',
  '#687087': '#B0B6C7',
  '#7C8496': '#AAB0C0',
  '#8A91A4': '#9DA4B6',
  '#A0A6B6': '#9098AB',
  '#9AA1B2': '#B0B6C7',
  '#858CA0': '#AAB0C0',
  '#737B8F': '#AAB0C0',
  '#727A8D': '#AAB0C0',
  '#596177': '#AAB0C0',
  '#AEB6D4': '#AEB6D4',
  '#AEB6C5': '#AEB6C5',
  '#B0B5C2': '#929AAC',
};

const DARK_BORDER_COLORS: Record<string, string> = {
  '#E4E7EF': '#353A4B',
  '#E4E7F0': '#353A4B',
  '#E8EAF1': '#353A4B',
  '#E1E4ED': '#353A4B',
  '#E1E4EC': '#353A4B',
  '#DDE1EC': '#353A4B',
  '#DCE0EB': '#353A4B',
  '#E2E5EE': '#353A4B',
  '#EAECF2': '#353A4B',
  '#E9EBF3': '#353A4B',
  '#E5E8F0': '#353A4B',
  '#D5D8E2': '#353A4B',
  '#ECEEF4': '#353A4B',
  '#D8DBE5': '#353A4B',
  '#D9DCE7': '#353A4B',
  '#D9DDE7': '#353A4B',
  '#F7D1CC': '#513330',
};

export function themedStyle(
  style: StyleProp<ViewStyle | TextStyle>,
  isDark: boolean
): ViewStyle & TextStyle | undefined {
  const flattened = StyleSheet.flatten(style);
  if (!flattened) return undefined;
  const result = { ...flattened } as {
    -readonly [Key in keyof (ViewStyle & TextStyle)]: (ViewStyle & TextStyle)[Key];
  };
  if (!isDark) return result;

  const background = result.backgroundColor;
  if (typeof background === 'string') {
    result.backgroundColor = DARK_BACKGROUND_COLORS[background.toUpperCase()] ?? background;
  }
  const textColor = result.color;
  if (typeof textColor === 'string') {
    result.color = DARK_TEXT_COLORS[textColor.toUpperCase()] ?? textColor;
  }
  for (const key of ['borderColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'] as const) {
    const borderColor = result[key];
    if (typeof borderColor === 'string') {
      result[key] = DARK_BORDER_COLORS[borderColor.toUpperCase()] ?? borderColor;
    }
  }
  return result;
}

export function View({ style, ...props }: ViewProps) {
  const { isDark } = useThemeMode();
  return <NativeView {...props} style={isDark ? themedStyle(style, true) : style} />;
}

export function Text({ style, ...props }: TextProps) {
  const { isDark } = useThemeMode();
  return <NativeText {...props} style={isDark ? themedStyle(style, true) : style} />;
}

export function TextInput({ style, ...props }: TextInputProps) {
  const { isDark } = useThemeMode();
  return <NativeTextInput {...props} style={isDark ? themedStyle(style, true) : style} />;
}

export function SafeAreaView({ style, ...props }: SafeAreaViewProps) {
  const { isDark } = useThemeMode();
  return <NativeSafeAreaView {...props} style={isDark ? themedStyle(style, true) : style} />;
}

export function Pressable({ style, ...props }: PressableProps) {
  const { isDark } = useThemeMode();
  const themedPressableStyle = typeof style === 'function'
    ? (state: PressableStateCallbackType) => {
      const resolvedStyle = style(state);
      return isDark ? themedStyle(resolvedStyle, true) : resolvedStyle;
    }
    : isDark
      ? themedStyle(style, true)
      : style;
  return <NativePressable {...props} style={themedPressableStyle} />;
}

export function ScrollView({ style, ...props }: ScrollViewProps) {
  const { isDark } = useThemeMode();
  return <NativeScrollView {...props} style={isDark ? themedStyle(style, true) : style} />;
}

export function AnimatedView({ style, ...props }: Animated.AnimatedProps<ViewProps>) {
  const { isDark } = useThemeMode();
  return (
    <Animated.View
      {...props}
      style={(isDark ? themedStyle(style as StyleProp<ViewStyle | TextStyle>, true) : style) as Animated.AnimatedProps<ViewProps>['style']}
    />
  );
}
