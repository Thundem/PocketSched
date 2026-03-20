import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Lesson, LessonOverride } from '../db/schema';
import { TimeEngine } from './timeEngine';

const timeEngine = new TimeEngine();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestPermissionsAsync() {
  if (Platform.OS === 'web') return false;
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  return finalStatus === 'granted';
}

function parseDateStr(dateStr: string): Date {
  const [d, m, y] = dateStr.split('.');
  return new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
}

export async function scheduleLessonReminders(lessons: Lesson[], overrides: LessonOverride[], hiddenSubgroup: string | null) {
  if (Platform.OS === 'web') return;
  const hasPermission = await requestPermissionsAsync();
  if (!hasPermission) return;

  // Clear existing to avoid duplicates when schedule changes
  await Notifications.cancelAllScheduledNotificationsAsync();

  const now = new Date();
  const next7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    return d;
  });

  for (const dateObj of next7Days) {
    const dateStr = `${String(dateObj.getDate()).padStart(2, '0')}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${dateObj.getFullYear()}`;
    const targetDayOfWeek = dateObj.getDay() === 0 ? 7 : dateObj.getDay();
    const weekFilter = timeEngine.getCurrentWeekType(dateObj);

    const movedAwayIds = new Set(
      overrides.filter(o => o.original_date === dateStr).map(o => o.lesson_id),
    );
    const movedHereMap = new Map(
      overrides.filter(o => o.new_day_of_week === targetDayOfWeek).map(o => [o.lesson_id, o]),
    );

    const dailyLessons = lessons
      .filter(l => {
        if (movedAwayIds.has(l.id)) return false;
        if (l.exam_date) return l.exam_date === dateStr;
        if (movedHereMap.has(l.id)) return !hiddenSubgroup || l.subgroup !== hiddenSubgroup;
        return (
          l.day_of_week === targetDayOfWeek &&
          (l.week_type === 'ALL' || l.week_type === weekFilter) &&
          (!hiddenSubgroup || l.subgroup !== hiddenSubgroup)
        );
      })
      .map(l => {
        const ov = movedHereMap.get(l.id);
        if (!ov) return l;
        return { ...l, start_time: ov.new_start_time ?? l.start_time, end_time: ov.new_end_time ?? l.end_time };
      });

    for (const lesson of dailyLessons) {
      const [h, m] = lesson.start_time.split(':').map(Number);
      
      const lessonStart = new Date(dateObj);
      lessonStart.setHours(h, m, 0, 0);

      const reminderTime = new Date(lessonStart.getTime() - 15 * 60 * 1000); // 15 mins before

      if (reminderTime > now) {
        let bodyText = `Час: ${lesson.start_time} - ${lesson.end_time}`;
        if (lesson.room_or_link) {
          bodyText += ` | Ауд/Посилання: ${lesson.room_or_link}`;
        }
        
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Скоро: ${lesson.subject_name} (${lesson.lesson_type})`,
            body: bodyText,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: reminderTime,
          },
        });
      }
    }
  }
}
