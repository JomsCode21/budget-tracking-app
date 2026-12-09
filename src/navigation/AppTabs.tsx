import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { View } from '../components/ThemedNative';
import { useThemeMode } from '../lib/Theme';
import TransactionsScreen from '../screens/TransactionsScreen';
import BudgetsScreen from '../screens/BudgetsScreen';
import ReportsScreen from '../screens/ReportsScreen';
import GoalsScreen from '../screens/GoalsScreen';
import AccountsScreen from '../screens/AccountsScreen';
import RecurringScreen from '../screens/RecurringScreen';
import MoreScreen from '../screens/MoreScreen';
import CurrencyScreen from '../screens/CurrencyScreen';
import DtrScreen from '../screens/DtrScreen';
import OnboardingScreen from '../screens/OnboardingScreen';

const Tab = createBottomTabNavigator();
const MoreStackNavigator = createNativeStackNavigator();
type RootStackParamList = {
  MainTabs: undefined;
  Onboarding: { returnToApp?: boolean } | undefined;
};
const RootStack = createNativeStackNavigator<RootStackParamList>();
const ONBOARDING_KEY = 'budget-tracker.onboarding-complete.';

type AppTabsProps = { userId: string };
type OnboardingRouteProps = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

function MoreStack() {
  return (
    <MoreStackNavigator.Navigator>
      <MoreStackNavigator.Screen name="MoreHome" component={MoreScreen} options={{ title: 'More' }} />
      <MoreStackNavigator.Screen name="Accounts" component={AccountsScreen} />
      <MoreStackNavigator.Screen name="Recurring" component={RecurringScreen} options={{ title: 'Recurring' }} />
      <MoreStackNavigator.Screen name="Currency" component={CurrencyScreen} options={{ title: 'Currency' }} />
      <MoreStackNavigator.Screen name="DTR" component={DtrScreen} options={{ title: 'DTR' }} />
    </MoreStackNavigator.Navigator>
  );
}

const icon = (name: React.ComponentProps<typeof Ionicons>['name']) =>
  function TabBarIcon({ color, size }: { color: string; size: number }) {
    return <Ionicons name={name} color={color} size={size} />;
  };

function MainTabs() {
  const { isDark } = useThemeMode();
  return (
    <Tab.Navigator screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: '#5865D9',
      tabBarInactiveTintColor: isDark ? '#AAB0C0' : '#7C8496',
      tabBarStyle: {
        backgroundColor: isDark ? '#1D2130' : '#FFFFFF',
        borderTopColor: isDark ? '#353A4B' : '#E8EAF1',
      },
    }}>
      <Tab.Screen name="Transactions" component={TransactionsScreen} options={{ tabBarIcon: icon('swap-horizontal-outline') }} />
      <Tab.Screen name="Budgets" component={BudgetsScreen} options={{ tabBarIcon: icon('pie-chart-outline') }} />
      <Tab.Screen name="Reports" component={ReportsScreen} options={{ tabBarIcon: icon('bar-chart-outline') }} />
      <Tab.Screen name="Goals" component={GoalsScreen} options={{ tabBarIcon: icon('flag-outline') }} />
      <Tab.Screen name="More" component={MoreStack} options={{ tabBarIcon: icon('ellipsis-horizontal') }} />
    </Tab.Navigator>
  );
}

export default function AppTabs({ userId }: AppTabsProps) {
  const [onboardingComplete, setOnboardingComplete] = useState<boolean | null>(null);
  const onboardingKey = `${ONBOARDING_KEY}${userId}`;

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(onboardingKey)
      .then((value) => {
        if (active) setOnboardingComplete(value === '1');
      })
      .catch((error: unknown) => {
        if (!active) return;
        Alert.alert(
          'Could not load welcome guide',
          error instanceof Error ? error.message : String(error)
        );
        setOnboardingComplete(true);
      });
    return () => { active = false; };
  }, [onboardingKey]);

  async function completeOnboarding() {
    await AsyncStorage.setItem(onboardingKey, '1');
    setOnboardingComplete(true);
  }

  if (onboardingComplete === null) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#5865D9" />
      </View>
    );
  }

  return (
    <RootStack.Navigator
      initialRouteName={onboardingComplete ? 'MainTabs' : 'Onboarding'}
      screenOptions={{ headerShown: false }}
    >
      <RootStack.Screen name="MainTabs" component={MainTabs} />
      <RootStack.Screen name="Onboarding">
        {(props: OnboardingRouteProps) => (
          <OnboardingScreen {...props} onComplete={completeOnboarding} />
        )}
      </RootStack.Screen>
    </RootStack.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    backgroundColor: '#F6F7FB',
    flex: 1,
    justifyContent: 'center',
  },
});