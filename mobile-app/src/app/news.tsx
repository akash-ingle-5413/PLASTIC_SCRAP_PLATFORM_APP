import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUser } from '../context/UserContext';
import { userFetch } from '../api/userApi';

type News = {
  id: number;
  title: string;
  body: string;
  category: string;
  sourceName: string | null;
  link: string | null;
  createdAt: string;
};

const GREEN = '#1B7F4B';
const FILTERS = ['All', 'Prices', 'Policy', 'Market', 'General'];

const CATEGORY_COLORS: Record<string, { bg: string; fg: string }> = {
  Prices: { bg: '#E8F5E9', fg: '#1B7F4B' },
  Policy: { bg: '#E0ECFF', fg: '#1D4ED8' },
  Market: { bg: '#FFEDD5', fg: '#C2410C' },
  General: { bg: '#E5E7EB', fg: '#374151' },
};
const catColor = (c: string) => CATEGORY_COLORS[c] ?? CATEGORY_COLORS.General;

const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs > 1 ? 's' : ''} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
};

const isNew = (iso: string) => Date.now() - new Date(iso).getTime() < 24 * 60 * 60 * 1000;

export default function NewsListScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [items, setItems] = useState<News[]>([]);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (cat: string) => {
    try {
      const qs = cat === 'All' ? '' : `?category=${cat}`;
      const data = await userFetch<{ news: News[] }>(`/news${qs}`, token);
      setItems(data.news);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load news.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load(category);
    }, [token, category])
  );

  const pickCategory = (c: string) => {
    if (c === category) return;
    setLoading(true);
    setCategory(c);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Scrap News</Text>
        <View style={{ width: 50 }} />
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.chip, category === f && styles.chipActive]}
              onPress={() => pickCategory(f)}
            >
              <Text style={[styles.chipText, category === f && styles.chipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(category);
              }}
            />
          }
        >
          {items.map((n) => {
            const c = catColor(n.category);
            return (
              <TouchableOpacity
                key={n.id}
                style={styles.card}
                activeOpacity={0.85}
                onPress={() =>
                  router.push({ pathname: '/news-detail', params: { id: String(n.id) } } as any)
                }
              >
                <View style={[styles.bar, { backgroundColor: c.fg }]} />
                <View style={styles.topRow}>
                  <Text style={[styles.catPill, { backgroundColor: c.bg, color: c.fg }]}>
                    {n.category.toUpperCase()}
                  </Text>
                  {isNew(n.createdAt) && <Text style={styles.newPill}>NEW</Text>}
                </View>
                <Text style={styles.title}>{n.title}</Text>
                <Text style={styles.preview} numberOfLines={2}>
                  {n.body}
                </Text>
                <Text style={styles.meta}>
                  {n.sourceName ? `${n.sourceName} · ` : ''}
                  {timeAgo(n.createdAt)}
                </Text>
              </TouchableOpacity>
            );
          })}
          {items.length === 0 && <Text style={styles.empty}>No news yet. Check back soon.</Text>}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E3E8E5',
  },
  back: { color: GREEN, fontSize: 16, fontWeight: '600', minWidth: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  chipRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFF',
  },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13, fontWeight: '700', color: '#374151' },
  chipTextActive: { color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    paddingLeft: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
    overflow: 'hidden',
  },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  catPill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  newPill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#DC2626',
    color: '#FFF',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#111', marginTop: 8, lineHeight: 23 },
  preview: { fontSize: 14, color: '#555', lineHeight: 20, marginTop: 4 },
  meta: { fontSize: 12, color: '#888', marginTop: 8 },
  empty: { textAlign: 'center', color: '#666', marginTop: 50 },
});