import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { adminFetch } from '../../../api/adminApi';

type PinRequest = {
  id: number;
  status: 'open' | 'done';
  requested_at: string;
  handled_at: string | null;
  user_id: number;
  full_name: string;
  firm_name: string;
  mobile: string;
};

// Same rule as the server: not all the same digit, not a simple run
const isSimplePin = (p: string) =>
  /^(\d)\1{5}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

export default function PinRequestsScreen() {
  const [requests, setRequests] = useState<PinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selected, setSelected] = useState<PinRequest | null>(null);
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = async () => {
    try {
      const data = await adminFetch<{ requests: PinRequest[] }>('/admin/pin-requests');
      setRequests(data.requests);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load PIN requests.');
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

  const closeModal = () => {
    setSelected(null);
    setNewPin('');
  };

  const onReset = async () => {
    if (!selected || saving) return;

    if (!/^\d{6}$/.test(newPin)) {
      Alert.alert('Invalid PIN', 'Enter exactly 6 digits.');
      return;
    }
    if (isSimplePin(newPin)) {
      Alert.alert('PIN too simple', 'Do not use 111111, 123456 or similar.');
      return;
    }

    try {
      setSaving(true);
      await adminFetch(`/admin/pin-requests/${selected.id}/reset`, {
        method: 'POST',
        body: JSON.stringify({ newPin }),
      });
      Alert.alert(
        'PIN Reset',
        `Tell ${selected.full_name} the temporary PIN by phone on ${selected.mobile}.`
      );
      closeModal();
      load();
    } catch (err: any) {
      Alert.alert('Reset Failed', err.message || 'Could not reset the PIN.');
    } finally {
      setSaving(false);
    }
  };

  const performDelete = async (item: PinRequest) => {
    if (deletingId !== null) return;
    try {
      setDeletingId(item.id);
      await adminFetch(`/admin/pin-requests/${item.id}`, {
        method: 'DELETE',
      });
      setRequests((prev) => prev.filter((r) => r.id !== item.id));
      Alert.alert('Deleted', `PIN request #${item.id} has been deleted.`);
    } catch (err: any) {
      Alert.alert('Delete Failed', err.message || 'Could not delete the PIN request.');
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (item: PinRequest) => {
    const isOpen = item.status === 'open';
    Alert.alert(
      'Delete PIN Request',
      isOpen
        ? `This request for ${item.full_name} is still Open. Delete it anyway?`
        : `Delete this handled PIN request for ${item.full_name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => performDelete(item),
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: PinRequest }) => {
    const open = item.status === 'open';
    const isDeleting = deletingId === item.id;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.name}>{item.full_name}</Text>
          <Text style={[styles.badge, open ? styles.badgeOpen : styles.badgeDone]}>
            {open ? 'Open' : 'Done'}
          </Text>
        </View>
        <Text style={styles.line}>{item.firm_name}</Text>
        <Text style={styles.line}>Mobile: {item.mobile}</Text>
        <Text style={styles.small}>
          Requested: {new Date(item.requested_at).toLocaleString()}
        </Text>
        {item.handled_at && (
          <Text style={styles.small}>
            Handled: {new Date(item.handled_at).toLocaleString()}
          </Text>
        )}

        <View style={styles.btnRow}>
          {open && (
            <>
              <TouchableOpacity
                style={[styles.button, styles.callBtn]}
                onPress={() => Linking.openURL(`tel:${item.mobile}`)}
              >
                <Text style={[styles.buttonText, { color: GREEN }]}>Call</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, { marginRight: 10 }]}
                onPress={() => setSelected(item)}
              >
                <Text style={styles.buttonText}>Reset PIN</Text>
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            style={[styles.button, styles.deleteBtn, isDeleting && { opacity: 0.7 }]}
            disabled={isDeleting}
            onPress={() => confirmDelete(item)}
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color={RED} />
            ) : (
              <Text style={[styles.buttonText, { color: RED }]}>Delete</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={requests}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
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
        ListEmptyComponent={<Text style={styles.empty}>No PIN reset requests.</Text>}
      />

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={closeModal}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Reset PIN</Text>
            <Text style={styles.line}>
              Confirm {selected?.full_name} by phone on {selected?.mobile}, then set a
              temporary 6-digit PIN. The user will choose a new PIN at next login.
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Temporary 6-digit PIN"
              keyboardType="number-pad"
              maxLength={6}
              value={newPin}
              onChangeText={(t) => setNewPin(t.replace(/[^0-9]/g, ''))}
            />

            <View style={styles.modalRow}>
              <TouchableOpacity style={[styles.button, styles.cancel]} onPress={closeModal}>
                <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, saving && { opacity: 0.7 }]}
                disabled={saving}
                onPress={onReset}
              >
                {saving ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.buttonText}>Save PIN</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const GREEN = '#1B7F4B';
const RED = '#C62828';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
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
  name: { fontSize: 16, fontWeight: '700', color: '#222' },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    overflow: 'hidden',
  },
  badgeOpen: { backgroundColor: '#FFF3E0', color: '#E65100' },
  badgeDone: { backgroundColor: '#E8F5E9', color: GREEN },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  button: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  buttonText: { color: '#FFF', fontWeight: '700' },
  cancel: { backgroundColor: '#E0E0E0', marginRight: 10 },
  deleteBtn: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  btnRow: { flexDirection: 'row' },
  callBtn: { backgroundColor: '#FFF', borderWidth: 1, borderColor: GREEN, marginRight: 10 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: GREEN },
  modalRow: { flexDirection: 'row' },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginTop: 14,
  },
});