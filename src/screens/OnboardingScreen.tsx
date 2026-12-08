import React, { useEffect, useState } from 'react';
import { Alert, Animated, Pressable, ScrollView, StyleSheet } from 'react-native';
import { AnimatedView, SafeAreaView, Text, View } from '../components/ThemedNative';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import AnimatedPressable from '../components/AnimatedPressable';

type RootStackParamList = {
  MainTabs: undefined;
  Onboarding: { returnToApp?: boolean } | undefined;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'> & {
  onComplete: () => Promise<void>;
};

const steps = [
  {
    label: 'STEP 1 · GET SET UP',
    title: 'Add an account',
    description: 'Create a cash, bank, or e-wallet account and enter its current balance to get started.',
    detail: 'Find Accounts in More',
    icon: 'wallet-outline' as const,
  },
  {
    label: 'STEP 2 · TRACK YOUR CASH FLOW',
    title: 'Record income and expenses',
    description: 'Add transactions as they happen, then choose the account and category for each one.',
    detail: 'Start in Transactions',
    icon: 'swap-horizontal-outline' as const,
  },
  {
    label: 'STEP 3 · PLAN AHEAD',
    title: 'Set a monthly budget',
    description: 'Choose spending limits for categories and keep an eye on how much you have left.',
    detail: 'Open Budgets',
    icon: 'pie-chart-outline' as const,
  },
  {
    label: 'STEP 4 · BUILD GOOD HABITS',
    title: 'Save and automate',
    description: 'Create savings goals and schedule recurring bills or income. Reports help you spot spending patterns.',
    detail: 'Goals and Reports are in the tabs; Recurring and DTR are in More',
    icon: 'trending-up-outline' as const,
  },
];

export default function OnboardingScreen({ navigation, route, onComplete }: Props) {
  const [stepIndex, setStepIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [transitionDirection, setTransitionDirection] = useState(1);
  const [stepOpacity] = useState(() => new Animated.Value(0));
  const [stepOffset] = useState(() => new Animated.Value(18));
  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;

  useEffect(() => {
    stepOpacity.setValue(0);
    stepOffset.setValue(transitionDirection * 18);
    const transition = Animated.parallel([
      Animated.timing(stepOpacity, {
        duration: 220,
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.spring(stepOffset, {
        damping: 20,
        stiffness: 180,
        toValue: 0,
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [stepIndex, stepOffset, stepOpacity, transitionDirection]);

  async function finish() {
    if (busy) return;
    setBusy(true);
    try {
      await onComplete();
      if (route.params?.returnToApp && navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.replace('MainTabs');
      }
    } catch (error: unknown) {
      Alert.alert(
        'Could not save your progress',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Text style={styles.brand}>BUDGETORA</Text>
          <AnimatedPressable
            onPress={finish}
            disabled={busy}
            style={styles.skipButton}
            accessibilityRole="button"
            accessibilityLabel="Skip the welcome guide"
          >
            <Text style={styles.skipText}>Skip</Text>
          </AnimatedPressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.heading}>A quick guide to getting started</Text>
          <AnimatedView
            style={[
              styles.stepContent,
              {
                opacity: stepOpacity,
                transform: [
                  { translateX: stepOffset },
                  { scale: stepOpacity.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) },
                ],
              },
            ]}
          >
            <View style={styles.progressRow} accessibilityLabel={`Step ${stepIndex + 1} of ${steps.length}`}>
              <Text style={styles.progressLabel}>{step.label}</Text>
              <Text style={styles.progressCount}>{stepIndex + 1} / {steps.length}</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` }]} />
            </View>

            <View style={styles.card}>
              <View style={styles.iconWrap}>
                <Ionicons name={step.icon} size={34} color="#5865D9" />
              </View>
              <Text style={styles.title}>{step.title}</Text>
              <Text style={styles.description}>{step.description}</Text>
              <View style={styles.tip}>
                <Ionicons name="arrow-forward-circle-outline" size={18} color="#5865D9" />
                <Text style={styles.tipText}>{step.detail}</Text>
              </View>
            </View>

            <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {steps.map((item, index) => (
                <View key={item.label} style={[styles.dot, index === stepIndex && styles.activeDot]} />
              ))}
            </View>
          </AnimatedView>
        </ScrollView>

        <View style={styles.footer}>
          {stepIndex > 0 ? (
            <Pressable
              onPress={() => {
                setTransitionDirection(-1);
                setStepIndex((current) => current - 1);
              }}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Previous guide step"
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={20} color="#697187" />
            </Pressable>
          ) : <View style={styles.backButton} />}
          <Pressable
            onPress={() => {
              if (isLastStep) void finish();
              else {
                setTransitionDirection(1);
                setStepIndex((current) => current + 1);
              }
            }}
            disabled={busy}
            style={[styles.nextButton, busy && styles.disabledButton]}
            accessibilityRole="button"
            accessibilityLabel={isLastStep ? 'Finish welcome guide' : 'Next guide step'}
            hitSlop={8}
          >
            <Text style={styles.nextText}>{busy ? 'Saving...' : isLastStep ? 'Get started' : 'Next'}</Text>
            <Ionicons name={isLastStep ? 'checkmark' : 'arrow-forward'} size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#F6F7FB', flex: 1 },
  container: { flex: 1, paddingHorizontal: 22 },
  topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 },
  brand: { color: '#5865D9', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  skipButton: { paddingHorizontal: 8, paddingVertical: 10 },
  skipText: { color: '#697187', fontSize: 14, fontWeight: '700' },
  content: { flexGrow: 1, justifyContent: 'center', paddingBottom: 20, paddingTop: 16 },
  heading: { color: '#20263B', fontSize: 27, fontWeight: '800', letterSpacing: -0.5, lineHeight: 34, marginBottom: 28 },
  stepContent: { width: '100%' },
  progressRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9 },
  progressLabel: { color: '#5865D9', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  progressCount: { color: '#8A91A4', fontSize: 11, fontWeight: '700' },
  progressTrack: { backgroundColor: '#E4E7F0', borderRadius: 4, height: 6, overflow: 'hidden' },
  progressFill: { backgroundColor: '#5865D9', borderRadius: 4, height: 6 },
  card: { alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#E8EAF1', borderRadius: 24, borderWidth: 1, marginTop: 22, paddingHorizontal: 24, paddingVertical: 30 },
  iconWrap: { alignItems: 'center', backgroundColor: '#EEF0FF', borderRadius: 22, height: 72, justifyContent: 'center', width: 72 },
  title: { color: '#20263B', fontSize: 23, fontWeight: '800', marginTop: 22, textAlign: 'center' },
  description: { color: '#697187', fontSize: 15, lineHeight: 23, marginTop: 10, textAlign: 'center' },
  tip: { alignItems: 'center', backgroundColor: '#F5F6FF', borderRadius: 13, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 22, paddingHorizontal: 12, paddingVertical: 11 },
  tipText: { color: '#5865D9', flexShrink: 1, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  dots: { alignItems: 'center', flexDirection: 'row', gap: 7, justifyContent: 'center', marginTop: 22 },
  dot: { backgroundColor: '#D9DCE7', borderRadius: 4, height: 7, width: 7 },
  activeDot: { backgroundColor: '#5865D9', width: 21 },
  footer: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingBottom: 8, paddingTop: 12 },
  backButton: { alignItems: 'center', borderRadius: 14, height: 54, justifyContent: 'center', width: 54 },
  nextButton: { alignItems: 'center', backgroundColor: '#5865D9', borderRadius: 15, flex: 1, flexDirection: 'row', gap: 9, height: 54, justifyContent: 'center' },
  nextText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  disabledButton: { opacity: 0.65 },
});
