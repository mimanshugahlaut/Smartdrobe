import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Set default notification behavior when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const NOTIFICATION_ID = 'daily-outfit-reminder';

export async function requestNotificationPermissions(): Promise<boolean> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return false;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('daily-reminders', {
      name: 'Daily Outfit Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#7C5CBF',
    });
  }

  return true;
}

export async function scheduleDailyOutfitReminder(hour: number = 8, minute: number = 0): Promise<boolean> {
  const hasPermission = await requestNotificationPermissions();
  if (!hasPermission) return false;

  // Cancel any existing reminder first
  await cancelDailyOutfitReminder();

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: NOTIFICATION_ID,
      content: {
        title: "Your Daily Outfit is Ready! ✨",
        body: "Tap to see today's weather-smart outfit recommendations.",
        sound: true,
        data: { screen: 'outfits' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: Platform.OS === 'android' ? 'daily-reminders' : undefined,
      },
    });
    return true;
  } catch (error) {
    console.error('Failed to schedule notification:', error);
    return false;
  }
}

export async function cancelDailyOutfitReminder(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(NOTIFICATION_ID);
  } catch (error) {
    console.warn('Could not cancel notification:', error);
  }
}

export async function isDailyReminderScheduled(): Promise<boolean> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.some((n) => n.identifier === NOTIFICATION_ID);
  } catch {
    return false;
  }
}

