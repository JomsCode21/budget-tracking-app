import { RecurringRule } from '../types';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { todayLocal } from './dates';

const ANDROID_CHANNEL_ID = 'recurring-reminders';
const REMINDER_SOURCE = 'budgetora-recurring';
const REMINDER_HOUR = 9;

function atLocalReminderTime(date: string, daysOffset: number): Date {
  const [year, month, day] = date.split('-').map(Number);
  const dueDate = new Date(year, month - 1, day);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    dueDate.getFullYear() !== year ||
    dueDate.getMonth() !== month - 1 ||
    dueDate.getDate() !== day
  ) {
    throw new Error(`Invalid recurring due date: ${date}`);
  }
  return new Date(year, month - 1, day + daysOffset, REMINDER_HOUR);
}

export async function scheduleReminders(
  rules: RecurringRule[],
  dueTodayRules: RecurringRule[] = [],
): Promise<boolean> {
  const activeRules = rules.filter((rule) => rule.active);
  if (Platform.OS === 'web') return false;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existingReminders = scheduled.filter(
    (notification) => notification.content.data?.reminderSource === REMINDER_SOURCE,
  );
  if (activeRules.length === 0) {
    await Promise.all(
      existingReminders.map((notification) =>
        Notifications.cancelScheduledNotificationAsync(notification.identifier),
      ),
    );
    return true;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Recurring reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }

  const currentPermissions = await Notifications.getPermissionsAsync();
  const permissions =
    currentPermissions.status === 'granted'
      ? currentPermissions
      : await Notifications.requestPermissionsAsync();
  if (permissions.status !== 'granted') {
    await Promise.all(
      existingReminders.map((notification) =>
        Notifications.cancelScheduledNotificationAsync(notification.identifier),
      ),
    );
    return false;
  }

  const now = Date.now();
  const today = todayLocal();
  const activeRuleIds = new Set(activeRules.map((rule) => rule.id));
  const dueTodayReminderTime = atLocalReminderTime(today, 0);
  const preservedReminders = existingReminders.filter((notification) => {
    const data = notification.content.data;
    return (
      typeof data?.recurringRuleId === 'string' &&
      activeRuleIds.has(data.recurringRuleId) &&
      data.reminderDate === today &&
      data.reminderType === 'due-date' &&
      dueTodayReminderTime.getTime() > now
    );
  });
  const preservedKeys = new Set(
    preservedReminders.map((notification) => {
      const data = notification.content.data;
      return `${data?.recurringRuleId}:${data?.reminderDate}:${data?.reminderType}`;
    }),
  );
  await Promise.all(
    existingReminders
      .filter((notification) => !preservedReminders.includes(notification))
      .map((notification) =>
        Notifications.cancelScheduledNotificationAsync(notification.identifier),
      ),
  );

  const scheduledKeys = new Set(preservedKeys);
  async function schedule(
    rule: RecurringRule,
    date: Date,
    reminderDate: string,
    reminderType: 'day-before' | 'due-date',
    label: 'tomorrow' | 'today',
  ) {
    const key = `${rule.id}:${reminderDate}:${reminderType}`;
    if (date.getTime() <= now || scheduledKeys.has(key)) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: rule.kind === 'income' ? `Income expected ${label}` : `Bill due ${label}`,
        body: rule.name,
        data: {
          reminderSource: REMINDER_SOURCE,
          recurringRuleId: rule.id,
          reminderDate,
          reminderType,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: ANDROID_CHANNEL_ID,
      },
    });
    scheduledKeys.add(key);
  }

  for (const rule of activeRules) {
    const reminders = [
      { offset: -1, label: 'tomorrow', type: 'day-before' },
      { offset: 0, label: 'today', type: 'due-date' },
    ] as const;

    for (const reminder of reminders) {
      const date = atLocalReminderTime(rule.next_due, reminder.offset);
      await schedule(rule, date, rule.next_due, reminder.type, reminder.label);
    }
  }

  for (const rule of dueTodayRules) {
    if (activeRuleIds.has(rule.id)) {
      await schedule(rule, dueTodayReminderTime, today, 'due-date', 'today');
    }
  }

  return true;
}