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
import { useProductNames } from '../hooks/useProductNames';

type Rate = {
  id: number;
  polymer: string;
  productForm: string;
  grade: string;
  rate: number;
  change: number;
  direction: 'up' | 'down' | 'same';
  updatedAt: string;
  isOld: boolean;
};

type HistoryRow = { rate: number; publishedAt: string };

export default function RatesScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;
  const productNames = useProductNames(token);

  const [rates, setRates] = useState<Rate[]>([]);
  const [isSubscriber, setIsSubscriber] = useState(false);
  const [lockedCount, setLockedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [polymer, setPolymer] = useState('All');
  const [openId, setOpenId] = useState<number | null>(null);
  const [history, setHistory] = useState<Record<number, HistoryRow[]>>({});

  const load = async () => {
    try {
      const data = await userFetch<{ rates: Rate[]; isSubscriber: boolean; lockedCount: number }>(
        '/rates',
        token
      );
      setRates(data.rates);
      setIsSubscriber(data.isSubscriber);
      setLockedCount(data.lockedCount);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load rates.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [token])
  );

  const toggleRow = async (rate: Rate) => {
    if (openId === rate.id) {
      setOpenId(null);
      return;
    }
    setOpenId(rate.id);
    if (!isSubscriber || history[rate.id]) return;
    try {
      const d = await userFetch<{ history: HistoryRow[] }>(`/rates/${rate.id}/history`, token);
      setHistory((prev) => ({ ...prev, [rate.id]: d.history }));
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load the history.');
    }
  };

  const polymers = [
  'All',
  ...Array.from(new Set([...productNames, ...rates.map((r) => r.polymer)])).sort((a, b) =>
    a.localeCompare(b)
  ),
];
  const visible = rates.filter((r) => polymer === 'All' || r.polymer === polymer);

  const changeText = (r: Rate) =>
    r.direction === 'up'
      ? `▲ ₹${Math.abs(r.change)}`
      : r.direction === 'down'
      ? `▼ ₹${Math.abs(r.change)}`
      : '— No change';

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Daily Rates</Text>
        <View style={{ width: 50 }} />
      </View>

      <View style={styles.chips}>
        {polymers.map((p) => (
          <TouchableOpacity
            key={p}
            style={[styles.chip, polymer === p && styles.chipOn]}
            onPress={() => setPolymer(p)}
          >
            <Text style={[styles.chipText, polymer === p && styles.chipTextOn]}>{p}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
            />
          }
        >
          {visible.length === 0 && <Text style={styles.empty}>No rates published yet.</Text>}

          {visible.map((r) => (
            <TouchableOpacity key={r.id} style={styles.card} onPress={() => toggleRow(r)} activeOpacity={0.8}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {r.polymer} · {r.productForm && r.productForm !== '-' ? ` · ${r.productForm}` : ''}
                  </Text>
                 {r.grade && r.grade !== '-' ? <Text style={styles.sub}>{r.grade}</Text> : null}
                  <Text style={styles.sub}>Updated {new Date(r.updatedAt).toLocaleString()}</Text>
                  {r.isOld && <Text style={styles.old}>Old rate</Text>}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.price}>₹{r.rate} / kg</Text>
                  <Text
                    style={[
                      styles.change,
                      { color: r.direction === 'up' ? GREEN : r.direction === 'down' ? '#D32F2F' : '#777' },
                    ]}
                  >
                    {changeText(r)}
                  </Text>
                </View>
              </View>

              {openId === r.id && (
                <View style={styles.history}>
                  {!isSubscriber ? (
                    <Text style={styles.sub}>Subscribe to see the 30 day rate history.</Text>
                  ) : !history[r.id] ? (
                    <ActivityIndicator color={GREEN} />
                  ) : history[r.id].length === 0 ? (
                    <Text style={styles.sub}>No history yet.</Text>
                  ) : (
                    history[r.id].map((h, i) => (
                      <View key={i} style={styles.histRow}>
                        <Text style={styles.sub}>{new Date(h.publishedAt).toLocaleDateString()}</Text>
                        <Text style={styles.histRate}>₹{h.rate}</Text>
                      </View>
                    ))
                  )}
                </View>
              )}
            </TouchableOpacity>
          ))}

          {!isSubscriber && lockedCount > 0 && (
            <View style={styles.lockBox}>
              <Text style={styles.lockText}>
                {lockedCount} more rate{lockedCount === 1 ? '' : 's'} for subscribers. Contact the
                CodeOne team to subscribe.
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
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
  back: { color: GREEN, fontSize: 16, fontWeight: '600', width: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16, paddingBottom: 0 },
  chip: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#FFF',
  },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13, fontWeight: '600', color: '#444' },
  chipTextOn: { color: '#FFF' },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: 15, fontWeight: '700', color: '#111' },
  sub: { fontSize: 12, color: '#666', marginTop: 3 },
  old: { fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: 4 },
  price: { fontSize: 16, fontWeight: '700', color: '#111' },
  change: { fontSize: 12, fontWeight: '600', marginTop: 3 },
  history: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  histRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  histRate: { fontSize: 13, fontWeight: '600', color: '#222' },
  lockBox: { backgroundColor: '#FEF3C7', borderRadius: 8, padding: 12, marginTop: 4 },
  lockText: { fontSize: 13, color: '#92400E', textAlign: 'center' },
});