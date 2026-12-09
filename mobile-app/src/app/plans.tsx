import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { userFetch } from '../api/userApi';
import { useUser } from '../context/UserContext';

type PlanItem = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  durationDays: number;
  activeOfferLimit: number;
  photosPerOffer: number;
  offerValidityOptions: string;
  contactsPerMonth: number;
  isFree: boolean;
  enabledFeatures: string[];
  features: Record<string, boolean>;
};

type LatestPlanRequest = {
  id: number;
  plan_id: number;
  plan_name: string;
  amount: string | number;
  duration_days: number;
  payment_method: string;
  payment_ref: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  review_expires_at: string;
  created_at: string;
  reviewed_at: string | null;
};

type PlansPayload = {
  currentPlanName: string;
  currentIsFree: boolean;
  latestRequest: LatestPlanRequest | null;
  plans: PlanItem[];
};

const FEATURE_LABELS: Record<string, string> = {
  see_offers: 'Browse marketplace offers',
  post_offers: 'Post scrap offers',
  see_contact_details: 'View buyer/seller contact details',
  see_live_rates: 'View live plastic rates',
  see_rate_history: 'View historical rate trends',
  featured_offers: 'Priority / featured offer placement',
};

const METHODS = [
  { id: 'FAKE_RAZORPAY_UPI', label: 'UPI (Test)' },
  { id: 'FAKE_RAZORPAY_CARD', label: 'Card (Test)' },
  { id: 'FAKE_RAZORPAY_NETBANKING', label: 'Netbanking (Test)' },
] as const;

export default function UserPlansScreen() {
  const router = useRouter();
  const { currentUser, syncUserFromServer } = useUser();
  const token = currentUser?.token;

  const [data, setData] = useState<PlansPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Fake Razorpay checkout modal state
  const [selectedPlan, setSelectedPlan] = useState<PlanItem | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('FAKE_RAZORPAY_UPI');
  const [upiOrRef, setUpiOrRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPlans = async () => {
    try {
      const res = await userFetch<PlansPayload>('/plans', token);
      setData(res);
    } catch (err: any) {
      Alert.alert('Could not load plans', err.message || 'Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadPlans();
    }, [token])
  );

  const hasPendingRequest = data?.latestRequest?.status === 'pending';

  const openFakeRazorpay = (plan: PlanItem) => {
    if (plan.isFree) {
      Alert.alert('Free Plan', 'You already have access to the Free plan by default.');
      return;
    }
    if (hasPendingRequest) {
      Alert.alert(
        'Request Pending Approval',
        'You already have a plan request waiting for admin approval (up to 1 day).'
      );
      return;
    }
    setSelectedPlan(plan);
    setMethod('FAKE_RAZORPAY_UPI');
    setUpiOrRef('');
  };

  const closeFakeRazorpay = () => {
    if (submitting) return;
    setSelectedPlan(null);
    setUpiOrRef('');
  };

  const confirmFakePayment = async () => {
    if (!selectedPlan || submitting) return;
    const trimmed = upiOrRef.trim();
    const safeRef =
      trimmed && /^[A-Za-z0-9@._-]{4,50}$/.test(trimmed)
        ? trimmed.replace(/[^A-Za-z0-9_-]/g, '_')
        : `pay_fake_${Date.now()}`;

    try {
      setSubmitting(true);
      const res = await userFetch<{ message?: string }>('/plan-requests', token, {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.id,
          paymentMethod: method,
          paymentRef: safeRef,
        }),
      });
      setSelectedPlan(null);
      setUpiOrRef('');
      await Promise.all([loadPlans(), syncUserFromServer()]);
      Alert.alert(
        'Pending Admin Approval',
        res.message ||
          'Fake payment completed. Your plan request is pending admin approval (up to 1 day) before activation.'
      );
    } catch (err: any) {
      Alert.alert('Request Failed', err.message || 'Could not submit your plan request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  const latest = data?.latestRequest ?? null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Plans & Upgrade</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadPlans();
            }}
          />
        }
      >
        {/* Current Active Plan Card */}
        <View style={styles.currentCard}>
          <Text style={styles.currentLabel}>Current Active Plan</Text>
          <Text style={styles.currentPlanName}>{data?.currentPlanName || 'Free'}</Text>
          <Text style={styles.currentHint}>
            Paid plan requests stay pending for up to 1 day until Admin approves them.
          </Text>
        </View>

        {/* Latest Plan Request Status Banner */}
        {latest && (
          <View
            style={[
              styles.statusCard,
              latest.status === 'pending'
                ? styles.statusPending
                : latest.status === 'approved'
                ? styles.statusApproved
                : styles.statusRejected,
            ]}
          >
            <View style={styles.statusHeaderRow}>
              <Text style={styles.statusTitle}>
                {latest.status === 'pending'
                  ? 'Plan Request Pending Admin Approval'
                  : latest.status === 'approved'
                  ? 'Last Plan Request Approved'
                  : 'Last Plan Request Rejected'}
              </Text>
              <Text style={styles.statusBadge}>{latest.status.toUpperCase()}</Text>
            </View>

            <Text style={styles.statusText}>
              {latest.plan_name} · ₹{Number(latest.amount)} for {latest.duration_days} days
            </Text>
            <Text style={styles.statusMeta}>
              Ref: {latest.payment_ref} ({latest.payment_method})
            </Text>
            {latest.status === 'pending' && (
              <Text style={styles.statusMeta}>
                Under admin review (1-day window until{' '}
                {new Date(latest.review_expires_at).toLocaleString()}). Plan activates once approved.
              </Text>
            )}
            {latest.status === 'rejected' && latest.review_note && (
              <Text style={styles.statusRejectNote}>Reason: {latest.review_note}</Text>
            )}
          </View>
        )}

        {/* Available Plans */}
        {(data?.plans ?? []).map((plan) => {
          const isCurrent =
            !plan.isFree &&
            data?.currentPlanName?.toLowerCase() === plan.name.toLowerCase();
          const enabledList = Object.entries(plan.features || {})
            .filter(([, on]) => !!on)
            .map(([key]) => FEATURE_LABELS[key] || key);

          return (
            <View key={plan.id} style={styles.planCard}>
              <View style={styles.planTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.planTitle}>{plan.name}</Text>
                  <Text style={styles.planPrice}>
                    {plan.isFree ? '₹0 · Free' : `₹${plan.price} / ${plan.durationDays} days`}
                  </Text>
                </View>
                {plan.isFree && <Text style={styles.freeTag}>Default</Text>}
                {isCurrent && <Text style={styles.activeTag}>Active</Text>}
              </View>

              {!!plan.description && <Text style={styles.planDesc}>{plan.description}</Text>}

              <Text style={styles.limitLine}>
                Up to {plan.activeOfferLimit} active offers · {plan.photosPerOffer} photos/offer ·{' '}
                {plan.contactsPerMonth} contacts/mo
              </Text>

              {enabledList.length > 0 && (
                <View style={styles.featureList}>
                  {enabledList.map((label) => (
                    <View key={label} style={styles.featureRow}>
                      <Ionicons name="checkmark-circle" size={16} color={GREEN} />
                      <Text style={styles.featureText}>{label}</Text>
                    </View>
                  ))}
                </View>
              )}

              {!plan.isFree && (
                <TouchableOpacity
                  style={[
                    styles.getPlanBtn,
                    hasPendingRequest && styles.getPlanBtnDisabled,
                  ]}
                  disabled={hasPendingRequest}
                  onPress={() => openFakeRazorpay(plan)}
                >
                  <Text style={styles.getPlanBtnText}>
                    {hasPendingRequest
                      ? 'Pending Admin Approval'
                      : `Get ${plan.name} (Fake Razorpay)`}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </ScrollView>

      {/* Simulated / Fake Razorpay Checkout Modal */}
      <Modal
        visible={!!selectedPlan}
        transparent
        animationType="slide"
        onRequestClose={closeFakeRazorpay}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.razorTag}>FAKE RAZORPAY · TEST MODE</Text>
                <Text style={styles.modalTitle}>
                  {selectedPlan?.name} — ₹{selectedPlan?.price}
                </Text>
              </View>
              <TouchableOpacity onPress={closeFakeRazorpay}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSub}>
              No real money is charged. After simulated payment, your plan stays pending for up to 1
              day until Admin approves and activates it.
            </Text>

            <Text style={styles.fieldLabel}>Select Test Payment Method</Text>
            <View style={styles.methodRow}>
              {METHODS.map((m) => {
                const active = method === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.methodChip, active && styles.methodChipActive]}
                    onPress={() => setMethod(m.id)}
                  >
                    <Text style={[styles.methodChipText, active && styles.methodChipTextActive]}>
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>Test UPI / Reference Note (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. testuser@okicici or demo-ref-1"
              value={upiOrRef}
              onChangeText={setUpiOrRef}
              maxLength={50}
            />

            <TouchableOpacity
              style={[styles.payBtn, submitting && { opacity: 0.7 }]}
              disabled={submitting}
              onPress={confirmFakePayment}
            >
              {submitting ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.payBtnText}>
                  Simulate Pay ₹{selectedPlan?.price ?? 0} & Request Plan
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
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
  back: { color: GREEN, fontSize: 16, fontWeight: '600', minWidth: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  scrollContent: { padding: 16, paddingBottom: 36 },
  currentCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#DCE5E0',
    marginBottom: 12,
  },
  currentLabel: { fontSize: 12, fontWeight: '600', color: '#6B7280' },
  currentPlanName: { fontSize: 22, fontWeight: '800', color: GREEN, marginTop: 2 },
  currentHint: { fontSize: 12, color: '#4B5563', marginTop: 6 },
  statusCard: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  statusPending: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' },
  statusApproved: { backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' },
  statusRejected: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusTitle: { fontSize: 14, fontWeight: '700', color: '#111827', flex: 1 },
  statusBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1F2937',
    backgroundColor: 'rgba(255,255,255,0.75)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  statusText: { fontSize: 14, fontWeight: '600', color: '#111827', marginTop: 6 },
  statusMeta: { fontSize: 12, color: '#4B5563', marginTop: 4 },
  statusRejectNote: { fontSize: 12, fontWeight: '700', color: '#B91C1C', marginTop: 6 },
  planCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  planTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  planTitle: { fontSize: 18, fontWeight: '700', color: '#111827' },
  planPrice: { fontSize: 16, fontWeight: '800', color: GREEN, marginTop: 3 },
  freeTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#374151',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  activeTag: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  planDesc: { fontSize: 13, color: '#4B5563', marginTop: 8 },
  limitLine: { fontSize: 12, fontWeight: '600', color: '#374151', marginTop: 8 },
  featureList: { marginTop: 10, gap: 6 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  featureText: { fontSize: 13, color: '#1F2937' },
  getPlanBtn: {
    marginTop: 14,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  getPlanBtnDisabled: { backgroundColor: '#9CA3AF' },
  getPlanBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  razorTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: '#111827', marginTop: 2 },
  modalSub: { fontSize: 12, color: '#4B5563', marginTop: 8, lineHeight: 17 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#1F2937', marginTop: 14, marginBottom: 6 },
  methodRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  methodChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  methodChipActive: { borderColor: GREEN, backgroundColor: '#ECFDF5' },
  methodChipText: { fontSize: 12, fontWeight: '600', color: '#374151' },
  methodChipTextActive: { color: GREEN, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#FFF',
  },
  payBtn: {
    marginTop: 18,
    backgroundColor: '#1D4ED8',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  payBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
});