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
import { adminFetch } from '../../../api/adminApi';
import { useAdmin } from '../../../context/AdminContext';

type Stats = {
  totalSubscribers: number;
  newThisWeek: number;
  freeUsers: number;
  verificationPending: number;
  verified: number;
  blocked: number;
  openPinRequests: number;
};

type OfferStats = {
  activeOffers: number;
  postedToday: number;
  expired: number;
  removed: number;
  buyOffers: number;
  sellOffers: number;
};

export default function DashboardScreen() {
  const router = useRouter();
  const { admin } = useAdmin();

  const [stats, setStats] = useState<Stats | null>(null);
  const [offerStats, setOfferStats] = useState<OfferStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
            const [data, offerData] = await Promise.all([
        adminFetch<Stats>('/admin/stats'),
        adminFetch<OfferStats>('/admin/offer-stats'),
      ]);
      setStats(data);
      setOfferStats(offerData);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load the dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Reload every time this tab is opened
  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  const cards: { label: string; value: number | undefined; tab?: string; warn?: boolean }[] = [
    { label: 'Total subscribers', value: stats?.totalSubscribers, tab: 'subscribers' },
    { label: 'New this week', value: stats?.newThisWeek, tab: 'subscribers' },
    { label: 'Free users', value: stats?.freeUsers, tab: 'subscribers' },
    { label: 'Verification pending', value: stats?.verificationPending, tab: 'subscribers' },
    { label: 'Verified', value: stats?.verified, tab: 'subscribers' },
    { label: 'Blocked', value: stats?.blocked, tab: 'subscribers' },
    { label: 'Active offers', value: offerStats?.activeOffers, tab: 'offers' },
    { label: 'Offers posted today', value: offerStats?.postedToday, tab: 'offers' },
    { label: 'Buy offers', value: offerStats?.buyOffers, tab: 'offers' },
    { label: 'Sell offers', value: offerStats?.sellOffers, tab: 'offers' },
    {
      label: 'Open PIN requests',
      value: stats?.openPinRequests,
      tab: 'pin-requests',
      warn: (stats?.openPinRequests ?? 0) > 0,
    },
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: 16 }}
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
      <Text style={styles.hello}>Hello, {admin?.name}</Text>
      <Text style={styles.sub}>Pull down to refresh</Text>

      <View style={styles.grid}>
        {cards.map((c) => (
          <TouchableOpacity
            key={c.label}
            style={[styles.card, c.warn && styles.cardWarn]}
            disabled={!c.tab}
            onPress={() => c.tab && router.push(`/admin/${c.tab}` as any)}
          >
            <Text style={[styles.value, c.warn && styles.valueWarn]}>{c.value ?? 0}</Text>
            <Text style={styles.label}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.note}>
        More numbers (plan revenue, banners) will appear when those features are built.
      </Text>
    </ScrollView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  hello: { fontSize: 20, fontWeight: '700', color: GREEN },
  sub: { fontSize: 12, color: '#777', marginTop: 2, marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  cardWarn: { borderColor: '#E65100', backgroundColor: '#FFF8F0' },
  value: { fontSize: 28, fontWeight: '700', color: GREEN },
  valueWarn: { color: '#E65100' },
  label: { fontSize: 13, color: '#555', marginTop: 4 },
  note: { fontSize: 12, color: '#888', textAlign: 'center', marginTop: 8 },
});