import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { adminFetch } from '../../../api/adminApi';

type Subscriber = {
  id: number;
  full_name: string;
  firm_name: string;
  mobile: string;
  business_type: string;
  city: string;
  state: string;
  account_status: 'active' | 'blocked';
  verification_status: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  created_at: string;
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Verification pending' },
  { key: 'blocked', label: 'Blocked' },
];

export default function SubscribersScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const load = async () => {
    try {
      const q = `?search=${encodeURIComponent(search.trim())}&filter=${filter}`;
      const data = await adminFetch<{ subscribers: Subscriber[] }>(`/admin/subscribers${q}`);
      setItems(data.subscribers);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load subscribers.');
    } finally {
      setLoading(false);
    }
  };

  // Reload when the tab opens, or when the search / filter changes
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(load, 300);
      return () => clearTimeout(t);
    }, [search, filter])
  );

  const renderItem = ({ item }: { item: Subscriber }) => {
    const blocked = item.account_status === 'blocked';
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => router.push(`/admin/subscriber/${item.id}` as any)}
      >
        <View style={styles.cardTop}>
          <Text style={styles.name}>{item.full_name}</Text>
          {blocked && <Text style={[styles.badge, styles.badgeBlocked]}>Blocked</Text>}
          {!blocked && item.verification_status === 'pending' && (
            <Text style={[styles.badge, styles.badgePending]}>Pending</Text>
          )}
          {!blocked && item.verification_status === 'approved' && (
            <Text style={[styles.badge, styles.badgeOk]}>Verified</Text>
          )}
        </View>
        <Text style={styles.line}>{item.firm_name}</Text>
        <Text style={styles.line}>
          {item.mobile} · {item.business_type}
        </Text>
        <Text style={styles.small}>
          {item.city}, {item.state}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <TextInput
          style={styles.search}
          placeholder="Search name, mobile or firm"
          maxLength={50}
          value={search}
          onChangeText={setSearch}
        />
        <View style={styles.chips}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[styles.chip, filter === f.key && styles.chipOn]}
              onPress={() => setFilter(f.key)}
            >
              <Text style={[styles.chipText, filter === f.key && styles.chipTextOn]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={<Text style={styles.empty}>No subscribers found.</Text>}
        />
      )}
    </View>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  top: { padding: 16, paddingBottom: 0 },
  search: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 20,
    paddingHorizontal: 12,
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
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '700', color: '#222', flex: 1 },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    overflow: 'hidden',
  },
  badgeBlocked: { backgroundColor: '#FDECEA', color: '#C62828' },
  badgePending: { backgroundColor: '#FFF3E0', color: '#E65100' },
  badgeOk: { backgroundColor: '#E8F5E9', color: GREEN },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
});