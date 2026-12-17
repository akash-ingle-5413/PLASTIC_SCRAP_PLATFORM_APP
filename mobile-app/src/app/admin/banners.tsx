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

type Ad = {
  id: number;
  user_id: number | null;
  is_admin_ad: number;
  product: string;
  ad_type: 'sell' | 'buy';
  quantity: string | number;
  unit: string;
  price: string | number | null;
  negotiable: number;
  company: string;
  city: string | null;
  message: string | null;
  contact: string;
  theme: string;
  status: 'pending' | 'live' | 'rejected' | 'stopped' | 'deleted';
  display_status: string;
  reject_reason: string | null;
  delete_reason: string | null;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  full_name: string | null;
  firm_name: string | null;
  user_mobile: string | null;
};

const GREEN = '#1B7F4B';

const THEMES = [
  { key: 'green', color: '#1B7F4B' },
  { key: 'blue', color: '#1D4ED8' },
  { key: 'orange', color: '#EA580C' },
  { key: 'dark', color: '#1F2937' },
  { key: 'purple', color: '#7C3AED' },
];

const DURATION_UNITS = [
  { key: 'hour', label: 'Hours' },
  { key: 'day', label: 'Days' },
  { key: 'week', label: 'Weeks' },
];

// Duration + colour picker, used by Approve and by Post ad
function RunPicker(props: {
  value: string;
  unit: string;
  theme: string;
  onValue: (v: string) => void;
  onUnit: (v: string) => void;
  onTheme: (v: string) => void;
}) {
  return (
    <View>
      <Text style={styles.label}>Run for</Text>
      <View style={styles.rowGap}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={props.value}
          onChangeText={(t) => props.onValue(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          maxLength={3}
          placeholder="3"
        />
        {DURATION_UNITS.map((u) => (
          <TouchableOpacity
            key={u.key}
            style={[styles.chip, props.unit === u.key && styles.chipActive]}
            onPress={() => props.onUnit(u.key)}
          >
            <Text style={[styles.chipText, props.unit === u.key && styles.chipTextActive]}>
              {u.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Colour theme</Text>
      <View style={styles.rowGap}>
        {THEMES.map((t) => (
          <TouchableOpacity
            key={t.key}
            onPress={() => props.onTheme(t.key)}
            style={[
              styles.swatch,
              { backgroundColor: t.color },
              props.theme === t.key && styles.swatchActive,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const themeColor = (key: string) => THEMES.find((t) => t.key === key)?.color ?? GREEN;

export default function AdsAdminScreen() {
  const router = useRouter();

  const [ads, setAds] = useState<Ad[]>([]);
  const [tab, setTab] = useState<'pending' | 'live' | 'all'>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Approve popup
  const [approveTarget, setApproveTarget] = useState<Ad | null>(null);
  const [runValue, setRunValue] = useState('3');
  const [runUnit, setRunUnit] = useState('day');
  const [runTheme, setRunTheme] = useState('green');

  // Reject / Delete popup (both need a reason)
  const [reasonTarget, setReasonTarget] = useState<{ ad: Ad; mode: 'reject' | 'delete' } | null>(null);
  const [reason, setReason] = useState('');

  // Admin's own ad form
  const [formOpen, setFormOpen] = useState(false);
  const [fProduct, setFProduct] = useState('');
  const [fType, setFType] = useState<'sell' | 'buy'>('sell');
  const [fQty, setFQty] = useState('');
  const [fUnit, setFUnit] = useState('kg');
  const [fNegotiable, setFNegotiable] = useState(false);
  const [fPrice, setFPrice] = useState('');
  const [fCompany, setFCompany] = useState('');
  const [fCity, setFCity] = useState('');
  const [fMessage, setFMessage] = useState('');
  const [fContact, setFContact] = useState('');

  const loadAll = async () => {
    try {
      const data = await adminFetch<{ ads: Ad[] }>('/admin/ads?status=all');
      setAds(data.ads);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load ads.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [])
  );

  const pendingCount = ads.filter((a) => a.status === 'pending').length;
  const shown = ads.filter((a) =>
    tab === 'pending' ? a.status === 'pending' : tab === 'live' ? a.display_status === 'live' : true
  );

  // ---- Approve ----
  const openApprove = (ad: Ad) => {
    setApproveTarget(ad);
    setRunValue('3');
    setRunUnit('day');
    setRunTheme('green');
  };

  const confirmApprove = async () => {
    if (!approveTarget || busy) return;
    if (!runValue || Number(runValue) < 1) {
      Alert.alert('Check', 'Enter how long the ad should run.');
      return;
    }
    try {
      setBusy(true);
      await adminFetch(`/admin/ads/${approveTarget.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ durationValue: Number(runValue), durationUnit: runUnit, theme: runTheme }),
      });
      setApproveTarget(null);
      Alert.alert('Approved', 'The ad is now live on Home.');
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not approve the ad.');
    } finally {
      setBusy(false);
      loadAll();
    }
  };

  // ---- Reject / Delete ----
  const openReason = (ad: Ad, mode: 'reject' | 'delete') => {
    setReasonTarget({ ad, mode });
    setReason('');
  };

  const confirmReason = async () => {
    if (!reasonTarget || busy) return;
    const clean = reason.trim();
    if (clean.length < 3) {
      Alert.alert('Reason required', 'Enter a reason of at least 3 characters.');
      return;
    }
    try {
      setBusy(true);
      await adminFetch(`/admin/ads/${reasonTarget.ad.id}/${reasonTarget.mode}`, {
        method: 'POST',
        body: JSON.stringify({ reason: clean }),
      });
      setReasonTarget(null);
      Alert.alert('Done', reasonTarget.mode === 'reject' ? 'Ad rejected.' : 'Ad deleted.');
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not complete this action.');
    } finally {
      setBusy(false);
      loadAll();
    }
  };

  // ---- Stop ----
  const onStop = (ad: Ad) => {
    Alert.alert('Stop ad', `Stop "${ad.product}" now? It will leave Home at once.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminFetch(`/admin/ads/${ad.id}/stop`, { method: 'POST' });
          } catch (err: any) {
            Alert.alert('Failed', err.message || 'Could not stop the ad.');
          } finally {
            loadAll();
          }
        },
      },
    ]);
  };

    // ---- Delete permanently (only for ads already deleted) ----
  const onPurge = (ad: Ad) => {
    Alert.alert(
      'Delete permanently',
      `"${ad.product}" will be removed from the database. This cannot be undone. Are you sure?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: async () => {
            try {
              await adminFetch(`/admin/ads/${ad.id}/permanent-delete`, { method: 'POST' });
            } catch (err: any) {
              Alert.alert('Failed', err.message || 'Could not delete the ad permanently.');
            } finally {
              loadAll();
            }
          },
        },
      ]
    );
  };

  // ---- Admin posts own ad ----
  const openForm = () => {
    setFProduct('');
    setFType('sell');
    setFQty('');
    setFUnit('kg');
    setFNegotiable(false);
    setFPrice('');
    setFCompany('');
    setFCity('');
    setFMessage('');
    setFContact('');
    setRunValue('3');
    setRunUnit('day');
    setRunTheme('green');
    setFormOpen(true);
  };

  const submitOwnAd = async () => {
    if (busy) return;
    try {
      setBusy(true);
      await adminFetch('/admin/ads', {
        method: 'POST',
        body: JSON.stringify({
          product: fProduct,
          adType: fType,
          quantity: fQty,
          unit: fUnit,
          negotiable: fNegotiable,
          price: fPrice,
          company: fCompany,
          city: fCity,
          message: fMessage,
          contact: fContact,
          durationValue: Number(runValue),
          durationUnit: runUnit,
          theme: runTheme,
        }),
      });
      setFormOpen(false);
      Alert.alert('Posted', 'Your ad is live.');
    } catch (err: any) {
      Alert.alert('Check the form', err.message || 'Could not post the ad.');
    } finally {
      setBusy(false);
      loadAll();
    }
  };

  const priceLine = (a: Ad) =>
    `${Number(a.quantity)} ${a.unit} · ${a.negotiable ? 'Negotiable' : `₹${Number(a.price)} / ${a.unit}`}`;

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
        <Text style={styles.headerTitle}>Ads</Text>
        <TouchableOpacity onPress={openForm}>
          <Text style={styles.addText}>+ Post ad</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.segmentRow}>
        {(
          [
            ['pending', `Pending${pendingCount > 0 ? ` (${pendingCount})` : ''}`],
            ['live', 'Live'],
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
              loadAll();
            }}
          />
        }
      >
        {shown.map((a) => {
          const isPending = a.status === 'pending';
          const isLive = a.display_status === 'live';
          const isDeleted = a.status === 'deleted';
          return (
            <View key={a.id} style={[styles.card, isDeleted && { opacity: 0.6 }]}>
              <View style={[styles.themeBar, { backgroundColor: themeColor(a.theme) }]} />
              <View style={styles.cardTop}>
                <Text style={styles.adTitle}>{a.product}</Text>
                <Text
                  style={[
                    styles.badge,
                    isLive ? styles.badgeGreen : isPending ? styles.badgePending : styles.badgeRed,
                  ]}
                >
                  {a.display_status.toUpperCase()}
                </Text>
              </View>

              <Text style={styles.line}>
                {a.ad_type.toUpperCase()} · {a.company}
                {a.city ? ` · ${a.city}` : ''}
              </Text>
              <Text style={styles.priceText}>{priceLine(a)}</Text>
              {!!a.message && <Text style={styles.line}>{a.message}</Text>}
              <Text style={styles.small}>Call: {a.contact}</Text>
              <Text style={styles.small}>
                {a.is_admin_ad
                  ? 'Posted by Admin'
                  : `By ${a.firm_name || a.full_name || 'user'} · +91 ${a.user_mobile ?? ''}`}
              </Text>
              <Text style={styles.small}>Submitted: {new Date(a.created_at).toLocaleString()}</Text>
              {a.ends_at && a.status !== 'pending' && (
                <Text style={styles.small}>
                  {isLive ? 'Ends' : 'Ended'}: {new Date(a.ends_at).toLocaleString()}
                </Text>
              )}
              {a.status === 'rejected' && !!a.reject_reason && (
                <Text style={styles.reasonText}>Rejected: {a.reject_reason}</Text>
              )}
              {isDeleted && !!a.delete_reason && (
                <Text style={styles.reasonText}>Deleted: {a.delete_reason}</Text>
              )}

              <View style={styles.actionRow}>
                {isPending && (
                  <>
                    <TouchableOpacity style={styles.redBtn} onPress={() => openReason(a, 'reject')}>
                      <Text style={styles.redBtnText}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.greenBtn} onPress={() => openApprove(a)}>
                      <Text style={styles.greenBtnText}>Approve</Text>
                    </TouchableOpacity>
                  </>
                )}
                {isLive && (
                  <TouchableOpacity style={styles.greyBtn} onPress={() => onStop(a)}>
                    <Text style={styles.greyBtnText}>Stop</Text>
                  </TouchableOpacity>
                )}
                
                {!isDeleted && (
                  <TouchableOpacity style={styles.redBtn} onPress={() => openReason(a, 'delete')}>
                    <Text style={styles.redBtnText}>Delete</Text>
                  </TouchableOpacity>
                )}

                {isDeleted && (
                  <TouchableOpacity style={styles.redBtn} onPress={() => onPurge(a)}>
                    <Text style={styles.redBtnText}>Delete permanently</Text>
                  </TouchableOpacity>
                )}

              </View>
            </View>
          );
        })}
        {shown.length === 0 && <Text style={styles.empty}>No ads here.</Text>}
      </ScrollView>

      {/* Approve popup */}
      <Modal visible={!!approveTarget} transparent animationType="fade" onRequestClose={() => setApproveTarget(null)}>
        <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <View style={styles.popup}>
            <Text style={styles.popupTitle}>Approve ad</Text>
            <Text style={styles.line}>{approveTarget?.product}</Text>
            <RunPicker
              value={runValue}
              unit={runUnit}
              theme={runTheme}
              onValue={setRunValue}
              onUnit={setRunUnit}
              onTheme={setRunTheme}
            />
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.greyBtn} onPress={() => setApproveTarget(null)}>
                <Text style={styles.greyBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.greenBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={confirmApprove}>
                {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.greenBtnText}>Approve & go live</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject / Delete popup */}
      <Modal visible={!!reasonTarget} transparent animationType="fade" onRequestClose={() => setReasonTarget(null)}>
                <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <View style={styles.popup}>
            <Text style={[styles.popupTitle, { color: '#C62828' }]}>
              {reasonTarget?.mode === 'reject' ? 'Reject ad' : 'Delete ad'}
            </Text>
            <Text style={styles.line}>{reasonTarget?.ad.product}</Text>
            <TextInput
              style={[styles.input, { marginTop: 10 }]}
              placeholder="Reason (min 3 characters)"
              maxLength={255}
              value={reason}
              onChangeText={setReason}
            />
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.greyBtn} onPress={() => setReasonTarget(null)}>
                <Text style={styles.greyBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.redBtn, busy && { opacity: 0.6 }]} disabled={busy} onPress={confirmReason}>
                {busy ? (
                  <ActivityIndicator color="#C62828" />
                ) : (
                  <Text style={styles.redBtnText}>{reasonTarget?.mode === 'reject' ? 'Reject' : 'Delete'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Admin's own ad form */}
      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
               <KeyboardAvoidingView style={styles.screen} behavior="padding">
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFormOpen(false)}>
              <Text style={styles.back}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Post my ad</Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.label}>Product</Text>
            <TextInput style={styles.input} value={fProduct} onChangeText={setFProduct} maxLength={60} placeholder="HDPE Regrind" />

            <Text style={styles.label}>Type</Text>
            <View style={styles.rowGap}>
              {(['sell', 'buy'] as const).map((t) => (
                <TouchableOpacity key={t} style={[styles.chip, fType === t && styles.chipActive]} onPress={() => setFType(t)}>
                  <Text style={[styles.chipText, fType === t && styles.chipTextActive]}>{t.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Quantity</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={fQty}
                onChangeText={(t) => setFQty(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="500"
              />
              {['kg', 'tonne'].map((u) => (
                <TouchableOpacity key={u} style={[styles.chip, fUnit === u && styles.chipActive]} onPress={() => setFUnit(u)}>
                  <Text style={[styles.chipText, fUnit === u && styles.chipTextActive]}>{u}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Price per unit (₹)</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }, fNegotiable && { opacity: 0.4 }]}
                value={fPrice}
                editable={!fNegotiable}
                onChangeText={(t) => setFPrice(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="85"
              />
              <TouchableOpacity
                style={[styles.chip, fNegotiable && styles.chipActive]}
                onPress={() => setFNegotiable((v) => !v)}
              >
                <Text style={[styles.chipText, fNegotiable && styles.chipTextActive]}>Negotiable</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Company name</Text>
            <TextInput style={styles.input} value={fCompany} onChangeText={setFCompany} maxLength={60} />

            <Text style={styles.label}>City (optional)</Text>
            <TextInput style={styles.input} value={fCity} onChangeText={setFCity} maxLength={40} />

            <Text style={styles.label}>Message (optional, up to 150 characters)</Text>
            <TextInput style={styles.input} value={fMessage} onChangeText={setFMessage} maxLength={150} />

            <Text style={styles.label}>Contact number (10 digits)</Text>
            <TextInput
              style={styles.input}
              value={fContact}
              onChangeText={(t) => setFContact(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              maxLength={10}
            />

            <RunPicker
              value={runValue}
              unit={runUnit}
              theme={runTheme}
              onValue={setRunValue}
              onUnit={setRunUnit}
              onTheme={setRunTheme}
            />

            <TouchableOpacity style={[styles.saveBtn, busy && { opacity: 0.7 }]} disabled={busy} onPress={submitOwnAd}>
              {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveText}>Post and go live</Text>}
            </TouchableOpacity>
            <View style={{ height: 30 }} />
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
  addText: { color: GREEN, fontSize: 15, fontWeight: '700', textAlign: 'right' },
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
  segmentText: { fontSize: 13, fontWeight: '700', color: '#374151' },
  segmentTextActive: { color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
    overflow: 'hidden',
  },
  themeBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  adTitle: { fontSize: 17, fontWeight: '700', color: '#222', flex: 1 },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  badgeGreen: { backgroundColor: '#E8F5E9', color: GREEN },
  badgePending: { backgroundColor: '#FEF3C7', color: '#B45309' },
  badgeRed: { backgroundColor: '#FDECEA', color: '#C62828' },
  priceText: { fontSize: 15, fontWeight: '700', color: GREEN, marginTop: 6 },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  reasonText: { fontSize: 12, color: '#C62828', fontWeight: '600', marginTop: 6 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  greenBtn: { flex: 1.4, backgroundColor: GREEN, borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greenBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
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
  greyBtn: { flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  greyBtnText: { color: '#374151', fontWeight: '700', fontSize: 14 },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  label: { fontSize: 13, fontWeight: '600', color: '#222', marginTop: 14, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    backgroundColor: '#FFF',
  },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  chipActive: { borderColor: GREEN, backgroundColor: '#ECFDF5' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  chipTextActive: { color: GREEN, fontWeight: '700' },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: 'transparent' },
  swatchActive: { borderColor: '#111' },
  saveBtn: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  saveText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  popup: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  popupTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
});