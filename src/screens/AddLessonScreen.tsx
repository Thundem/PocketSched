import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  Platform,
  Modal,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors } from '../theme/colors';
import { insertLesson, updateLesson } from '../db/database';
import { useScheduleStore } from '../stores/ScheduleContext';
import { WeekType, Lesson } from '../db/schema';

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

const DEFAULT_POSITIONS = [
  'Доцент',
  'Професор',
  'Старший викладач',
  'Викладач',
  'Асистент',
];

const MONTH_NAMES = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

function formatDateDDMMYYYY(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

function parseDDMMYYYY(str: string): Date | null {
  if (!str) return null;
  const parts = str.split('.');
  if (parts.length !== 3) return null;
  const [d, m, y] = parts.map(Number);
  if (!d || !m || !y) return null;
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return null;
  return dt;
}

/** Витягує викладача та посаду з пари (враховуючи OCR-рядки типу "доцент Іваненко І.П.") */
function extractInitialTeacherAndPos(lesson?: Lesson): { teacher: string; position: string } {
  if (!lesson) return { teacher: '', position: '' };
  if (lesson.teacher_position?.trim()) {
    return { teacher: lesson.teacher || '', position: lesson.teacher_position.trim() };
  }
  const rawTeacher = lesson.teacher || '';
  const match = rawTeacher.match(/^(старший викладач|доцент|асистент|професор|викладач)\s+(.+)$/i);
  if (match) {
    const rawPos = match[1];
    const normalizedPos = rawPos.charAt(0).toUpperCase() + rawPos.slice(1).toLowerCase();
    return { teacher: match[2].trim(), position: normalizedPos };
  }
  return { teacher: rawTeacher, position: '' };
}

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

export default function AddLessonScreen() {
  const navigation = useNavigation();
  const route = useRoute<any>();
  const { lessons, refresh } = useScheduleStore();

  // Пара для редагування АБО шаблон пари для створення екзамену
  const editLesson = route.params?.lesson as Lesson | undefined;
  const examFromLesson = route.params?.examFromLesson as Lesson | undefined;
  const sourceLesson = editLesson ?? examFromLesson;

  const initialTeacherInfo = useMemo(() => extractInitialTeacherAndPos(sourceLesson), [sourceLesson]);

  // Збираємо список звичних посад + тих, які вже є в збережених парах
  const positionOptions = useMemo(() => {
    const list = [...DEFAULT_POSITIONS];
    const seenLower = new Set(list.map(p => p.toLowerCase()));
    for (const l of lessons) {
      const pos = l.teacher_position?.trim();
      if (pos && !seenLower.has(pos.toLowerCase())) {
        seenLower.add(pos.toLowerCase());
        list.push(pos);
      }
    }
    return list;
  }, [lessons]);

  // Визначаємо початкове значення посади та чи це режим "Інше"
  const matchedPreset = useMemo(() => {
    const initPos = initialTeacherInfo.position;
    if (!initPos) return '';
    return positionOptions.find(p => p.toLowerCase() === initPos.toLowerCase()) || null;
  }, [initialTeacherInfo.position, positionOptions]);

  const [subjectName, setSubjectName] = useState(sourceLesson?.subject_name || '');
  const [teacher, setTeacher] = useState(initialTeacherInfo.teacher);
  const [teacherPosition, setTeacherPosition] = useState(
    matchedPreset !== null ? matchedPreset : initialTeacherInfo.position
  );
  const [isCustomPosition, setIsCustomPosition] = useState(
    Boolean(initialTeacherInfo.position && matchedPreset === null)
  );
  const [positionModalVisible, setPositionModalVisible] = useState(false);
  const customPosInputRef = useRef<TextInput>(null);

  const [room, setRoom] = useState(sourceLesson?.room_or_link || '');
  const [startTime, setStartTime] = useState(sourceLesson?.start_time || '08:30');
  const [endTime, setEndTime] = useState(sourceLesson?.end_time || '09:50');

  // Визначення обраного слоту часу
  const initialSlotIndex = useMemo(() => {
    if (!sourceLesson) return 0;
    const idx = PREDEFINED_LESSONS.findIndex(
      p => p.start === sourceLesson.start_time && p.end === sourceLesson.end_time
    );
    return idx !== -1 ? idx : PREDEFINED_LESSONS.length - 1;
  }, [sourceLesson]);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number>(initialSlotIndex);

  // Для нативного пікера часу
  const [showTimePicker, setShowTimePicker] = useState<'start' | 'end' | null>(null);

  const rawSourceType = sourceLesson?.lesson_type?.replace(/\s*•\s*[12]\s*півпара\s*/gi, '').trim();
  const [lessonType, setLessonType] = useState(
    rawSourceType && rawSourceType !== 'Екзамен' ? rawSourceType : 'Лекція'
  );
  const [halfPart, setHalfPart] = useState<'' | '1' | '2'>(
    (sourceLesson?.lesson_type?.match(/•\s*([12])\s*півпара/i)?.[1] || '') as '' | '1' | '2'
  );
  const [weekType, setWeekType] = useState<WeekType>(sourceLesson?.week_type || 'ALL');
  const [dayOfWeek, setDayOfWeek] = useState(sourceLesson?.day_of_week || 1);
  const [isExam, setIsExam] = useState(Boolean(editLesson?.exam_date || examFromLesson));
  const [examDate, setExamDate] = useState(editLesson?.exam_date || '');

  // Стан календаря для вибору дати екзамену
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [calYear, setCalYear] = useState(() => (parseDDMMYYYY(editLesson?.exam_date || '') ?? new Date()).getFullYear());
  const [calMonth, setCalMonth] = useState(() => (parseDDMMYYYY(editLesson?.exam_date || '') ?? new Date()).getMonth());

  // Динамічно міняємо заголовок вікна
  useEffect(() => {
    const title = editLesson
      ? (isExam ? 'Редагувати екзамен' : 'Редагувати пару')
      : (isExam ? 'Створити екзамен' : 'Додати пару');
    navigation.setOptions({ title });
  }, [editLesson, isExam, navigation]);

  const openCalendar = () => {
    const base = parseDDMMYYYY(examDate) ?? new Date();
    setCalYear(base.getFullYear());
    setCalMonth(base.getMonth());
    setCalendarVisible(true);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const calendarCells = useMemo(() => {
    const firstDowRaw = new Date(calYear, calMonth, 1).getDay();
    const leadingEmpty = firstDowRaw === 0 ? 6 : firstDowRaw - 1;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: (number | null)[] = Array(leadingEmpty).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [calYear, calMonth]);

  const todayStr = useMemo(() => formatDateDDMMYYYY(new Date()), []);

  const handleSelectDay = (day: number) => {
    const chosen = new Date(calYear, calMonth, day);
    setExamDate(formatDateDDMMYYYY(chosen));
    setCalendarVisible(false);
  };

  const handleSlotSelect = (index: number) => {
    setSelectedSlotIndex(index);
    if (index !== PREDEFINED_LESSONS.length - 1) {
      setStartTime(PREDEFINED_LESSONS[index].start);
      setEndTime(PREDEFINED_LESSONS[index].end);
    }
  };

  const handleTimeChange = (event: any, selectedDate?: Date) => {
    if (Platform.OS !== 'ios') setShowTimePicker(null);
    if (event?.type === 'dismissed') return;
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
    const day = dateObj.getDay();
    return day === 0 ? 7 : day;
  };

  const handleSave = async () => {
    if (!subjectName.trim() || !startTime || !endTime || (isExam && !examDate.trim())) {
      Alert.alert('Помилка', isExam && !examDate.trim() ? 'Оберіть дату екзамену' : 'Заповніть обов\'язкові поля');
      return;
    }

    try {
      const lessonData: Lesson = {
        id: editLesson ? editLesson.id : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
        subject_name: subjectName.trim(),
        lesson_type: isExam ? 'Екзамен' : (halfPart ? `${lessonType} • ${halfPart} півпара` : lessonType),
        teacher: teacher.trim(),
        teacher_position: teacherPosition.trim() || undefined,
        room_or_link: room.trim(),
        start_time: startTime,
        end_time: endTime,
        day_of_week: isExam ? parseDateToDayOfWeek(examDate.trim()) : dayOfWeek,
        subgroup: isExam ? undefined : editLesson?.subgroup,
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

  const positionDisplayLabel = isCustomPosition
    ? 'Інше'
    : (teacherPosition || 'Не обрано');

  const examDateLabel = useMemo(() => {
    if (!examDate) return '';
    const dt = parseDDMMYYYY(examDate);
    if (!dt) return examDate;
    const dow = dt.getDay() === 0 ? 7 : dt.getDay();
    return `${examDate} (${WEEKDAY_SHORT[dow - 1]})`;
  }, [examDate]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
    >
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
          <AppInput
            style={styles.input}
            placeholder="Іванов І.І."
            placeholderTextColor={colors.inactive}
            value={teacher}
            onChangeText={setTeacher}
          />
        </View>
        <View style={{ width: 16 }} />
        <View style={styles.flex1}>
          <Text style={styles.label}>Посада (опційно)</Text>
          <TouchableOpacity
            style={styles.selectBtn}
            activeOpacity={0.75}
            onPress={() => setPositionModalVisible(true)}
          >
            <Text
              style={[
                styles.selectBtnText,
                !isCustomPosition && !teacherPosition && { color: colors.inactive },
              ]}
              numberOfLines={1}
            >
              {positionDisplayLabel}
            </Text>
            <Ionicons name="chevron-down" size={18} color={colors.inactive} />
          </TouchableOpacity>
        </View>
      </View>

      {isCustomPosition && (
        <View style={{ marginTop: 10 }}>
          <TextInput
            ref={customPosInputRef}
            style={styles.input}
            placeholder="Введіть власну посаду..."
            placeholderTextColor={colors.inactive}
            value={teacherPosition}
            onChangeText={setTeacherPosition}
          />
        </View>
      )}

      <View style={styles.row}>
        <View style={styles.flex1}>
          <Text style={styles.label}>Аудиторія / Лінк</Text>
          <AppInput
            style={styles.input}
            placeholder="Ауд. 402"
            placeholderTextColor={colors.inactive}
            value={room}
            onChangeText={setRoom}
          />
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
          <Text style={styles.label}>Дата екзамену *</Text>
          <TouchableOpacity
            style={styles.datePickerBtn}
            activeOpacity={0.75}
            onPress={openCalendar}
          >
            <Ionicons name="calendar-outline" size={20} color={colors.primary} />
            <Text style={[styles.datePickerBtnText, !examDate && { color: colors.inactive }]}>
              {examDate ? examDateLabel : 'Оберіть дату з календаря...'}
            </Text>
            <Ionicons name="chevron-down" size={18} color={colors.inactive} />
          </TouchableOpacity>
        </>
      ) : (
        <>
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
        <Text style={styles.saveBtnText}>{isExam ? 'Зберегти екзамен' : 'Зберегти пару'}</Text>
      </TouchableOpacity>

      {/* Модал вибору посади (Select) */}
      <Modal
        visible={positionModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPositionModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setPositionModalVisible(false)}
          />
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Оберіть посаду</Text>

            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {/* Без посади */}
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setIsCustomPosition(false);
                  setTeacherPosition('');
                  setPositionModalVisible(false);
                }}
              >
                <Text style={[styles.optionText, { color: colors.inactive }]}>Не вказано</Text>
                {!isCustomPosition && !teacherPosition && (
                  <Ionicons name="checkmark" size={20} color={colors.primary} />
                )}
              </TouchableOpacity>

              {/* Звичні та вже існуючі посади */}
              {positionOptions.map((pos) => {
                const isSelected = !isCustomPosition && teacherPosition.toLowerCase() === pos.toLowerCase();
                return (
                  <TouchableOpacity
                    key={pos}
                    style={styles.optionRow}
                    onPress={() => {
                      setIsCustomPosition(false);
                      setTeacherPosition(pos);
                      setPositionModalVisible(false);
                    }}
                  >
                    <Text style={[styles.optionText, isSelected && styles.optionTextActive]}>{pos}</Text>
                    {isSelected && <Ionicons name="checkmark" size={20} color={colors.primary} />}
                  </TouchableOpacity>
                );
              })}

              {/* Інше — власний ввід */}
              <TouchableOpacity
                style={[styles.optionRow, { borderBottomWidth: 0 }]}
                onPress={() => {
                  if (!isCustomPosition) {
                    setTeacherPosition('');
                  }
                  setIsCustomPosition(true);
                  setPositionModalVisible(false);
                  setTimeout(() => customPosInputRef.current?.focus(), 150);
                }}
              >
                <Text style={[styles.optionText, isCustomPosition && styles.optionTextActive]}>
                  Інше (вписати власне)...
                </Text>
                {isCustomPosition && <Ionicons name="checkmark" size={20} color={colors.primary} />}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Модал-календар для дати екзамену */}
      <Modal
        visible={calendarVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setCalendarVisible(false)}
          />
          <View style={styles.calendarSheet}>
            <View style={styles.modalHandle} />

            {/* Перемикач місяця і року */}
            <View style={styles.calHeader}>
              <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(-1)}>
                <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
              </TouchableOpacity>
              <Text style={styles.calHeaderTitle}>
                {MONTH_NAMES[calMonth]} {calYear}
              </Text>
              <TouchableOpacity style={styles.calNavBtn} onPress={() => shiftMonth(1)}>
                <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
              </TouchableOpacity>
            </View>

            {/* Дні тижня */}
            <View style={styles.calWeekRow}>
              {WEEKDAY_SHORT.map((wd, idx) => (
                <Text
                  key={wd}
                  style={[styles.calWeekdayText, idx >= 5 && { color: colors.primary }]}
                >
                  {wd}
                </Text>
              ))}
            </View>

            {/* Сітка днів місяця */}
            {calendarCells.map((week, wIdx) => (
              <View key={wIdx} style={styles.calWeekRow}>
                {week.map((day, dIdx) => {
                  if (day === null) {
                    return <View key={dIdx} style={styles.calDayCell} />;
                  }
                  const cellStr = `${String(day).padStart(2, '0')}.${String(calMonth + 1).padStart(2, '0')}.${calYear}`;
                  const isSelected = examDate === cellStr;
                  const isToday = todayStr === cellStr;
                  return (
                    <TouchableOpacity
                      key={dIdx}
                      style={[
                        styles.calDayCell,
                        isToday && !isSelected && styles.calDayCellToday,
                        isSelected && styles.calDayCellSelected,
                      ]}
                      onPress={() => handleSelectDay(day)}
                    >
                      <Text
                        style={[
                          styles.calDayText,
                          isToday && !isSelected && { color: colors.primary, fontWeight: 'bold' },
                          isSelected && styles.calDayTextSelected,
                        ]}
                      >
                        {day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}

            {/* Швидкі дії календаря */}
            <View style={styles.calFooter}>
              <TouchableOpacity
                style={styles.calTodayBtn}
                onPress={() => {
                  const now = new Date();
                  setExamDate(formatDateDDMMYYYY(now));
                  setCalendarVisible(false);
                }}
              >
                <Text style={styles.calTodayBtnText}>Сьогодні</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.calCloseBtn}
                onPress={() => setCalendarVisible(false)}
              >
                <Text style={styles.calCloseBtnText}>Закрити</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  selectBtn: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.separator,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  selectBtnText: {
    color: colors.onBackground,
    fontSize: 16,
    flex: 1,
  },
  datePickerBtn: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: colors.separator,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  datePickerBtnText: {
    color: colors.onBackground,
    fontSize: 16,
    flex: 1,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: colors.separator,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    color: colors.inactive,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.separator,
  },
  optionText: {
    color: colors.onSurface,
    fontSize: 16,
  },
  optionTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  calendarSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  calHeaderTitle: {
    color: colors.onBackground,
    fontSize: 18,
    fontWeight: 'bold',
  },
  calNavBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
  calWeekRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 6,
  },
  calWeekdayText: {
    flex: 1,
    textAlign: 'center',
    color: colors.inactive,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 4,
  },
  calDayCell: {
    flex: 1,
    aspectRatio: 1,
    maxHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    marginHorizontal: 2,
  },
  calDayCellToday: {
    borderWidth: 1,
    borderColor: colors.primary,
  },
  calDayCellSelected: {
    backgroundColor: colors.primary,
  },
  calDayText: {
    color: colors.onSurface,
    fontSize: 15,
  },
  calDayTextSelected: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
  calFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.separator,
  },
  calTodayBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
  calTodayBtnText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
  },
  calCloseBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  calCloseBtnText: {
    color: colors.inactive,
    fontSize: 15,
    fontWeight: '600',
  },
});
