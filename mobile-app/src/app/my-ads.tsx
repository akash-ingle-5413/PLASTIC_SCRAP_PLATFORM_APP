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
import { useUser } from '../context/UserContext';
import { userFetch } from '../api/userApi';

type MyAd = {
  id: number;
  product: string;
  adType: 'sell' | 'buy';
  quantity: number;
  unit: string;
  price: number | null;
  negotiable: boolean;
  company: string;
  city: string | null;
  message: string | null;
  contact: string;
  status: string;
  rejectReason: string | null;
  endsAt: string | null;
  createdAt: string;
};

const GREEN = '#1B7F4B';

const STATUS_LABEL: Record<string, string> = {
  pending: 'WAITING FOR APPROVAL',
  live: 'LIVE',
  rejected: 'REJECTED',
  stopped: 'STOPPED',
  ended: 'ENDED',
};

export default function MyAdsScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [ads, setAds] = useState<MyAd[]>([]);
  const [canRunAd, setCanRunAd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [product, setProduct] = useState('');
  const [adType, setAdType] = useState<'sell' | 'buy'>('sell');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [negotiable, setNegotiable] = useState(false);
  const [price, setPrice] = useState('');
  const [company, setCompany] = useState('');
  const [city, setCity] = useState('');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');

  const load = async () => {
    try {
      const data = await userFetch<{ ads: MyAd[]; canRunAd: boolean }>('/ads/mine', token);
      setAds(data.ads);
      setCanRunAd(!!data.canRunAd);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load your ads.');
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

  const openForm = () => {
    setProduct('');
    setAdType('sell');
    setQuantity('');
    setUnit('kg');
    setNegotiable(false);
    setPrice('');
    setCompany(currentUser?.firmName ?? '');
    setCity(currentUser?.city ?? '');
    setMessage('');
    setContact(currentUser?.mobile ?? '');
    setFormOpen(true);
  };

  const submit = async () => {
    if (saving) return;
    try {
      setSaving(true);
      const res = await userFetch<{ message?: string }>('/ads', token, {
        method: 'POST',
        body: JSON.stringify({
          product,
          adType,
          quantity,
          unit,
          negotiable,
          price,
          company,
          city,
          message,
          contact,
        }),
      });
      setFormOpen(false);
      Alert.alert('Submitted', res.message || 'Your ad is waiting for admin approval.');
      load();
    } catch (err: any) {
      Alert.alert('Check the form', err.message || 'Could not submit the ad.');
    } finally {
      setSaving(false);
    }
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
        <Text style={styles.headerTitle}>My Ads</Text>
        <View style={{ width: 50 }} />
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
        {canRunAd ? (
          <TouchableOpacity style={styles.newBtn} onPress={openForm}>
            <Text style={styles.newBtnText}>+ Create a new ad</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.lockCard}>
            <Text style={styles.lockTitle}>Running ads is locked</Text>
            <Text style={styles.lockText}>
              Your current plan does not include ads. Upgrade to a plan with “Run an ad” to
              promote your product on the Home screen.
            </Text>
            <TouchableOpacity style={styles.newBtn} onPress={() => router.push('/plans')}>
              <Text style={styles.newBtnText}>View plans</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.note}>
          New ads are checked by admin first. Admin decides how long each ad runs.
        </Text>

        {ads.map((a) => (
          <View key={a.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.adTitle}>{a.product}</Text>
              <Text
                style={[
                  styles.badge,
                  a.status === 'live'
                    ? styles.badgeGreen
                    : a.status === 'pending'
                    ? styles.badgePending
                    : styles.badgeRed,
                ]}
              >
                {STATUS_LABEL[a.status] ?? a.status.toUpperCase()}
              </Text>
            </View>
            <Text style={styles.line}>
              {a.adType.toUpperCase()} · {a.company}
              {a.city ? ` · ${a.city}` : ''}
            </Text>
            <Text style={styles.priceText}>
              {a.quantity} {a.unit} ·{' '}
              {a.negotiable ? 'Negotiable' : `₹${a.price} / ${a.unit}`}
            </Text>
            {!!a.message && <Text style={styles.line}>{a.message}</Text>}
            <Text style={styles.small}>Call: {a.contact}</Text>
            {a.status === 'live' && a.endsAt && (
              <Text style={styles.small}>Runs until {new Date(a.endsAt).toLocaleString()}</Text>
            )}
            {a.status === 'rejected' && !!a.rejectReason && (
              <Text style={styles.reasonText}>Reason: {a.rejectReason}</Text>
            )}
          </View>
        ))}
        {ads.length === 0 && <Text style={styles.empty}>You have not created any ads yet.</Text>}
      </ScrollView>

      {/* New ad form */}
      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          style={styles.screen}
                    behavior="padding"
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFormOpen(false)}>
              <Text style={styles.back}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>New ad</Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.label}>Product *</Text>
            <TextInput
              style={styles.input}
              value={product}
              onChangeText={setProduct}
              maxLength={60}
              placeholder="e.g. HDPE Regrind"
            />

            <Text style={styles.label}>Type *</Text>
            <View style={styles.rowGap}>
              {(['sell', 'buy'] as const).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.chip, adType === t && styles.chipActive]}
                  onPress={() => setAdType(t)}
                >
                  <Text style={[styles.chipText, adType === t && styles.chipTextActive]}>
                    {t.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Quantity *</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={quantity}
                onChangeText={(t) => setQuantity(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="500"
              />
              {['kg', 'tonne'].map((u) => (
                <TouchableOpacity
                  key={u}
                  style={[styles.chip, unit === u && styles.chipActive]}
                  onPress={() => setUnit(u)}
                >
                  <Text style={[styles.chipText, unit === u && styles.chipTextActive]}>{u}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Price per {unit} (₹) *</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1 }, negotiable && { opacity: 0.4 }]}
                value={price}
                editable={!negotiable}
                onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="85"
              />
              <TouchableOpacity
                style={[styles.chip, negotiable && styles.chipActive]}
                onPress={() => setNegotiable((v) => !v)}
              >
                <Text style={[styles.chipText, negotiable && styles.chipTextActive]}>
                  Negotiable
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Company name *</Text>
            <TextInput style={styles.input} value={company} onChangeText={setCompany} maxLength={60} />

            <Text style={styles.label}>City</Text>
            <TextInput style={styles.input} value={city} onChangeText={setCity} maxLength={40} />

            <Text style={styles.label}>Message (up to 150 characters, no phone numbers)</Text>
            <TextInput
              style={styles.input}
              value={message}
              onChangeText={setMessage}
              maxLength={150}
              placeholder="Clean material, ready stock"
            />

            <Text style={styles.label}>Contact number to show on the ad *</Text>
            <TextInput
              style={styles.input}
              value={contact}
              onChangeText={(t) => setContact(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              maxLength={10}
            />

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.7 }]}
              disabled={saving}
              onPress={submit}
            >
              {saving ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.saveText}>Submit for approval</Text>
              )}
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
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  newBtn: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 13, alignItems: 'center' },
  newBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  lockCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 14,
  },
  lockTitle: { fontSize: 15, fontWeight: '700', color: '#92400E' },
  lockText: { fontSize: 13, color: '#78350F', marginTop: 4, marginBottom: 12 },
  note: { fontSize: 12, color: '#666', marginTop: 12, marginBottom: 12 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  adTitle: { fontSize: 17, fontWeight: '700', color: '#222', flex: 1 },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  badgeGreen: { backgroundColor: '#E8F5E9', color: GREEN },
  badgePending: { backgroundColor: '#FEF3C7', color: '#B45309' },
  badgeRed: { backgroundColor: '#FDECEA', color: '#C62828' },
  priceText: { fontSize: 15, fontWeight: '700', color: GREEN, marginTop: 6 },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  reasonText: { fontSize: 12, color: '#C62828', fontWeight: '600', marginTop: 6 },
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
  saveBtn: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  saveText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});