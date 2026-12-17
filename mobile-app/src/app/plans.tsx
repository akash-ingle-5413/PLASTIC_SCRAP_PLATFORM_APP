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
import { Ionicons } from '@expo/vector-icons';
// @ts-ignore - this library has no TypeScript types
import RazorpayCheckout from 'react-native-razorpay';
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

type OrderPayload = {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  planName: string;
  prefill: { name: string; contact: string; email: string };
};

// Same keys as the backend PLAN_FEATURES list
const FEATURE_LABELS: Record<string, string> = {
  see_offers: 'See the offers list',
  post_offers: 'Post offers',
  see_price: 'See offer prices',
  see_poster_name: "See the poster's name and firm",
  see_poster_phone: "See the poster's mobile number",
  call_button: 'Call button',
  whatsapp_button: 'WhatsApp button',
  see_verified_badge: 'See Verified badges',
  see_all_rates: 'See all daily rates',
  rate_history: '30 day rate history',
  run_ad: 'Run an ad on Home',
};

export default function UserPlansScreen() {
  const router = useRouter();
  const { currentUser, syncUserFromServer } = useUser();
  const token = currentUser?.token;

  const [data, setData] = useState<PlansPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payingPlanId, setPayingPlanId] = useState<number | null>(null);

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

  const startPayment = async (plan: PlanItem) => {
    if (payingPlanId !== null) return;
    if (plan.isFree) {
      Alert.alert('Free Plan', 'You already have access to the Free plan by default.');
      return;
    }
    if (hasPendingRequest) {
      Alert.alert(
        'Request Pending',
        'You already have a plan request waiting for admin approval.'
      );
      return;
    }

    setPayingPlanId(plan.id);
    let paid: {
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    } | null = null;

    try {
      // 1. Ask our backend for an order (price comes from the server)
      const order = await userFetch<OrderPayload>('/payments/create-order', token, {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id }),
      });

      // 2. Open the Razorpay payment screen
      try {
        paid = await RazorpayCheckout.open({
          key: order.keyId,
          order_id: order.orderId,
          amount: order.amount, // in paise
          currency: order.currency,
          name: 'Plastic Scrap Platform',
          description: `${order.planName} plan`,
          prefill: order.prefill,
          theme: { color: GREEN },
        });
      } catch (e: any) {
        let reason = 'Payment was not completed.';
        try {
          const parsed = JSON.parse(e?.description);
          reason = parsed?.error?.description || reason;
        } catch {
          if (typeof e?.description === 'string' && e.description) reason = e.description;
        }
        Alert.alert('Payment Not Completed', reason);
        return;
      }

      // 3. Send the proof to our backend. It checks the signature and activates the plan.
      const res = await userFetch<{ message?: string }>('/payments/verify', token, {
        method: 'POST',
        body: JSON.stringify({
          razorpay_order_id: paid!.razorpay_order_id,
          razorpay_payment_id: paid!.razorpay_payment_id,
          razorpay_signature: paid!.razorpay_signature,
        }),
      });

      await Promise.all([loadPlans(), syncUserFromServer()]);
      Alert.alert('Plan Activated', res.message || 'Payment successful. Your plan is now active.');
    } catch (err: any) {
      if (paid) {
        // Money was taken but we could not confirm it (for example, a network drop)
        Alert.alert(
          'Confirming Payment',
          'Your payment went through, but we could not confirm it yet. Your plan will activate shortly. Pull down to refresh, or contact support if it does not.'
        );
      } else {
        Alert.alert('Could Not Start Payment', err.message || 'Please try again.');
      }
    } finally {
      setPayingPlanId(null);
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
              syncUserFromServer();
            }}
          />
        }
      >
        {/* Current Active Plan Card */}
        <View style={styles.currentCard}>
          <Text style={styles.currentLabel}>Current Active Plan</Text>
          <Text style={styles.currentPlanName}>{data?.currentPlanName || 'Free'}</Text>
          <Text style={styles.currentHint}>
            Pay securely with UPI, card or netbanking. Your plan activates right after payment.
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
                  ? 'Last Plan Purchase Successful'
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
            {latest.status === 'rejected' && latest.review_note && (
              <Text style={styles.statusRejectNote}>Reason: {latest.review_note}</Text>
            )}
          </View>
        )}

        {/* Available Plans */}
        {(data?.plans ?? []).map((plan) => {
          const isCurrent =
            !plan.isFree && data?.currentPlanName?.toLowerCase() === plan.name.toLowerCase();
          const enabledList = Object.entries(plan.features || {})
            .filter(([, on]) => !!on)
            .map(([key]) => FEATURE_LABELS[key] || key);
          const busy = payingPlanId === plan.id;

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
                    (hasPendingRequest || payingPlanId !== null) && styles.getPlanBtnDisabled,
                  ]}
                  disabled={hasPendingRequest || payingPlanId !== null}
                  onPress={() => startPayment(plan)}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.getPlanBtnText}>
                      {hasPendingRequest
                        ? 'Pending Admin Approval'
                        : `Pay ₹${plan.price} & Get ${plan.name}`}
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </ScrollView>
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
});