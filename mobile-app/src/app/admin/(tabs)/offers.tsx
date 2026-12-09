import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { adminFetch } from '../../../api/adminApi';

type Offer = {
  id: number;
  offer_type: 'buy' | 'sell';
  polymer: string;
  product_form: string;
  grade: string;
  quantity: string;
  unit: string;
  price_per_kg: string | null;
  negotiable: number;
  city: string;
  state: string;
  remove_reason: string | null;
  valid_until: string;
  created_at: string;
  views: number;
  full_name: string;
  firm_name: string;
  mobile: string;
  display_status: 'active' | 'expired' | 'removed' | 'under_review';
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'expired', label: 'Expired' },
  { key: 'removed', label: 'Removed' },
];

export default function AdminOffersScreen() {
  const [items, setItems] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const [target, setTarget] = useState<Offer | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const q = `?status=${filter}&search=${encodeURIComponent(search.trim())}`;
      const data = await adminFetch<{ offers: Offer[] }>(`/admin/offers${q}`);
      setItems(data.offers);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load offers.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(load, 300);
      return () => clearTimeout(t);
    }, [search, filter])
  );

  const closeModal = () => {
    setTarget(null);
    setReason('');
  };

  const onRemove = async () => {
    if (!target || saving) return;
    if (reason.trim().length < 3) {
      Alert.alert('Reason needed', 'Enter a reason of at least 3 characters.');
      return;
    }
    try {
      setSaving(true);
      await adminFetch(`/admin/offers/${target.id}/remove`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      closeModal();
      load();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not remove the offer.');
    } finally {
      setSaving(false);
    }
  };

  const onRestore = (o: Offer) => {
    Alert.alert('Restore offer', `Restore offer #${o.id}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        onPress: async () => {
          try {
            await adminFetch(`/admin/offers/${o.id}/restore`, { method: 'POST' });
            load();
          } catch (err: any) {
            Alert.alert('Failed', err.message || 'Could not restore the offer.');
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }: { item: Offer }) => {
    const removed = item.display_status === 'removed';
    const price = item.negotiable ? 'Negotiable' : `₹${item.price_per_kg}/kg`;
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.title}>
            {item.offer_type === 'buy' ? 'BUY' : 'SELL'} · {item.polymer} · {item.product_form}
          </Text>
          <Text
            style={[
              styles.badge,
              removed ? styles.badgeRed : item.display_status === 'expired' ? styles.badgeGrey : styles.badgeGreen,
            ]}
          >
            {item.display_status}
          </Text>
        </View>
        <Text style={styles.line}>
          {item.grade} · {Number(item.quantity)} {item.unit} · {price}
        </Text>
        <Text style={styles.line}>
          {item.city}, {item.state}
        </Text>
        <Text style={styles.small}>
          {item.firm_name} · {item.mobile} · {item.views} views
        </Text>
        <Text style={styles.small}>Posted {new Date(item.created_at).toLocaleDateString()}</Text>
        {removed && item.remove_reason && (
          <Text style={styles.reason}>Removed: {item.remove_reason}</Text>
        )}

        {removed ? (
          <TouchableOpacity style={styles.button} onPress={() => onRestore(item)}>
            <Text style={styles.buttonText}>Restore</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.button, styles.danger]} onPress={() => setTarget(item)}>
            <Text style={styles.buttonText}>Remove</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <TextInput
          style={styles.search}
          placeholder="Search polymer, city, firm or mobile"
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
              <Text style={[styles.chipText, filter === f.key && styles.chipTextOn]}>{f.label}</Text>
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
          ListEmptyComponent={<Text style={styles.empty}>No offers found.</Text>}
        />
      )}

      <Modal visible={!!target} transparent animationType="fade" onRequestClose={closeModal}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Remove offer #{target?.id}</Text>
            <Text style={styles.line}>A reason is required.</Text>
            <TextInput
              style={styles.input}
              placeholder="Reason"
              maxLength={255}
              value={reason}
              onChangeText={setReason}
            />
            <View style={styles.modalRow}>
              <TouchableOpacity style={[styles.button, styles.cancel]} onPress={closeModal}>
                <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.danger, saving && { opacity: 0.7 }]}
                disabled={saving}
                onPress={onRemove}
              >
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Remove</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  title: { fontSize: 15, fontWeight: '700', color: '#222', flex: 1 },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    overflow: 'hidden',
    textTransform: 'capitalize',
  },
  badgeGreen: { backgroundColor: '#E8F5E9', color: GREEN },
  badgeGrey: { backgroundColor: '#ECEFF1', color: '#546E7A' },
  badgeRed: { backgroundColor: '#FDECEA', color: '#C62828' },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  reason: { fontSize: 13, color: '#C62828', marginTop: 6 },
  button: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  danger: { backgroundColor: '#C62828' },
  cancel: { backgroundColor: '#E0E0E0', marginRight: 10 },
  buttonText: { color: '#FFF', fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#C62828' },
  modalRow: { flexDirection: 'row' },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginTop: 12,
  },
});