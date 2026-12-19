import { Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export const REMINDER_CHANNEL_ID = 'elo-reminders';

type ReminderForAlarm = {
  id: number;
  childName: string;
  title: string;
  description: string;
  scheduledAt: string | Date;
  repeat: string | null;
};

export type AlarmPermissionState = {
  status: Notifications.PermissionStatus | 'unsupported';
  granted: boolean;
  canAskAgain: boolean;
};

function repeatKind(value: string | null): 'daily' | 'weekly' | null {
  const normalized = value?.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return null;
  if (['daily', 'diario', 'every day', 'todos os dias'].includes(normalized)) return 'daily';
  if (['weekly', 'semanal', 'every week', 'toda semana'].includes(normalized)) return 'weekly';
  return null;
}

function reminderKey(reminder: ReminderForAlarm) {
  return `elo-reminder:${reminder.id}`;
}

function signature(reminder: ReminderForAlarm) {
  return `${reminderKey(reminder)}:${new Date(reminder.scheduledAt).toISOString()}:${reminder.repeat ?? ''}`;
}

export async function configureReminderNotifications() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: 'Alarmes de cuidado',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250],
    sound: 'default',
  });
}

export async function getAlarmPermission(): Promise<AlarmPermissionState> {
  if (Platform.OS === 'web') return { status: 'unsupported', granted: false, canAskAgain: false };
  const permission = await Notifications.getPermissionsAsync();
  return { status: permission.status, granted: permission.granted, canAskAgain: permission.canAskAgain };
}

export async function requestAlarmPermission(): Promise<AlarmPermissionState> {
  if (Platform.OS === 'web') return { status: 'unsupported', granted: false, canAskAgain: false };
  await configureReminderNotifications();
  const permission = await Notifications.requestPermissionsAsync();
  return { status: permission.status, granted: permission.granted, canAskAgain: permission.canAskAgain };
}

export async function openNotificationSettings() {
  if (Platform.OS !== 'web') await Linking.openSettings();
}

function triggerFor(reminder: ReminderForAlarm): Notifications.NotificationTriggerInput | null {
  const date = new Date(reminder.scheduledAt);
  const kind = repeatKind(reminder.repeat);
  if (!kind) {
    if (date.getTime() <= Date.now()) return null;
    return { type: Notifications.SchedulableTriggerInputTypes.DATE, date };
  }
  if (kind === 'daily') {
    return { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: date.getHours(), minute: date.getMinutes() };
  }
  return {
    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
    weekday: date.getDay() === 0 ? 1 : date.getDay() + 1,
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

export async function syncReminderNotifications(reminders: ReminderForAlarm[]) {
  if (Platform.OS === 'web') return getAlarmPermission();
  await configureReminderNotifications();
  const permission = await getAlarmPermission();
  if (!permission.granted) return permission;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const activeKeys = new Set(reminders.map(reminderKey));
  const existingByKey = new Map<string, Notifications.NotificationRequest[]>();
  for (const request of scheduled) {
    const key = typeof request.content.data?.reminderKey === 'string' ? request.content.data.reminderKey : null;
    if (!key) continue;
    const list = existingByKey.get(key) ?? [];
    list.push(request);
    existingByKey.set(key, list);
  }

  for (const [key, requests] of existingByKey) {
    if (!activeKeys.has(key)) {
      await Promise.all(requests.map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)));
    }
  }

  for (const reminder of reminders) {
    const trigger = triggerFor(reminder);
    if (!trigger) continue;
    const key = reminderKey(reminder);
    const expectedSignature = signature(reminder);
    const existing = existingByKey.get(key) ?? [];
    const matching = existing.find(request => request.content.data?.reminderSignature === expectedSignature);
    await Promise.all(existing.filter(request => request !== matching).map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)));
    if (matching) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: reminder.title,
        body: `${reminder.childName}${reminder.description ? ` · ${reminder.description}` : ''}`,
        data: { reminderKey: key, reminderSignature: expectedSignature, reminderId: reminder.id },
        sound: 'default',
      },
      trigger,
    });
  }
  return permission;
}

export async function clearReminderNotifications() {
  if (Platform.OS === 'web') return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter(request => typeof request.content.data?.reminderKey === 'string')
    .map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)));
}