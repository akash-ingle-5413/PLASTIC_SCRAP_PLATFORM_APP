import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { adminFetch } from '../../api/adminApi';

type Complaint = {
  id: number;
  message: string;
  status: 'open' | 'resolved';
  admin_reply: string | null;
  resolved_by: string | null;
  created_at: string;
  full_name: string;
  firm_name: string;
  mobile: string;
};

const GREEN = '#1B7F4B';

export default function ComplaintsAdminScreen() {
  const router = useRouter();

  const [items, setItems] = useState<Complaint[]>([]);
  const [tab, setTab] = useState<'open' | 'resolved' | 'all'>('open');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const [target, setTarget] = useState<Complaint | null>(null);
  const [reply, setReply] = useState('');

  const load = async () => {
    try {
      const data = await adminFetch<{ complaints: Complaint[] }>('/admin/complaints?status=all');
      setItems(data.complaints);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load complaints.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const openCount = items.filter((c) => c.status === 'open').length;
  const resolvedCount = items.filter((c) => c.status === 'resolved').length;
  const shown = items.filter((c) => (tab === 'all' ? true : c.status === tab));

  const closeReply = () => {
    setTarget(null);
    setReply('');
  };

  const resolve = async () => {
    if (busy || !target) return;
    const clean = reply.trim();
    if (clean.length < 3 || clean.length > 500) {
      Alert.alert('Check the reply', 'Reply must be 3 to 500 characters.');
      return;
    }
    try {
      setBusy(true);
      const editing = target.status === 'resolved';
      await adminFetch(
        editing ? `/admin/complaints/${target.id}` : `/admin/complaints/${target.id}/resolve`,
        { method: editing ? 'PUT' : 'POST', body: JSON.stringify({ reply: clean }) }
      );
      closeReply();
      Alert.alert('Done', editing ? 'Reply updated.' : 'Complaint resolved.');
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not resolve the complaint.');
    } finally {
      setBusy(false);
      load();
    }
  };

  const onDelete = (c: Complaint) => {
    Alert.alert(
      'Delete complaint',
      `Delete this complaint from ${c.firm_name} permanently? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await adminFetch(`/admin/complaints/${c.id}`, { method: 'DELETE' });
            } catch (err: any) {
              Alert.alert('Failed', err.message || 'Could not delete the complaint.');
            } finally {
              load();
            }
          },
        },
      ]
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
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Complaints</Text>
        <View style={{ width: 50 }} />
      </View>

      <View style={styles.segmentRow}>
        {(
          [
            ['open', `Open (${openCount})`],
            ['resolved', `Resolved (${resolvedCount})`],
            ['all', 'All'],
          ] as const
        ).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.segmentBtn, tab === key && styles.segmentBtnActive]}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.segmentText, tab === key && styles.segmentTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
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
        {shown.map((c) => (
          <View key={c.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.firm}>{c.firm_name}</Text>
              {c.status === 'open' ? (
                <Text style={styles.openPill}>OPEN</Text>
              ) : (
                <Text style={styles.donePill}>RESOLVED</Text>
              )}
            </View>
            <Text style={styles.small}>
              {c.full_name} · {c.mobile}
            </Text>
            <Text style={styles.msg}>{c.message}</Text>
            <Text style={styles.small}>Sent: {new Date(c.created_at).toLocaleString()}</Text>

            {c.status === 'resolved' && (
              <Text style={styles.replyText}>
                Reply: {c.admin_reply} {c.resolved_by ? `(by ${c.resolved_by})` : ''}
              </Text>
            )}
            <View style={styles.actionRow}>
              {c.status === 'resolved' ? (
                <TouchableOpacity
                  style={styles.greyBtn}
                  onPress={() => {
                    setTarget(c);
                    setReply(c.admin_reply ?? '');
                  }}
                >
                  <Text style={styles.greyBtnText}>Edit reply</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.greenBtn} onPress={() => setTarget(c)}>
                  <Text style={styles.greenBtnText}>Reply & resolve</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.redBtn} onPress={() => onDelete(c)}>
                <Text style={styles.redBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
        {shown.length === 0 && <Text style={styles.empty}>No complaints here.</Text>}
      </ScrollView>

      {/* Reply form */}
      <Modal visible={!!target} animationType="slide" onRequestClose={closeReply}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <TouchableOpacity onPress={closeReply}>
              <Text style={styles.back}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{target?.status === 'resolved' ? 'Edit reply' : 'Reply'}</Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            {target && (
              <>
                <Text style={styles.firm}>{target.firm_name}</Text>
                <Text style={styles.small}>
                  {target.full_name} · {target.mobile}
                </Text>
                <Text style={styles.msg}>{target.message}</Text>
              </>
            )}

            <Text style={styles.label}>Your reply * (3 to 500 characters)</Text>
            <TextInput
              style={[styles.input, styles.replyInput]}
              value={reply}
              onChangeText={setReply}
              maxLength={500}
              multiline
              textAlignVertical="top"
              placeholder="Write your reply here..."
            />

            <TouchableOpacity
              style={[styles.saveBtn, busy && { opacity: 0.7 }]}
              disabled={busy}
              onPress={resolve}
            >
              {busy ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.saveText}>
                  {target?.status === 'resolved' ? 'Save reply' : 'Send reply & resolve'}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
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
  segmentRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  segmentText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  segmentTextActive: { color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  firm: { fontSize: 16, fontWeight: '700', color: '#222', flex: 1, paddingRight: 8 },
  openPill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#FEF3C7',
    color: '#B45309',
  },
  donePill: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#E8F5E9',
    color: GREEN,
  },
  msg: { fontSize: 14, color: '#333', lineHeight: 20, marginTop: 8 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  replyText: { fontSize: 13, color: GREEN, fontWeight: '600', marginTop: 10 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  greenBtn: { flex: 1, backgroundColor: GREEN, borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greenBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  greyBtn: { flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greyBtnText: { color: '#374151', fontWeight: '700', fontSize: 14 },
  redBtn: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  redBtnText: { color: '#C62828', fontWeight: '700', fontSize: 14 },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  label: { fontSize: 13, fontWeight: '600', color: '#222', marginTop: 18, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    backgroundColor: '#FFF',
  },
  replyInput: { minHeight: 120 },
  saveBtn: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  saveText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});