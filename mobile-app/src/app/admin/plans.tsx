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
import { Ionicons } from '@expo/vector-icons';
import { adminFetch } from '../../api/adminApi';

type Feature = { key: string; label: string };

type Plan = {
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
  isActive: boolean;
  activeUsers: number;
  features: Record<string, boolean>;
};

type PlanRequest = {
  id: number;
  user_id: number;
  plan_id: number;
  amount: string | number;
  duration_days: number;
  payment_method: string;
  payment_ref: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  review_expires_at: string;
  created_at: string;
  reviewed_at: string | null;
  full_name: string;
  firm_name: string;
  mobile: string;
  email: string;
  plan_name: string;
  is_free: number;
};

export default function PlansScreen() {
  const router = useRouter();

  const [section, setSection] = useState<'plans' | 'requests'>('plans');

  const [plans, setPlans] = useState<Plan[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add / edit form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [durationDays, setDurationDays] = useState('');
  const [activeOfferLimit, setActiveOfferLimit] = useState('');
  const [photosPerOffer, setPhotosPerOffer] = useState('');
  const [validityOptions, setValidityOptions] = useState('');
  const [contactsPerMonth, setContactsPerMonth] = useState('');
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  // Request review actions
  const [actionId, setActionId] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PlanRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const loadAll = async () => {
    try {
      const [planData, reqData] = await Promise.all([
        adminFetch<{ features: Feature[]; plans: Plan[] }>('/admin/plans'),
        adminFetch<{ requests: PlanRequest[] }>('/admin/plan-requests'),
      ]);
      setFeatures(planData.features);
      setPlans(planData.plans);
      setRequests(reqData.requests);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load plans.');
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

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const openNew = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setPrice('');
    setDurationDays('30');
    setActiveOfferLimit('10');
    setPhotosPerOffer('2');
    setValidityOptions('7,15,30');
    setContactsPerMonth('50');
    const start: Record<string, boolean> = {};
    features.forEach((f) => {
      start[f.key] = f.key === 'see_offers' || f.key === 'post_offers';
    });
    setTicks(start);
    setFormOpen(true);
  };

  const openEdit = (p: Plan) => {
    setEditing(p);
    setName(p.name);
    setDescription(p.description ?? '');
    setPrice(p.isFree ? '' : String(p.price));
    setDurationDays(p.isFree ? '' : String(p.durationDays));
    setActiveOfferLimit(String(p.activeOfferLimit));
    setPhotosPerOffer(String(p.photosPerOffer));
    setValidityOptions(p.offerValidityOptions);
    setContactsPerMonth(String(p.contactsPerMonth));
    setTicks({ ...p.features });
    setFormOpen(true);
  };

  const toggleTick = (key: string) => setTicks((t) => ({ ...t, [key]: !t[key] }));

  // Returns an error message, or '' when everything is fine
  const validate = (isFree: boolean): string => {
    const n = name.trim();
    if (n.length < 2 || n.length > 40) return 'Plan name must be 2 to 40 characters.';
    if (description.trim().length > 200) return 'Description can be up to 200 characters.';

    if (!isFree) {
      const p = price.trim();
      if (!/^\d+(\.\d{1,2})?$/.test(p) || Number(p) <= 0) {
        return 'Price must be more than 0, with up to 2 decimals.';
      }
      const d = durationDays.trim();
      if (!/^\d+$/.test(d) || Number(d) < 1 || Number(d) > 3650) {
        return 'Duration must be 1 to 3650 days.';
      }
    }

    for (const [value, label] of [
      [activeOfferLimit, 'Active offer limit'],
      [photosPerOffer, 'Photos per offer'],
      [contactsPerMonth, 'Contacts per month'],
    ] as const) {
      if (!/^\d+$/.test(value.trim()) || Number(value.trim()) > 10000) {
        return `${label} must be a whole number from 0 to 10000.`;
      }
    }

    const days = validityOptions
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number);
    if (
      days.length === 0 ||
      days.length > 6 ||
      days.some((d) => !Number.isInteger(d) || d < 1 || d > 365)
    ) {
      return 'Offer validity: up to 6 numbers of days (1 to 365), like 7,15,30.';
    }
    return '';
  };

  const onSave = async () => {
    if (saving) return;
    const isFree = !!editing?.isFree;
    const problem = validate(isFree);
    if (problem) {
      Alert.alert('Check the form', problem);
      return;
    }

    const body: Record<string, any> = {
      name: name.trim(),
      description: description.trim(),
      activeOfferLimit: activeOfferLimit.trim(),
      photosPerOffer: photosPerOffer.trim(),
      offerValidityOptions: validityOptions.trim(),
      contactsPerMonth: contactsPerMonth.trim(),
      features: ticks,
    };
    if (!isFree) {
      body.price = price.trim();
      body.durationDays = durationDays.trim();
    }

    try {
      setSaving(true);
      if (editing) {
        await adminFetch(`/admin/plans/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await adminFetch('/admin/plans', { method: 'POST', body: JSON.stringify(body) });
      }
      setFormOpen(false);
      Alert.alert('Saved', editing ? 'Plan updated.' : 'Plan created.');
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not save the plan.');
    } finally {
      setSaving(false);
      loadAll();
    }
  };

  const onRemove = () => {
    if (!editing) return;
    Alert.alert(
      'Remove plan',
      `Remove "${editing.name}"? It will be hidden from new buyers. People who already bought it keep it until it expires.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await adminFetch(`/admin/plans/${editing.id}/remove`, { method: 'POST' });
              setFormOpen(false);
            } catch (err: any) {
              Alert.alert('Failed', err.message || 'Could not remove the plan.');
            } finally {
              loadAll();
            }
          },
        },
      ]
    );
  };

  const onRestore = async (p: Plan) => {
    try {
      await adminFetch(`/admin/plans/${p.id}/restore`, { method: 'POST' });
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not restore the plan.');
    } finally {
      loadAll();
    }
  };

  const onApproveRequest = (reqItem: PlanRequest) => {
    if (actionId !== null) return;
    Alert.alert(
      'Approve plan request',
      `Activate "${reqItem.plan_name}" (${reqItem.duration_days} days) for ${reqItem.firm_name} (${reqItem.mobile})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: async () => {
            try {
              setActionId(reqItem.id);
              const res = await adminFetch<{ message?: string }>(
                `/admin/plan-requests/${reqItem.id}/approve`,
                { method: 'POST' }
              );
              Alert.alert('Approved', res.message || 'Plan activated for user.');
              await loadAll();
            } catch (err: any) {
              Alert.alert('Failed', err.message || 'Could not approve request.');
            } finally {
              setActionId(null);
            }
          },
        },
      ]
    );
  };

  const openRejectModal = (reqItem: PlanRequest) => {
    setRejectTarget(reqItem);
    setRejectReason('');
  };

  const closeRejectModal = () => {
    setRejectTarget(null);
    setRejectReason('');
  };

  const onConfirmReject = async () => {
    if (!rejectTarget || rejecting) return;
    const cleanReason = rejectReason.trim();
    if (cleanReason.length < 3) {
      Alert.alert('Reason required', 'Enter a reason of at least 3 characters.');
      return;
    }

    try {
      setRejecting(true);
      await adminFetch(`/admin/plan-requests/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: cleanReason }),
      });
      closeRejectModal();
      Alert.alert('Rejected', 'Plan request has been rejected.');
      await loadAll();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not reject request.');
    } finally {
      setRejecting(false);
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
        <Text style={styles.headerTitle}>Plans</Text>
        {section === 'plans' ? (
          <TouchableOpacity onPress={openNew}>
            <Text style={styles.addText}>+ Add</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 50 }} />
        )}
      </View>

      {/* Switch between Plans list and Pending/Past Requests */}
      <View style={styles.segmentRow}>
        <TouchableOpacity
          style={[styles.segmentBtn, section === 'plans' && styles.segmentBtnActive]}
          onPress={() => setSection('plans')}
        >
          <Text style={[styles.segmentText, section === 'plans' && styles.segmentTextActive]}>
            Plans ({plans.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, section === 'requests' && styles.segmentBtnActive]}
          onPress={() => setSection('requests')}
        >
          <Text style={[styles.segmentText, section === 'requests' && styles.segmentTextActive]}>
            Requests{pendingCount > 0 ? ` (${pendingCount} pending)` : ''}
          </Text>
        </TouchableOpacity>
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
        {section === 'plans' ? (
          <>
            {plans.map((p) => {
              const tickedCount = features.filter((f) => p.features[f.key]).length;
              return (
                <View key={p.id} style={[styles.card, !p.isActive && styles.cardRemoved]}>
                  <TouchableOpacity activeOpacity={0.7} onPress={() => openEdit(p)}>
                    <View style={styles.cardTop}>
                      <Text style={styles.planName}>{p.name}</Text>
                      {p.isFree && <Text style={[styles.badge, styles.badgeFree]}>Free plan</Text>}
                      {!p.isActive && (
                        <Text style={[styles.badge, styles.badgeRemoved]}>Removed</Text>
                      )}
                    </View>

                    <Text style={styles.priceText}>
                      {p.isFree
                        ? 'Free, no expiry'
                        : `₹${p.price} for ${p.durationDays} days`}
                    </Text>
                    {!!p.description && <Text style={styles.line}>{p.description}</Text>}
                    <Text style={styles.small}>
                      {p.activeOfferLimit} offers · {p.photosPerOffer} photos · {p.contactsPerMonth}{' '}
                      contacts per month
                    </Text>
                    <Text style={styles.small}>
                      {tickedCount} of {features.length} features on · {p.activeUsers} active user
                      {p.activeUsers === 1 ? '' : 's'}
                    </Text>
                    <Text style={styles.editHint}>Tap to edit</Text>
                  </TouchableOpacity>

                  {!p.isActive && (
                    <TouchableOpacity style={styles.restoreBtn} onPress={() => onRestore(p)}>
                      <Text style={styles.restoreText}>Restore this plan</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
            {plans.length === 0 && <Text style={styles.empty}>No plans yet. Tap + Add.</Text>}
          </>
        ) : (
          <>
            {requests.map((r) => {
              const isPending = r.status === 'pending';
              const isApproved = r.status === 'approved';
              const busy = actionId === r.id;

              return (
                <View key={r.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.planName}>{r.firm_name}</Text>
                    <Text
                      style={[
                        styles.badge,
                        isApproved
                          ? styles.badgeFree
                          : isPending
                          ? styles.badgePending
                          : styles.badgeRemoved,
                      ]}
                    >
                      {r.status.toUpperCase()}
                    </Text>
                  </View>

                  <Text style={styles.line}>
                    {r.full_name} · +91 {r.mobile}
                  </Text>
                  <Text style={styles.priceText}>
                    {r.plan_name} — ₹{Number(r.amount)} for {r.duration_days} days
                  </Text>
                  <Text style={styles.small}>
                    {r.payment_method} · Ref: {r.payment_ref}
                  </Text>
                  <Text style={styles.small}>
                    Requested: {new Date(r.created_at).toLocaleString()}
                  </Text>
                  {isPending && (
                    <Text style={styles.small}>
                      1-day review window till: {new Date(r.review_expires_at).toLocaleString()}
                    </Text>
                  )}
                  {r.reviewed_at && (
                    <Text style={styles.small}>
                      Reviewed: {new Date(r.reviewed_at).toLocaleString()}
                    </Text>
                  )}
                  {r.status === 'rejected' && r.review_note && (
                    <Text style={styles.rejectNote}>Reason: {r.review_note}</Text>
                  )}

                  {isPending && (
                    <View style={styles.reqActionRow}>
                      <TouchableOpacity
                        style={[styles.reqRejectBtn, busy && { opacity: 0.6 }]}
                        disabled={busy}
                        onPress={() => openRejectModal(r)}
                      >
                        <Text style={styles.reqRejectText}>Reject</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.reqApproveBtn, busy && { opacity: 0.6 }]}
                        disabled={busy}
                        onPress={() => onApproveRequest(r)}
                      >
                        {busy ? (
                          <ActivityIndicator color="#FFF" />
                        ) : (
                          <Text style={styles.reqApproveText}>Approve & Activate</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
            {requests.length === 0 && (
              <Text style={styles.empty}>No plan requests submitted yet.</Text>
            )}
          </>
        )}
      </ScrollView>

      {/* Add / Edit Plan Modal */}
      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFormOpen(false)}>
              <Text style={styles.back}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{editing ? `Edit ${editing.name}` : 'Add Plan'}</Text>
            <View style={{ width: 50 }} />
          </View>

          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Plan name</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={40} />

            <Text style={styles.label}>Description (shown on the plan card)</Text>
            <TextInput
              style={styles.input}
              value={description}
              onChangeText={setDescription}
              maxLength={200}
            />

            {!editing?.isFree && (
              <>
                <Text style={styles.label}>Price (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={price}
                  onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="for example 999"
                />

                <Text style={styles.label}>Duration (days)</Text>
                <TextInput
                  style={styles.input}
                  value={durationDays}
                  onChangeText={(t) => setDurationDays(t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="for example 30"
                />
              </>
            )}
            {editing?.isFree && (
              <Text style={styles.note}>The Free plan has no price and no expiry.</Text>
            )}

            <Text style={styles.sectionTitle}>Limits</Text>

            <Text style={styles.label}>Active offers allowed</Text>
            <TextInput
              style={styles.input}
              value={activeOfferLimit}
              onChangeText={(t) => setActiveOfferLimit(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
            />

            <Text style={styles.label}>Photos per offer</Text>
            <TextInput
              style={styles.input}
              value={photosPerOffer}
              onChangeText={(t) => setPhotosPerOffer(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
            />

            <Text style={styles.label}>Offer validity options (days, separated by commas)</Text>
            <TextInput
              style={styles.input}
              value={validityOptions}
              onChangeText={(t) => setValidityOptions(t.replace(/[^0-9,]/g, ''))}
              keyboardType="numbers-and-punctuation"
              placeholder="7,15,30"
            />

            <Text style={styles.label}>Contacts per month</Text>
            <TextInput
              style={styles.input}
              value={contactsPerMonth}
              onChangeText={(t) => setContactsPerMonth(t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
            />

            <Text style={styles.sectionTitle}>What this plan gets (tick to allow)</Text>
            {features.map((f) => {
              const on = !!ticks[f.key];
              return (
                <TouchableOpacity
                  key={f.key}
                  style={styles.checkRow}
                  activeOpacity={0.7}
                  onPress={() => toggleTick(f.key)}
                >
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={26}
                    color={on ? GREEN : '#888'}
                  />
                  <Text style={styles.checkLabel}>{f.label}</Text>
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.7 }]}
              disabled={saving}
              onPress={onSave}
            >
              {saving ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.saveText}>{editing ? 'Save changes' : 'Create plan'}</Text>
              )}
            </TouchableOpacity>

            {editing && !editing.isFree && editing.isActive && (
              <TouchableOpacity style={styles.removeBtn} onPress={onRemove}>
                <Text style={styles.removeText}>Remove this plan</Text>
              </TouchableOpacity>
            )}
            <View style={{ height: 30 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject Plan Request Modal */}
      <Modal
        visible={!!rejectTarget}
        transparent
        animationType="fade"
        onRequestClose={closeRejectModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.rejectModalCard}>
            <Text style={styles.rejectModalTitle}>Reject plan request</Text>
            <Text style={styles.line}>
              {rejectTarget?.firm_name} — {rejectTarget?.plan_name}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Reason for rejection (min 3 chars)"
              maxLength={255}
              value={rejectReason}
              onChangeText={setRejectReason}
            />
            <View style={styles.reqActionRow}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={closeRejectModal}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.reqRejectBtn, rejecting && { opacity: 0.7 }]}
                disabled={rejecting}
                onPress={onConfirmReject}
              >
                {rejecting ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.reqRejectText}>Reject</Text>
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
  addText: { color: GREEN, fontSize: 16, fontWeight: '700', minWidth: 50, textAlign: 'right' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
  },
  segmentTextActive: {
    color: '#FFF',
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  cardRemoved: { opacity: 0.65 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  planName: { fontSize: 17, fontWeight: '700', color: '#222', flex: 1 },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  badgeFree: { backgroundColor: '#E8F5E9', color: GREEN },
  badgePending: { backgroundColor: '#FEF3C7', color: '#B45309' },
  badgeRemoved: { backgroundColor: '#FDECEA', color: '#C62828' },
  priceText: { fontSize: 15, fontWeight: '700', color: GREEN, marginTop: 6 },
  line: { fontSize: 14, color: '#444', marginTop: 4 },
  small: { fontSize: 12, color: '#777', marginTop: 4 },
  rejectNote: { fontSize: 12, color: '#C62828', fontWeight: '600', marginTop: 6 },
  editHint: { fontSize: 12, color: GREEN, marginTop: 8, fontWeight: '600' },
  restoreBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: '#F4FBF7',
  },
  restoreText: { color: GREEN, fontWeight: '700' },
  reqActionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  reqRejectBtn: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  reqRejectText: { color: '#C62828', fontWeight: '700', fontSize: 14 },
  reqApproveBtn: {
    flex: 1.4,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  reqApproveText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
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
  note: { fontSize: 13, color: '#666', marginTop: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: GREEN, marginTop: 24 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF1EF',
  },
  checkLabel: { fontSize: 15, color: '#222', flex: 1 },
  saveBtn: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  saveText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  removeBtn: {
    marginTop: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: 'center',
  },
  removeText: { color: '#C62828', fontSize: 15, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  rejectModalCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 18,
  },
  rejectModalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#C62828',
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalCancelText: {
    color: '#374151',
    fontWeight: '700',
    fontSize: 14,
  },
});