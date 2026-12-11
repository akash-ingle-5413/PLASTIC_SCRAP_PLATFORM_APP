import { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUser } from '../context/UserContext';
import { userFetch } from '../api/userApi';

type News = {
  id: number;
  title: string;
  category: string;
  createdAt: string;
};

const GREEN = '#1B7F4B';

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

export default function LatestNews() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;
  const [items, setItems] = useState<News[]>([]);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const data = await userFetch<{ news: News[] }>('/news?limit=3', token);
          setItems(data.news);
        } catch {
          // Keep Home usable if news fails to load
        }
      })();
    }, [token])
  );

  if (items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.heading}>Latest News</Text>
        <TouchableOpacity onPress={() => router.push('/news' as any)}>
          <Text style={styles.seeAll}>See all ›</Text>
        </TouchableOpacity>
      </View>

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
            <Text style={[styles.pill, { backgroundColor: c.bg, color: c.fg }]}>
              {n.category.toUpperCase()}
            </Text>
            <Text style={styles.title} numberOfLines={2}>
              {n.title}
            </Text>
            <Text style={styles.meta}>{timeAgo(n.createdAt)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16, marginBottom: 8 },
  headRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  heading: { fontSize: 17, fontWeight: '800', color: '#111' },
  seeAll: { fontSize: 14, fontWeight: '700', color: GREEN },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 12,
    paddingLeft: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E3E8E5',
    overflow: 'hidden',
  },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  pill: {
    alignSelf: 'flex-start',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  title: { fontSize: 15, fontWeight: '700', color: '#111', marginTop: 6, lineHeight: 21 },
  meta: { fontSize: 12, color: '#888', marginTop: 4 },
});