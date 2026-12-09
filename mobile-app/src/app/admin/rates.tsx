import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { adminFetch } from '../../api/adminApi';

type Item = {
  id: number;
  polymer: string;
  product_form: string;
  grade: string;
  show_to_free: number;
  current_rate: string | null;
  updated_at: string | null;
};

const isValid = (v: string) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0;

export default function AdminRatesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const data = await adminFetch<{ items: Item[] }>('/admin/rates');
      setItems(data.items);
      // Start with yesterday's rates, so only the changes need typing
      const start: Record<number, string> = {};
      data.items.forEach((i) => {
        start[i.id] = i.current_rate !== null ? String(Number(i.current_rate)) : '';
      });
      setValues(start);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load rates.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const setValue = (id: number, text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    const [whole, dec] = cleaned.split('.');
    const next = dec !== undefined ? `${whole}.${dec.slice(0, 2)}` : cleaned;
    setValues((prev) => ({ ...prev, [id]: next }));
  };

  const toggleFree = async (item: Item, show: boolean) => {
    try {
      await adminFetch(`/admin/rates/${item.id}/free`, {
        method: 'POST',
        body: JSON.stringify({ show }),
      });
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, show_to_free: show ? 1 : 0 } : i)));
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not update the row.');
    }
  };

  const publish = () => {
    const entries: { id: number; rate: string }[] = [];
    for (const item of items) {
      const v = (values[item.id] ?? '').trim();
      if (!v) continue;
      if (!isValid(v)) {
        Alert.alert('Check the rate', `${item.polymer} ${item.product_form} (${item.grade}) needs a number more than 0.`);
        return;
      }
      entries.push({ id: item.id, rate: v });
    }
    if (entries.length === 0) {
      Alert.alert('Nothing to publish', 'Enter at least one rate.');
      return;
    }

    const changed = items.filter(
      (i) => values[i.id] && i.current_rate !== null && Number(values[i.id]) !== Number(i.current_rate)
    ).length;

    Alert.alert(
      'Publish rates',
      `${entries.length} rates will be saved. ${changed} changed. Users get a notification if any price changed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: async () => {
            try {
              setSaving(true);
              const r = await adminFetch<{ published: number; changed: number }>('/admin/rates/publish', {
                method: 'POST',
                body: JSON.stringify({ rates: entries }),
              });
              Alert.alert('Published', `${r.published} rates saved, ${r.changed} changed.`);
              load();
            } catch (err: any) {
              Alert.alert('Failed', err.message || 'Could not publish.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: Item }) => {
    const v = values[item.id] ?? '';
    const moved = item.current_rate !== null && v !== '' && Number(v) !== Number(item.current_rate);
    return (
      <View style={styles.card}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>
            {item.polymer} · {item.product_form}
          </Text>
          <Text style={styles.sub}>{item.grade}</Text>
          <Text style={styles.sub}>
            {item.updated_at ? `Last: ₹${Number(item.current_rate)} on ${new Date(item.updated_at).toLocaleDateString()}` : 'Not published yet'}
          </Text>
          <View style={styles.freeRow}>
            <Switch
              value={!!item.show_to_free}
              onValueChange={(s) => toggleFree(item, s)}
              trackColor={{ true: GREEN }}
            />
            <Text style={styles.sub}>Show to Free users</Text>
          </View>
        </View>
        <View style={styles.inputBox}>
          <Text style={styles.rs}>₹/kg</Text>
          <TextInput
            style={[styles.input, moved && styles.inputMoved]}
            keyboardType="decimal-pad"
            placeholder="0.00"
            value={v}
            onChangeText={(t) => setValue(item.id, t)}
          />
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Daily Rates</Text>
        <View style={{ width: 50 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <>
          <FlatList
            data={items}
            keyExtractor={(i) => String(i.id)}
            renderItem={renderItem}
            contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <Text style={styles.note}>
                Rates are entered by CodeOne. Do not copy them from another website without written
                permission. Fields start with the last published rate. Change only what moved.
              </Text>
            }
            ListEmptyComponent={<Text style={styles.empty}>No rate rows yet.</Text>}
          />
          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.button, saving && { opacity: 0.7 }]}
              disabled={saving}
              onPress={publish}
            >
              {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Publish Rates</Text>}
            </TouchableOpacity>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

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
  back: { color: GREEN, fontSize: 16, fontWeight: '600', width: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  note: { fontSize: 12, color: '#777', lineHeight: 17, marginBottom: 12 },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  name: { fontSize: 15, fontWeight: '700', color: '#222' },
  sub: { fontSize: 12, color: '#666', marginTop: 2 },
  freeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  inputBox: { alignItems: 'flex-end', marginLeft: 8 },
  rs: { fontSize: 11, color: '#777', marginBottom: 2 },
  input: {
    width: 92,
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 16,
    textAlign: 'right',
    backgroundColor: '#FFF',
  },
  inputMoved: { borderColor: GREEN, backgroundColor: '#F0FDF4' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#E3E8E5',
  },
  button: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});