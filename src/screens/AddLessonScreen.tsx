import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, TouchableOpacity, Alert, Switch, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';

const PREDEFINED_LESSONS = [
  { label: '1 пара', start: '08:30', end: '09:50' },
  { label: '2 пара', start: '10:10', end: '11:30' },
  { label: '3 пара', start: '11:50', end: '13:10' },
  { label: '4 пара', start: '13:30', end: '14:50' },
  { label: '5 пара', start: '15:05', end: '16:25' },
  { label: '6 пара', start: '16:40', end: '18:00' },
  { label: '7 пара', start: '18:10', end: '19:30' },
  { label: '8 пара', start: '19:40', end: '21:00' },
  { label: 'Свій час', start: '', end: '' }, // Для ручного вводу
];

/** TextInput що завжди показує початок тексту, а не кінець */
function AppInput(props: React.ComponentProps<typeof TextInput>) {
  const [sel, setSel] = useState<{ start: number; end: number } | undefined>({ start: 0, end: 0 });
  return (
    <TextInput
      {...props}
      selection={sel}
      onFocus={(e) => { setSel(undefined); props.onFocus?.(e); }}
      onBlur={(e) => { setSel({ start: 0, end: 0 }); props.onBlur?.(e); }}
    />
  );
}
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { insertLesson, updateLesson } from '../db/database';
import { useScheduleStore } from '../stores/ScheduleContext';
import { WeekType, Lesson } from '../db/schema';

export default function AddLessonScreen() {
  const navigation = useNavigation();
  const route = useRoute<any>();
  // Отримуємо пару для редагування, якщо вона була передана через навігацію
  const editLesson = route.params?.lesson as Lesson | undefined;

  const [subjectName, setSubjectName] = useState(editLesson?.subject_name || '');
  const [teacher, setTeacher] = useState(editLesson?.teacher || '');
  const [teacherPosition, setTeacherPosition] = useState(editLesson?.teacher_position || '');
  const [room, setRoom] = useState(editLesson?.room_or_link || '');
  const [startTime, setStartTime] = useState(editLesson?.start_time || '08:30');
  const [endTime, setEndTime] = useState(editLesson?.end_time || '09:50');
  
  // Визначення обраного слоту часу
  const initialSlot = PREDEFINED_LESSONS.find(p => p.start === editLesson?.start_time && p.end === editLesson?.end_time);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number>(initialSlot ? PREDEFINED_LESSONS.indexOf(initialSlot) : 0);

  // Для нативного пікера часу
  const [showTimePicker, setShowTimePicker] = useState<'start' | 'end' | null>(null);
  const [lessonType, setLessonType] = useState(
    editLesson?.lesson_type?.replace(/\s*•\s*[12]\s*півпара\s*/gi, '').trim() || 'Лекція'
  );
  const [halfPart, setHalfPart] = useState<'' | '1' | '2'>(
    (editLesson?.lesson_type?.match(/•\s*([12])\s*півпара/i)?.[1] || '') as '' | '1' | '2'
  );
  const [weekType, setWeekType] = useState<WeekType>(editLesson?.week_type || 'ALL');
  const [dayOfWeek, setDayOfWeek] = useState(editLesson?.day_of_week || 1);
  const [isExam, setIsExam] = useState(!!editLesson?.exam_date);
  const [examDate, setExamDate] = useState(editLesson?.exam_date || '');

  // Динамічно міняємо заголовок вікна, в залежності від того, це редагування чи створення
  useEffect(() => {
    navigation.setOptions({ title: editLesson ? 'Редагувати пару' : 'Додати пару' });
  }, [editLesson, navigation]);

  const { refresh } = useScheduleStore();

  const handleSlotSelect = (index: number) => {
    setSelectedSlotIndex(index);
    if (index !== PREDEFINED_LESSONS.length - 1) {
      setStartTime(PREDEFINED_LESSONS[index].start);
      setEndTime(PREDEFINED_LESSONS[index].end);
    }
  };

  const handleTimeChange = (event: any, selectedDate?: Date) => {
    if (Platform.OS !== 'ios') setShowTimePicker(null); // Ховаємо пікер на Android після вибору
    if (selectedDate) {
      const formattedTime = `${String(selectedDate.getHours()).padStart(2, '0')}:${String(selectedDate.getMinutes()).padStart(2, '0')}`;
      if (showTimePicker === 'start') setStartTime(formattedTime);
      if (showTimePicker === 'end') setEndTime(formattedTime);
    }
  };

  const parseDateToDayOfWeek = (dateString: string) => {
    const [d, m, y] = dateString.split('.');
    if (!d || !m || !y) return 1;
    const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
    let day = dateObj.getDay();
    return day === 0 ? 7 : day; // Неділя - 7, щоб збігалося з твоєю логікою
  };

  const handleSave = async () => {
    if (!subjectName || !startTime || !endTime || (isExam && !examDate.trim())) {
      Alert.alert('Помилка', 'Заповніть обов\'язкові поля');
      return;
    }

    try {
      const lessonData: Lesson = {
        id: editLesson ? editLesson.id : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
        subject_name: subjectName,
        lesson_type: isExam ? 'Екзамен' : (halfPart ? `${lessonType} • ${halfPart} півпара` : lessonType),
        teacher,
        teacher_position: teacherPosition,
        room_or_link: room,
        start_time: startTime,
        end_time: endTime,
        day_of_week: isExam ? parseDateToDayOfWeek(examDate.trim()) : dayOfWeek,
        week_type: isExam ? 'ALL' : weekType,
        exam_date: isExam ? examDate.trim() : null,
      };

      if (editLesson) {
        await updateLesson(lessonData);
      } else {
        await insertLesson(lessonData);
      }
      await refresh();
      navigation.goBack();
    } catch (e) {
      Alert.alert('Помилка', 'Не вдалося зберегти пару');
      console.error(e);
    }
  };

  const days = ['Пн', 'Вв', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const types: { label: string; value: string }[] = [
    { label: 'Л', value: 'Лекція' },
    { label: 'Лаб', value: 'Лабораторна' },
    { label: 'ПрС', value: 'Практика' },
  ];
  const weeks = [{ label: 'Кожен', val: 'ALL' }, { label: 'Чисельник', val: 'NUMERATOR' }, { label: 'Знаменник', val: 'DENOMINATOR' }];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
      {/* Назва */}
      <Text style={styles.label}>Назва предмету *</Text>
      <AppInput 
        style={styles.input} 
        placeholder="Вища математика..." 
        placeholderTextColor={colors.inactive}
        value={subjectName} 
        onChangeText={setSubjectName} 
      />

      <View style={styles.row}>
        <View style={styles.flex1}>
          <Text style={styles.label}>Викладач</Text>
          <AppInput style={styles.input} placeholder="Іванов І.І." placeholderTextColor={colors.inactive} value={teacher} onChangeText={setTeacher} />
        </View>
        <View style={{ width: 16 }} />
        <View style={styles.flex1}>
          <Text style={styles.label}>Посада (опційно)</Text>
          <AppInput style={styles.input} placeholder="Доцент..." placeholderTextColor={colors.inactive} value={teacherPosition} onChangeText={setTeacherPosition} />
        </View>
      </View>
      
      <View style={styles.row}>
        <View style={styles.flex1}>
          <Text style={styles.label}>Аудиторія / Лінк</Text>
          <AppInput style={styles.input} placeholder="Ауд. 402" placeholderTextColor={colors.inactive} value={room} onChangeText={setRoom} />
        </View>
      </View>

      <Text style={styles.label}>Час пари *</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        {PREDEFINED_LESSONS.map((slot, index) => (
          <TouchableOpacity 
            key={index} 
            style={[styles.timeChip, selectedSlotIndex === index && styles.timeChipActive]}
            onPress={() => handleSlotSelect(index)}
          >
            <Text style={[styles.timeChipText, selectedSlotIndex === index && styles.timeChipTextActive]}>
              {slot.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {selectedSlotIndex === PREDEFINED_LESSONS.length - 1 && (
        <View style={styles.row}>
          <View style={styles.flex1}>
            <Text style={styles.label}>Початок (HH:MM)</Text>
            <TouchableOpacity style={styles.input} onPress={() => setShowTimePicker('start')}>
              <Text style={{ color: colors.onBackground, fontSize: 16 }}>{startTime}</Text>
            </TouchableOpacity>
          </View>
          <View style={{ width: 16 }} />
          <View style={styles.flex1}>
            <Text style={styles.label}>Кінець (HH:MM)</Text>
            <TouchableOpacity style={styles.input} onPress={() => setShowTimePicker('end')}>
              <Text style={{ color: colors.onBackground, fontSize: 16 }}>{endTime}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {showTimePicker && (
        <DateTimePicker
          value={new Date()}
          mode="time"
          is24Hour={true}
          display="default"
          onChange={handleTimeChange}
        />
      )}

      {/* Тип пари */}
      <Text style={styles.label}>Тип пари</Text>
      <View style={styles.segmentWrap}>
        {types.map(t => (
          <TouchableOpacity
            key={t.value}
            style={[styles.segmentBtn, lessonType === t.value && styles.segmentBtnActive]}
            onPress={() => setLessonType(t.value)}
          >
            <Text style={[styles.segmentText, lessonType === t.value && styles.segmentTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Це екзамен */}
      <View style={styles.switchRow}>
        <Text style={[styles.label, { marginTop: 0, marginBottom: 0, flex: 1 }]}>Це екзамен</Text>
        <Switch
          value={isExam}
          onValueChange={setIsExam}
          trackColor={{ false: colors.inactive, true: colors.primary }}
          thumbColor="#fff"
        />
      </View>

      {isExam ? (
        <>
          <Text style={styles.label}>Дата (ДД.ММ.РРРР) *</Text>
          <AppInput
            style={styles.input}
            placeholder="25.06.2026"
            placeholderTextColor={colors.inactive}
            value={examDate}
            onChangeText={setExamDate}
            keyboardType="numeric"
          />
        </>
      ) : (
        <>
          {/* Пів пари */}
          <Text style={styles.label}>Пів пари</Text>
          <View style={styles.segmentWrap}>
            {([{ val: '' as '' | '1' | '2', label: 'Ціла' }, { val: '1' as '' | '1' | '2', label: '1пп' }, { val: '2' as '' | '1' | '2', label: '2пп' }]).map(h => (
              <TouchableOpacity
                key={h.val || 'full'}
                style={[styles.segmentBtn, halfPart === h.val && styles.segmentBtnActive]}
                onPress={() => setHalfPart(h.val)}
              >
                <Text style={[styles.segmentText, halfPart === h.val && styles.segmentTextActive]}>{h.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* День тижня */}
          <Text style={styles.label}>День тижня</Text>
          <View style={styles.segmentWrap}>
            {days.map((d, index) => (
              <TouchableOpacity
                key={d}
                style={[styles.segmentBtn, dayOfWeek === index + 1 && styles.segmentBtnActive]}
                onPress={() => setDayOfWeek(index + 1)}
              >
                <Text style={[styles.segmentText, dayOfWeek === index + 1 && styles.segmentTextActive]}>{d}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Тип тижня */}
          <Text style={styles.label}>Який тиждень</Text>
          <View style={styles.segmentWrap}>
            {weeks.map(w => (
              <TouchableOpacity
                key={w.val}
                style={[styles.segmentBtn, weekType === w.val && styles.segmentBtnActive]}
                onPress={() => setWeekType(w.val as WeekType)}
              >
                <Text style={[styles.segmentText, weekType === w.val && styles.segmentTextActive]}>{w.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
        <Text style={styles.saveBtnText}>Зберегти пару</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: 16,
  },
  label: {
    color: colors.onSurface,
    fontSize: 14,
    marginBottom: 8,
    marginTop: 16,
    fontWeight: 'bold',
  },
  input: {
    backgroundColor: colors.surface,
    color: colors.onBackground,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.separator,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flex1: {
    flex: 1,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.separator,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.separator,
  },
  segmentBtnActive: {
    backgroundColor: colors.primaryVariant,
  },
  segmentText: {
    color: colors.inactive,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: colors.onBackground,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 32,
  },
  saveBtnText: {
    color: colors.onPrimary,
    fontSize: 18,
    fontWeight: 'bold',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 4,
  },
  timeChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.separator,
    marginRight: 8,
  },
  timeChipActive: {
    backgroundColor: colors.primaryVariant,
    borderColor: colors.primary,
  },
  timeChipText: {
    color: colors.inactive,
    fontWeight: '600',
  },
  timeChipTextActive: {
    color: colors.primary,
  },
});