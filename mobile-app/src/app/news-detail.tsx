import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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

const CATEGORY_COLORS: Record<string, { bg: string; fg: string }> = {
  Prices: { bg: '#E8F5E9', fg: '#1B7F4B' },
  Policy: { bg: '#E0ECFF', fg: '#1D4ED8' },
  Market: { bg: '#FFEDD5', fg: '#C2410C' },
  General: { bg: '#E5E7EB', fg: '#374151' },
};
const catColor = (c: string) => CATEGORY_COLORS[c] ?? CATEGORY_COLORS.General;

export default function NewsDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [news, setNews] = useState<News | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const data = await userFetch<{ news: News }>(`/news/${id}`, token);
          setNews(data.news);
        } catch (err: any) {
          Alert.alert('Error', err.message || 'Could not load this news.');
        } finally {
          setLoading(false);
        }
      })();
    }, [token, id])
  );

  const openLink = async () => {
    if (!news?.link) return;
    try {
      await Linking.openURL(news.link);
    } catch {
      Alert.alert('Cannot open link', 'This link could not be opened on your phone.');
    }
  };

  const c = catColor(news?.category ?? 'General');

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>News</Text>
        <View style={{ width: 50 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : !news ? (
        <View style={styles.center}>
          <Text style={styles.empty}>This news is no longer available.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
          <Text style={[styles.catPill, { backgroundColor: c.bg, color: c.fg }]}>
            {news.category.toUpperCase()}
          </Text>
          <Text style={styles.title}>{news.title}</Text>
          <Text style={styles.meta}>
            {news.sourceName ? `${news.sourceName} · ` : ''}
            {new Date(news.createdAt).toLocaleDateString()}
          </Text>
          <View style={styles.divider} />
          <Text style={styles.body}>{news.body}</Text>

          {!!news.link && (
            <TouchableOpacity style={styles.linkBtn} onPress={openLink}>
              <Text style={styles.linkBtnText}>Read full article ›</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFF' },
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
  catPill: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  title: { fontSize: 24, fontWeight: '800', color: '#111', marginTop: 12, lineHeight: 31 },
  meta: { fontSize: 13, color: '#888', marginTop: 8 },
  divider: { height: 1, backgroundColor: '#E5E7EB', marginVertical: 16 },
  body: { fontSize: 16, color: '#333', lineHeight: 26 },
  linkBtn: {
    marginTop: 24,
    backgroundColor: GREEN,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  linkBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  empty: { color: '#666', fontSize: 15 },
});