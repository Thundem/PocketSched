import React, { useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { colors } from '../theme/colors';
import LessonCard from '../components/LessonCard';
import { useScheduleStore } from '../stores/ScheduleContext';
import { Lesson } from '../db/schema';

export default function ExamsScreen() {
  const { lessons, isReady, refresh } = useScheduleStore();

  const exams = useMemo(() => {
    if (!isReady) return [];
    
    // Filter exams/deadlines
    const examsList = lessons.filter((l) => !!l.exam_date);
    
    // Sort by exam_date and then by start_time
    examsList.sort((a, b) => {
      // Parse DD.MM.YYYY
      const dateA = a.exam_date!.split('.').reverse().join('-');
      const dateB = b.exam_date!.split('.').reverse().join('-');
      if (dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }
      return a.start_time.localeCompare(b.start_time);
    });
    
    return examsList;
  }, [lessons, isReady]);

  if (!isReady) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyText}>Сесія поки що не планується 🎉</Text>
      <Text style={styles.emptyHint}>
        При додаванні пари вкажіть конкретну дату замість дня тижня, щоб вона з'явилась тут.
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={exams}
        keyExtractor={(item: Lesson) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={renderEmptyState}
        renderItem={({ item, index }) => {
          const showDate = index === 0 || exams[index - 1].exam_date !== item.exam_date;
          return (
            <View style={styles.examWrapper}>
              {showDate && (
                <View style={styles.dateLabel}>
                  <Text style={styles.dateText}>{item.exam_date}</Text>
                </View>
              )}
              <LessonCard
                lesson={item}
                displayDate={item.exam_date || ''}
                onDeleteSuccess={refresh}
              />
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    paddingVertical: 16,
  },
  examWrapper: {
    marginBottom: 8,
  },
  dateLabel: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 4,
  },
  dateText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 100,
  },
  emptyText: {
    color: colors.inactive,
    fontSize: 18,
    fontWeight: '500',
  },
  emptyHint: {
    color: colors.inactive,
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
});
