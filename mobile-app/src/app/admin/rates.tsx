import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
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
  category?: 'plastic' | 'other';
  unit?: 'kg' | 'tonne';
  polymer: string;
  product_form: string;
  grade: string;
  show_to_free: number;
  current_rate: string | null;
  updated_at: string | null;
};

type AutoStatus = {
  autoMode: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastMessage: string | null;
};

const isValid = (v: string) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0;

export default function AdminRatesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState<'kg' | 'tonne'>('kg');
  const [prodRate, setProdRate] = useState('');
  const [prodFree, setProdFree] = useState(false);
  const [submittingForm, setSubmittingForm] = useState(false);
  const [autoOn, setAutoOn] = useState(false);
const [autoInfo, setAutoInfo] = useState('');
const [autoBusy, setAutoBusy] = useState(false);

  const openAddModal = () => {
    setEditingItem(null);
    setProdName('');
    setProdUnit('kg');
    setProdRate('');
    setProdFree(false);
    setModalOpen(true);
  };

  const openEditModal = (item: Item) => {
    setEditingItem(item);
    setProdName(item.polymer);
    setProdUnit(item.unit === 'tonne' ? 'tonne' : 'kg');
    setProdRate(item.current_rate !== null ? String(Number(item.current_rate)) : '');
    setProdFree(!!item.show_to_free);
    setModalOpen(true);
  };

  const saveProductRate = async () => {
    const isOther = !editingItem || editingItem.category === 'other';
    const cleanName = prodName.trim();
    const cleanRate = prodRate.trim();

    if (isOther && (cleanName.length < 2 || cleanName.length > 30)) {
      Alert.alert('Check name', 'Product name must be 2 to 30 characters.');
      return;
    }
    if (cleanRate && !isValid(cleanRate)) {
      Alert.alert('Check rate', 'Rate must be more than 0 (up to 2 decimals).');
      return;
    }

    try {
      setSubmittingForm(true);
      if (editingItem) {
        await adminFetch(`/admin/rates/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...(isOther ? { name: cleanName } : {}),
            unit: prodUnit,
            rate: autoOn ? undefined : cleanRate || undefined,
            showToFree: prodFree,
          }),
        });
      } else {
        await adminFetch('/admin/rates', {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            unit: prodUnit,
           rate: autoOn ? undefined : cleanRate || undefined,
            showToFree: prodFree,
          }),
        });
      }
      setModalOpen(false);
      load();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not save rate item.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const deleteRateItem = (item: Item) => {
    const label =
      item.category === 'other' || item.product_form === '-'
        ? item.polymer
        : `${item.polymer} · ${item.product_form} (${item.grade})`;

    Alert.alert('Delete rate item', `Delete "${label}" permanently?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminFetch(`/admin/rates/${item.id}`, { method: 'DELETE' });
            load();
          } catch (err: any) {
            Alert.alert('Failed', err.message || 'Could not delete rate item.');
          }
        },
      },
    ]);
  };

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
      loadAuto();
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

  const loadAuto = async () => {
  try {
    const s = await adminFetch<AutoStatus>('/admin/rates-auto');
    setAutoOn(s.autoMode);
    setAutoInfo(
      s.lastMessage
        ? `Last auto update: ${s.lastRunAt ? new Date(s.lastRunAt).toLocaleString() : 'never'} (${s.lastStatus ?? '-'}) - ${s.lastMessage}`
        : ''
    );
  } catch {
    // keep the old mode if the status cannot be loaded
  }
};

const changeMode = async (on: boolean) => {
  try {
    setAutoBusy(true);
    await adminFetch('/admin/rates-auto/mode', {
      method: 'POST',
      body: JSON.stringify({ auto: on }),
    });
    await loadAuto();
  } catch (err: any) {
    Alert.alert('Failed', err.message || 'Could not change the mode.');
  } finally {
    setAutoBusy(false);
  }
};

const fetchNow = async () => {
  try {
    setAutoBusy(true);
    const r = await adminFetch<{ message: string }>('/admin/rates-auto/run', { method: 'POST' });
    Alert.alert('Done', r.message);
    await load();
  } catch (err: any) {
    Alert.alert('Failed', err.message || 'Could not fetch rates.');
    await loadAuto();
  } finally {
    setAutoBusy(false);
  }
};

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
        const label =
          item.category === 'other' || item.product_form === '-'
            ? item.polymer
            : `${item.polymer} ${item.product_form} (${item.grade})`;
        Alert.alert('Check the rate', `${label} needs a number more than 0.`);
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
    const isOther = item.category === 'other' || (item.product_form === '-' && item.grade === '-');
    const titleText = isOther
      ? item.polymer
      : item.product_form && item.product_form !== '-'
        ? `${item.polymer} · ${item.product_form}`
        : item.polymer;
    const gradeText = item.grade && item.grade !== '-' ? item.grade : null;

    return (
      <View style={styles.card}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{titleText}</Text>
          {gradeText && <Text style={styles.sub}>{gradeText}</Text>}
          <Text style={styles.sub}>
            {item.updated_at
              ? `Last: ₹${Number(item.current_rate)} on ${new Date(item.updated_at).toLocaleDateString()}`
              : 'Not published yet'}
          </Text>
          <View style={styles.freeRow}>
            <Switch
              value={!!item.show_to_free}
              onValueChange={(s) => toggleFree(item, s)}
              trackColor={{ true: GREEN }}
            />
            <Text style={styles.sub}>Show to Free users</Text>
          </View>
          <View style={styles.actionRow}>
            <TouchableOpacity onPress={() => openEditModal(item)}>
              <Text style={styles.editText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => deleteRateItem(item)}>
              <Text style={styles.delText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.inputBox}>
          <Text style={styles.rs}>₹/{item.unit || 'kg'}</Text>
          <TextInput
           style={[styles.input, moved && styles.inputMoved, autoOn && styles.inputLocked]}
            keyboardType="decimal-pad"
            placeholder="0.00"
            editable={!autoOn}
            value={v}
            onChangeText={(t) => setValue(item.id, t)}
          />
        </View>
      </View>
    );
  };

  const isEditingOther = !editingItem || editingItem.category === 'other' || (editingItem.product_form === '-' && editingItem.grade === '-');

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Daily Rates</Text>
        <TouchableOpacity onPress={openAddModal}>
          <Text style={styles.addBtn}>+ Add</Text>
        </TouchableOpacity>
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
            extraData={autoOn}
ListHeaderComponent={
  <View>
    <View style={styles.modeCard}>
      <View style={{ flex: 1 }}>
        <Text style={styles.modeTitle}>{autoOn ? 'Auto mode (API)' : 'Manual mode'}</Text>
        <Text style={styles.sub}>
          {autoOn
            ? 'Rates update from the external API every 24 hours. Manual rate changes are locked.'
            : 'Only you can change rates. The external API is stopped.'}
        </Text>
        {autoInfo ? <Text style={styles.sub}>{autoInfo}</Text> : null}
        {autoOn && (
          <TouchableOpacity onPress={fetchNow} disabled={autoBusy}>
            <Text style={[styles.editText, { marginTop: 6 }]}>Fetch now</Text>
          </TouchableOpacity>
        )}
      </View>
      <Switch
        value={autoOn}
        disabled={autoBusy}
        onValueChange={changeMode}
        trackColor={{ true: GREEN }}
      />
    </View>
    {/* keep your existing <Text style={styles.note}>...</Text> here, unchanged */}
  </View>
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

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingItem
                ? isEditingOther
                  ? 'Edit Product Rate'
                  : `Edit ${editingItem.polymer}`
                : 'Add Product Rate'}
            </Text>

            {isEditingOther ? (
              <>
                <Text style={styles.label}>Product Name</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. Copper Scrap, Iron HMS"
                  value={prodName}
                  onChangeText={setProdName}
                  maxLength={30}
                />
              </>
            ) : (
              <Text style={styles.sub}>
                {editingItem?.polymer} · {editingItem?.product_form} ({editingItem?.grade})
              </Text>
            )}

            <Text style={styles.label}>Unit</Text>
            <View style={styles.unitRow}>
              {(['kg', 'tonne'] as const).map((u) => (
                <TouchableOpacity
                  key={u}
                  style={[styles.unitChip, prodUnit === u && styles.unitChipOn]}
                  onPress={() => setProdUnit(u)}
                >
                  <Text style={[styles.unitText, prodUnit === u && styles.unitTextOn]}>{u}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Rate (₹ per {prodUnit})</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={prodRate}
              editable={!autoOn}
              onChangeText={setProdRate}
            />

            <View style={styles.freeRow}>
              <Switch value={prodFree} onValueChange={setProdFree} trackColor={{ true: GREEN }} />
              <Text style={styles.sub}>Show to Free users</Text>
            </View>

            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalOpen(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, submittingForm && { opacity: 0.7 }]}
                disabled={submittingForm}
                onPress={saveProductRate}
              >
                <Text style={styles.buttonText}>{submittingForm ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  inputLocked: { backgroundColor: '#EEE', color: '#888' },
modeCard: {
  flexDirection: 'row',
  alignItems: 'center',
  backgroundColor: '#FFF',
  borderRadius: 10,
  padding: 14,
  marginBottom: 12,
  borderWidth: 1,
  borderColor: '#E3E8E5',
},
modeTitle: { fontSize: 15, fontWeight: '700', color: GREEN },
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
  addBtn: { color: GREEN, fontSize: 15, fontWeight: '700', width: 50, textAlign: 'right' },
  actionRow: { flexDirection: 'row', gap: 16, marginTop: 8 },
  editText: { color: GREEN, fontSize: 13, fontWeight: '600' },
  delText: { color: '#D32F2F', fontSize: 13, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#111', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '600', color: '#444', marginTop: 8, marginBottom: 4 },
  modalInput: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    backgroundColor: '#FFF',
  },
  unitRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  unitChip: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  unitChipOn: { backgroundColor: GREEN, borderColor: GREEN },
  unitText: { fontSize: 13, fontWeight: '600', color: '#333' },
  unitTextOn: { color: '#FFF' },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: '#EEE' },
  cancelText: { color: '#333', fontWeight: '600' },
  saveBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: GREEN },
});