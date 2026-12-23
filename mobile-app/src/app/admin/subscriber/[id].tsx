// import { useCallback, useState } from 'react';
// import {
//   ActivityIndicator,
//   Alert,
//   KeyboardAvoidingView,
//   Linking,
//   Modal,
//   Platform,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from 'react-native';
// import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
// import { getToken } from '../../../utils/adminTokenStorage';
// import { adminFetch } from '../../../api/adminApi';
// import { API_BASE_URL } from '../../../context/UserContext';

// type Detail = {
//   id: number;
//   full_name: string;
//   firm_name: string;
//   mobile: string;
//   email: string;
//   business_type: string;
//   city: string;
//   state: string;
//   account_status: 'active' | 'blocked';
//   block_reason: string | null;
//   verification_status: string;
//   must_change_pin: number;
//   active_device_id: string | null;
//   plan_expires_at: string | null;
//   created_at: string;
// };

// type VerificationDoc = {
//   id: number;
//   doc_type: string;
//   file_name: string;
//   mime_type: string;
//   file_size: number;
// };

// type VerificationReq = {
//   id: number;
//   gstin: string | null;
//   pan: string;
//   address: string;
//   pin_code: string;
//   status: 'pending' | 'approved' | 'rejected';
//   rejection_reason: string | null;
//   submitted_at: string;
// };

// const VERIFICATION_LABEL: Record<string, string> = {
//   not_submitted: 'Not submitted',
//   pending: 'Verification pending',
//   approved: 'Verified',
//   rejected: 'Rejected',
// };

// export default function SubscriberDetailScreen() {
//   const router = useRouter();
//   const { id } = useLocalSearchParams<{ id: string }>();

//   const [user, setUser] = useState<Detail | null>(null);
//   const [loading, setLoading] = useState(true);
//   const [blockOpen, setBlockOpen] = useState(false);
//   const [reason, setReason] = useState('');
//   const [saving, setSaving] = useState(false);

//   const [verRequest, setVerRequest] = useState<VerificationReq | null>(null);
//   const [verDocs, setVerDocs] = useState<VerificationDoc[]>([]);
//   const [rejectOpen, setRejectOpen] = useState(false);
//   const [rejectReason, setRejectReason] = useState('');
//   const [verBusy, setVerBusy] = useState(false);

//   const loadVerification = async () => {
//     try {
//       const data = await adminFetch<{
//         request: VerificationReq | null;
//         documents: VerificationDoc[];
//       }>(`/admin/subscribers/${id}/verification`);
//       setVerRequest(data.request);
//       setVerDocs(data.documents || []);
//     } catch {
//       // Ignore if subscriber has no request yet
//     }
//   };

//   const load = async () => {
//     try {
//       const data = await adminFetch<{ subscriber: Detail }>(`/admin/subscribers/${id}`);
//       setUser(data.subscriber);
//       await loadVerification();
//     } catch (err: any) {
//       Alert.alert('Error', err.message || 'Could not load the subscriber.');
//     } finally {
//       setLoading(false);
//     }
//   };

//   useFocusEffect(
//     useCallback(() => {
//       load();
//     }, [id])
//   );

//   const openDocument = async (doc: VerificationDoc) => {
//     try {
//       const token =
//         (await getToken('plastic_scrap_admin_token')) ||
//         (await getToken('adminToken')) ||
//         (await getToken('admin_token'));
//       const url = `${API_BASE_URL}/admin/verification-documents/${doc.id}/file${
//         token ? `?token=${encodeURIComponent(token)}` : ''
//       }`;
//       await Linking.openURL(url);
//     } catch {
//       Alert.alert('Error', 'Could not open document link.');
//     }
//   };

//   const handleApproveVerification = async () => {
//     if (!verRequest || verBusy) return;
//     try {
//       setVerBusy(true);
//       await adminFetch(`/admin/verification/${verRequest.id}/approve`, { method: 'POST' });
//       Alert.alert('Approved', 'Subscriber is now verified.');
//       await load();
//     } catch (err: any) {
//       Alert.alert('Failed', err.message || 'Could not approve verification.');
//     } finally {
//       setVerBusy(false);
//     }
//   };

//   const handleRejectVerification = async () => {
//     if (!verRequest || verBusy) return;
//     if (rejectReason.trim().length < 3) {
//       Alert.alert('Reason needed', 'Enter a rejection reason of at least 3 characters.');
//       return;
//     }
//     try {
//       setVerBusy(true);
//       await adminFetch(`/admin/verification/${verRequest.id}/reject`, {
//         method: 'POST',
//         body: JSON.stringify({ reason: rejectReason.trim() }),
//       });
//       setRejectOpen(false);
//       setRejectReason('');
//       Alert.alert('Rejected', 'User has been notified with the reason.');
//       await load();
//     } catch (err: any) {
//       Alert.alert('Failed', err.message || 'Could not reject verification.');
//     } finally {
//       setVerBusy(false);
//     }
//   };

//   const onBlock = async () => {
//     if (saving) return;
//     if (reason.trim().length < 3) {
//       Alert.alert('Reason needed', 'Enter a reason of at least 3 characters.');
//       return;
//     }
//     try {
//       setSaving(true);
//       await adminFetch(`/admin/subscribers/${id}/block`, {
//         method: 'POST',
//         body: JSON.stringify({ reason: reason.trim() }),
//       });
//       setBlockOpen(false);
//       setReason('');
//       load();
//     } catch (err: any) {
//       Alert.alert('Failed', err.message || 'Could not block.');
//     } finally {
//       setSaving(false);
//     }
//   };

//   const onUnblock = () => {
//     Alert.alert('Unblock account', `Unblock ${user?.full_name}?`, [
//       { text: 'Cancel', style: 'cancel' },
//       {
//         text: 'Unblock',
//         onPress: async () => {
//           try {
//             await adminFetch(`/admin/subscribers/${id}/unblock`, { method: 'POST' });
//             load();
//           } catch (err: any) {
//             Alert.alert('Failed', err.message || 'Could not unblock.');
//           }
//         },
//       },
//     ]);
//   };

//   const setPlan = async (days: number) => {
//     try {
//       await adminFetch(`/admin/subscribers/${id}/plan`, {
//         method: 'POST',
//         body: JSON.stringify({ days }),
//       });
//       load();
//     } catch (err: any) {
//       Alert.alert('Failed', err.message || 'Could not update the plan.');
//     }
//   };

//   if (loading) {
//     return (
//       <View style={styles.center}>
//         <ActivityIndicator size="large" color={GREEN} />
//       </View>
//     );
//   }
//   if (!user) {
//     return (
//       <View style={styles.center}>
//         <Text>Subscriber not found.</Text>
//       </View>
//     );
//   }

//   const blocked = user.account_status === 'blocked';

//   const rows: [string, string][] = [
//     ['Firm name', user.firm_name],
//     ['Mobile', user.mobile],
//     ['Email', user.email],
//     ['I am a', user.business_type],
//     ['Location', `${user.city}, ${user.state}`],
//     [
//       'Level',
//       user.plan_expires_at && new Date(user.plan_expires_at).getTime() > Date.now()
//         ? `Subscriber (till ${new Date(user.plan_expires_at).toLocaleDateString()})`
//         : 'Free',
//     ],
//     ['Verification', VERIFICATION_LABEL[user.verification_status] ?? user.verification_status],
//     ['Account', blocked ? 'Blocked' : 'Active'],
//     ['Must change PIN', user.must_change_pin ? 'Yes' : 'No'],
//     ['Active device', user.active_device_id ?? 'None'],
//     ['Joined', new Date(user.created_at).toLocaleString()],
//   ];

//   return (
//     <View style={styles.screen}>
//       <View style={styles.header}>
//         <TouchableOpacity onPress={() => router.back()}>
//           <Text style={styles.back}>‹ Back</Text>
//         </TouchableOpacity>
//         <Text style={styles.headerTitle}>Subscriber</Text>
//         <View style={{ width: 50 }} />
//       </View>

//       <ScrollView contentContainerStyle={{ padding: 16 }}>
//         <Text style={styles.name}>{user.full_name}</Text>

//         {blocked && (
//           <View style={styles.blockBox}>
//             <Text style={styles.blockText}>Blocked: {user.block_reason}</Text>
//           </View>
//         )}

//         <View style={styles.card}>
//           {rows.map(([label, value]) => (
//             <View key={label} style={styles.row}>
//               <Text style={styles.label}>{label}</Text>
//               <Text style={styles.value}>{value}</Text>
//             </View>
//           ))}
//         </View>

//         <View style={[styles.card, { marginTop: 14 }]}>
//           <Text style={styles.modalTitle}>Verification Documents</Text>
//           {!verRequest ? (
//             <Text style={styles.value}>No verification request submitted yet.</Text>
//           ) : (
//             <>
//               <Text style={styles.value}>Status: {verRequest.status.toUpperCase()}</Text>
//               <Text style={styles.value}>PAN: {verRequest.pan}</Text>
//               <Text style={styles.value}>GSTIN: {verRequest.gstin || 'Not provided'}</Text>
//               <Text style={styles.value}>
//                 Address: {verRequest.address} — {verRequest.pin_code}
//               </Text>
//               {verRequest.rejection_reason ? (
//                 <Text style={styles.blockText}>Last reason: {verRequest.rejection_reason}</Text>
//               ) : null}

//               {verDocs.map((d) => (
//                 <TouchableOpacity key={d.id} style={styles.docItem} onPress={() => openDocument(d)}>
//                   <Text style={styles.docItemText}>
//                     {d.doc_type}: {d.file_name} ({Math.round(d.file_size / 1024)} KB)
//                   </Text>
//                 </TouchableOpacity>
//               ))}

//               <View style={styles.modalRow}>
//                 <TouchableOpacity
//                   style={[styles.button, verBusy && { opacity: 0.7 }]}
//                   disabled={verBusy}
//                   onPress={handleApproveVerification}
//                 >
//                   <Text style={styles.buttonText}>Approve</Text>
//                 </TouchableOpacity>
//                 <TouchableOpacity
//                   style={[styles.button, styles.danger, verBusy && { opacity: 0.7 }]}
//                   disabled={verBusy}
//                   onPress={() => setRejectOpen(true)}
//                 >
//                   <Text style={styles.buttonText}>Reject</Text>
//                 </TouchableOpacity>
//               </View>
//             </>
//           )}
//         </View>

//         <TouchableOpacity style={styles.button} onPress={() => setPlan(30)}>
//           <Text style={styles.buttonText}>Give plan: 30 days</Text>
//         </TouchableOpacity>
//         <TouchableOpacity style={[styles.button, styles.cancel]} onPress={() => setPlan(0)}>
//           <Text style={[styles.buttonText, { color: '#333' }]}>Remove plan (back to Free)</Text>
//         </TouchableOpacity>

//         {blocked ? (
//           <TouchableOpacity style={styles.button} onPress={onUnblock}>
//             <Text style={styles.buttonText}>Unblock</Text>
//           </TouchableOpacity>
//         ) : (
//           <TouchableOpacity style={[styles.button, styles.danger]} onPress={() => setBlockOpen(true)}>
//             <Text style={styles.buttonText}>Block</Text>
//           </TouchableOpacity>
//         )}
//       </ScrollView>

//       <Modal visible={rejectOpen} transparent animationType="fade" onRequestClose={() => setRejectOpen(false)}>
//         <KeyboardAvoidingView
//           style={styles.overlay}
//           behavior={Platform.OS === 'ios' ? 'padding' : undefined}
//         >
//           <View style={styles.modal}>
//             <Text style={styles.modalTitle}>Reject Verification</Text>
//             <Text style={styles.value}>Enter a reason so the user can fix and re-upload.</Text>
//             <TextInput
//               style={styles.input}
//               placeholder="Rejection reason"
//               maxLength={255}
//               value={rejectReason}
//               onChangeText={setRejectReason}
//             />
//             <View style={styles.modalRow}>
//               <TouchableOpacity
//                 style={[styles.button, styles.cancel]}
//                 onPress={() => {
//                   setRejectOpen(false);
//                   setRejectReason('');
//                 }}
//               >
//                 <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
//               </TouchableOpacity>
//               <TouchableOpacity
//                 style={[styles.button, styles.danger, verBusy && { opacity: 0.7 }]}
//                 disabled={verBusy}
//                 onPress={handleRejectVerification}
//               >
//                 {verBusy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Reject</Text>}
//               </TouchableOpacity>
//             </View>
//           </View>
//         </KeyboardAvoidingView>
//       </Modal>

//       <Modal visible={blockOpen} transparent animationType="fade" onRequestClose={() => setBlockOpen(false)}>
//         <KeyboardAvoidingView
//           style={styles.overlay}
//           behavior={Platform.OS === 'ios' ? 'padding' : undefined}
//         >
//           <View style={styles.modal}>
//             <Text style={styles.modalTitle}>Block {user.full_name}</Text>
//             <Text style={styles.value}>A reason is required.</Text>
//             <TextInput
//               style={styles.input}
//               placeholder="Reason"
//               maxLength={255}
//               value={reason}
//               onChangeText={setReason}
//             />
//             <View style={styles.modalRow}>
//               <TouchableOpacity
//                 style={[styles.button, styles.cancel]}
//                 onPress={() => {
//                   setBlockOpen(false);
//                   setReason('');
//                 }}
//               >
//                 <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
//               </TouchableOpacity>
//               <TouchableOpacity
//                 style={[styles.button, styles.danger, saving && { opacity: 0.7 }]}
//                 disabled={saving}
//                 onPress={onBlock}
//               >
//                 {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Block</Text>}
//               </TouchableOpacity>
//             </View>
//           </View>
//         </KeyboardAvoidingView>
//       </Modal>
//     </View>
//   );
// }

// const GREEN = '#1B7F4B';

// const styles = StyleSheet.create({
//   screen: { flex: 1, backgroundColor: '#F6F8F7' },
//   center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
//   header: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'space-between',
//     paddingTop: 48,
//     paddingBottom: 12,
//     paddingHorizontal: 16,
//     backgroundColor: '#FFF',
//     borderBottomWidth: 1,
//     borderBottomColor: '#E3E8E5',
//   },
//   back: { color: GREEN, fontSize: 16, fontWeight: '600', width: 50 },
//   headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
//   name: { fontSize: 22, fontWeight: '700', color: '#222', marginBottom: 12 },
//   blockBox: { backgroundColor: '#FDECEA', borderRadius: 8, padding: 12, marginBottom: 12 },
//   blockText: { color: '#C62828', fontSize: 14 },
//   card: {
//     backgroundColor: '#FFF',
//     borderRadius: 10,
//     padding: 14,
//     borderWidth: 1,
//     borderColor: '#E3E8E5',
//   },
//   row: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F0F2F1' },
//   label: { fontSize: 12, color: '#777' },
//   value: { fontSize: 15, color: '#222', marginTop: 2 },
//   docItem: {
//     marginTop: 8,
//     padding: 10,
//     borderRadius: 8,
//     backgroundColor: '#F4FBF7',
//     borderWidth: 1,
//     borderColor: '#C8E6C9',
//   },
//   docItemText: { color: GREEN, fontSize: 13, fontWeight: '600' },
//   button: {
//     flex: 1,
//     backgroundColor: GREEN,
//     borderRadius: 8,
//     paddingVertical: 13,
//     alignItems: 'center',
//     marginTop: 16,
//   },
//   danger: { backgroundColor: '#C62828' },
//   cancel: { backgroundColor: '#E0E0E0', marginRight: 10 },
//   buttonText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
//   overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
//   modal: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
//   modalTitle: { fontSize: 18, fontWeight: '700', color: '#C62828', marginBottom: 6 },
//   modalRow: { flexDirection: 'row' },
//   input: {
//     borderWidth: 1,
//     borderColor: '#CCC',
//     borderRadius: 8,
//     paddingHorizontal: 14,
//     paddingVertical: 12,
//     fontSize: 16,
//     marginTop: 12,
//   },
// });

import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { getToken } from '../../../utils/adminTokenStorage';
import { adminFetch } from '../../../api/adminApi';
import { API_BASE_URL } from '../../../context/UserContext';

type Detail = {
  id: number;
  full_name: string;
  firm_name: string;
  mobile: string;
  email: string;
  business_type: string;
  city: string;
  state: string;
  account_status: 'active' | 'blocked';
  block_reason: string | null;
  verification_status: string;
  must_change_pin: number;
  active_device_id: string | null;
  plan_expires_at: string | null;
  plan_name?: string | null;
  created_at: string;
};

type VerificationDoc = {
  id: number;
  doc_type: string;
  file_name: string;
  mime_type: string;
  file_size: number;
};

type VerificationReq = {
  id: number;
  gstin: string | null;
  pan: string;
  address: string;
  pin_code: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  submitted_at: string;
};

type PlanOption = {
  id: number;
  name: string;
  price: number;
  durationDays: number;
  isFree: boolean;
  isActive: boolean;
};

const VERIFICATION_LABEL: Record<string, string> = {
  not_submitted: 'Not submitted',
  pending: 'Verification pending',
  approved: 'Verified',
  rejected: 'Rejected',
};

export default function SubscriberDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [user, setUser] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [verRequest, setVerRequest] = useState<VerificationReq | null>(null);
  const [verDocs, setVerDocs] = useState<VerificationDoc[]>([]);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [verBusy, setVerBusy] = useState(false);

  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [planId, setPlanId] = useState<number | undefined>();
  const [planDays, setPlanDays] = useState('30');
  const [planBusy, setPlanBusy] = useState(false);

  const loadVerification = async () => {
    try {
      const data = await adminFetch<{
        request: VerificationReq | null;
        documents: VerificationDoc[];
      }>(`/admin/subscribers/${id}/verification`);
      setVerRequest(data.request);
      setVerDocs(data.documents || []);
    } catch {
      // Ignore if subscriber has no request yet
    }
  };

  const loadPlans = async (currentName: string | null) => {
    try {
      const p = await adminFetch<{ plans: PlanOption[] }>('/admin/plans');
      const paid = p.plans.filter((x) => !x.isFree && x.isActive);
      setPlans(paid);
      const pick = paid.find((x) => x.name === currentName) ?? paid[0];
      if (pick) {
        setPlanId(pick.id);
        setPlanDays(String(Math.min(pick.durationDays, 365)));
      }
    } catch {
      // the plan list is optional on this screen
    }
  };

  const load = async () => {
    try {
      const data = await adminFetch<{ subscriber: Detail }>(`/admin/subscribers/${id}`);
      setUser(data.subscriber);
      await loadVerification();
      await loadPlans(data.subscriber.plan_name ?? null);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load the subscriber.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [id])
  );

  const openDocument = async (doc: VerificationDoc) => {
    try {
      const token =
        (await getToken('plastic_scrap_admin_token')) ||
        (await getToken('adminToken')) ||
        (await getToken('admin_token'));
      const url = `${API_BASE_URL}/admin/verification-documents/${doc.id}/file${
        token ? `?token=${encodeURIComponent(token)}` : ''
      }`;
      await Linking.openURL(url);
    } catch {
      Alert.alert('Error', 'Could not open document link.');
    }
  };

  const handleApproveVerification = async () => {
    if (!verRequest || verBusy) return;
    try {
      setVerBusy(true);
      await adminFetch(`/admin/verification/${verRequest.id}/approve`, { method: 'POST' });
      Alert.alert('Approved', 'Subscriber is now verified.');
      await load();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not approve verification.');
    } finally {
      setVerBusy(false);
    }
  };

  const handleRejectVerification = async () => {
    if (!verRequest || verBusy) return;
    if (rejectReason.trim().length < 3) {
      Alert.alert('Reason needed', 'Enter a rejection reason of at least 3 characters.');
      return;
    }
    try {
      setVerBusy(true);
      await adminFetch(`/admin/verification/${verRequest.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setRejectOpen(false);
      setRejectReason('');
      Alert.alert('Rejected', 'User has been notified with the reason.');
      await load();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not reject verification.');
    } finally {
      setVerBusy(false);
    }
  };

  const onBlock = async () => {
    if (saving) return;
    if (reason.trim().length < 3) {
      Alert.alert('Reason needed', 'Enter a reason of at least 3 characters.');
      return;
    }
    try {
      setSaving(true);
      await adminFetch(`/admin/subscribers/${id}/block`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setBlockOpen(false);
      setReason('');
      load();
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not block.');
    } finally {
      setSaving(false);
    }
  };

  const onUnblock = () => {
    Alert.alert('Unblock account', `Unblock ${user?.full_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock',
        onPress: async () => {
          try {
            await adminFetch(`/admin/subscribers/${id}/unblock`, { method: 'POST' });
            load();
          } catch (err: any) {
            Alert.alert('Failed', err.message || 'Could not unblock.');
          }
        },
      },
    ]);
  };

  const setPlan = async (days: number, pid?: number): Promise<boolean> => {
    try {
      await adminFetch(`/admin/subscribers/${id}/plan`, {
        method: 'POST',
        body: JSON.stringify({ days, planId: pid }),
      });
      load();
      return true;
    } catch (err: any) {
      Alert.alert('Failed', err.message || 'Could not update the plan.');
      return false;
    }
  };

  const givePlan = () => {
    const chosen = plans.find((p) => p.id === planId);
    if (!chosen) {
      Alert.alert('Choose a plan', 'Select a plan first.');
      return;
    }
    const d = Number(planDays);
    if (!Number.isInteger(d) || d < 1 || d > 365) {
      Alert.alert('Check days', 'Days must be a whole number from 1 to 365.');
      return;
    }
    Alert.alert('Give plan', `Give "${chosen.name}" for ${d} days to ${user?.full_name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Give plan',
        onPress: async () => {
          setPlanBusy(true);
          const ok = await setPlan(d, chosen.id);
          setPlanBusy(false);
          if (ok) Alert.alert('Done', `${chosen.name} given for ${d} days.`);
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }
  if (!user) {
    return (
      <View style={styles.center}>
        <Text>Subscriber not found.</Text>
      </View>
    );
  }

  const blocked = user.account_status === 'blocked';

  const rows: [string, string][] = [
    ['Firm name', user.firm_name],
    ['Mobile', user.mobile],
    ['Email', user.email],
    ['I am a', user.business_type],
    ['Location', `${user.city}, ${user.state}`],
    [
      'Level',
      user.plan_expires_at && new Date(user.plan_expires_at).getTime() > Date.now()
        ? `${user.plan_name ?? 'Subscriber'} (till ${new Date(user.plan_expires_at).toLocaleDateString()})`
        : 'Free',
    ],
    ['Verification', VERIFICATION_LABEL[user.verification_status] ?? user.verification_status],
    ['Account', blocked ? 'Blocked' : 'Active'],
    ['Must change PIN', user.must_change_pin ? 'Yes' : 'No'],
    ['Active device', user.active_device_id ?? 'None'],
    ['Joined', new Date(user.created_at).toLocaleString()],
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Subscriber</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={styles.name}>{user.full_name}</Text>

        {blocked && (
          <View style={styles.blockBox}>
            <Text style={styles.blockText}>Blocked: {user.block_reason}</Text>
          </View>
        )}

        <View style={styles.card}>
          {rows.map(([label, value]) => (
            <View key={label} style={styles.row}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value}>{value}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.card, { marginTop: 14 }]}>
          <Text style={styles.modalTitle}>Verification Documents</Text>
          {!verRequest ? (
            <Text style={styles.value}>No verification request submitted yet.</Text>
          ) : (
            <>
              <Text style={styles.value}>Status: {verRequest.status.toUpperCase()}</Text>
              <Text style={styles.value}>PAN: {verRequest.pan}</Text>
              <Text style={styles.value}>GSTIN: {verRequest.gstin || 'Not provided'}</Text>
              <Text style={styles.value}>
                Address: {verRequest.address} — {verRequest.pin_code}
              </Text>
              {verRequest.rejection_reason ? (
                <Text style={styles.blockText}>Last reason: {verRequest.rejection_reason}</Text>
              ) : null}

              {verDocs.map((d) => (
                <TouchableOpacity key={d.id} style={styles.docItem} onPress={() => openDocument(d)}>
                  <Text style={styles.docItemText}>
                    {d.doc_type}: {d.file_name} ({Math.round(d.file_size / 1024)} KB)
                  </Text>
                </TouchableOpacity>
              ))}

              <View style={styles.modalRow}>
                <TouchableOpacity
                  style={[styles.button, verBusy && { opacity: 0.7 }]}
                  disabled={verBusy}
                  onPress={handleApproveVerification}
                >
                  <Text style={styles.buttonText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.button, styles.danger, verBusy && { opacity: 0.7 }]}
                  disabled={verBusy}
                  onPress={() => setRejectOpen(true)}
                >
                  <Text style={styles.buttonText}>Reject</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

        <View style={[styles.card, { marginTop: 14 }]}>
          <Text style={styles.modalTitle}>Give a plan</Text>
          {plans.length === 0 ? (
            <Text style={styles.value}>No paid plan is available. Create one on the Plans page first.</Text>
          ) : (
            <>
              <Text style={styles.label}>Plan</Text>
              <View style={styles.chipRow}>
                {plans.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.chip, planId === p.id && styles.chipOn]}
                    onPress={() => {
                      setPlanId(p.id);
                      setPlanDays(String(Math.min(p.durationDays, 365)));
                    }}
                  >
                    <Text style={[styles.chipText, planId === p.id && styles.chipTextOn]}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.label, { marginTop: 10 }]}>Number of days (1 to 365)</Text>
              <TextInput
                style={[styles.input, { marginTop: 4 }]}
                keyboardType="number-pad"
                maxLength={3}
                value={planDays}
                onChangeText={(t) => setPlanDays(t.replace(/[^0-9]/g, ''))}
              />
              <Text style={styles.label}>
                If the user already has days left, the new days are added after the current expiry date.
              </Text>

              <TouchableOpacity
                style={[styles.planBtn, planBusy && { opacity: 0.7 }]}
                disabled={planBusy}
                onPress={givePlan}
              >
                <Text style={styles.buttonText}>Give plan</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
        <TouchableOpacity style={[styles.button, styles.cancel]} onPress={() => setPlan(0)}>
          <Text style={[styles.buttonText, { color: '#333' }]}>Remove plan (back to Free)</Text>
        </TouchableOpacity>

        {blocked ? (
          <TouchableOpacity style={styles.button} onPress={onUnblock}>
            <Text style={styles.buttonText}>Unblock</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.button, styles.danger]} onPress={() => setBlockOpen(true)}>
            <Text style={styles.buttonText}>Block</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <Modal visible={rejectOpen} transparent animationType="fade" onRequestClose={() => setRejectOpen(false)}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Reject Verification</Text>
            <Text style={styles.value}>Enter a reason so the user can fix and re-upload.</Text>
            <TextInput
              style={styles.input}
              placeholder="Rejection reason"
              maxLength={255}
              value={rejectReason}
              onChangeText={setRejectReason}
            />
            <View style={styles.modalRow}>
              <TouchableOpacity
                style={[styles.button, styles.cancel]}
                onPress={() => {
                  setRejectOpen(false);
                  setRejectReason('');
                }}
              >
                <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.danger, verBusy && { opacity: 0.7 }]}
                disabled={verBusy}
                onPress={handleRejectVerification}
              >
                {verBusy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Reject</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={blockOpen} transparent animationType="fade" onRequestClose={() => setBlockOpen(false)}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Block {user.full_name}</Text>
            <Text style={styles.value}>A reason is required.</Text>
            <TextInput
              style={styles.input}
              placeholder="Reason"
              maxLength={255}
              value={reason}
              onChangeText={setReason}
            />
            <View style={styles.modalRow}>
              <TouchableOpacity
                style={[styles.button, styles.cancel]}
                onPress={() => {
                  setBlockOpen(false);
                  setReason('');
                }}
              >
                <Text style={[styles.buttonText, { color: '#333' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.danger, saving && { opacity: 0.7 }]}
                disabled={saving}
                onPress={onBlock}
              >
                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Block</Text>}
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
  back: { color: GREEN, fontSize: 16, fontWeight: '600', width: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  name: { fontSize: 22, fontWeight: '700', color: '#222', marginBottom: 12 },
  blockBox: { backgroundColor: '#FDECEA', borderRadius: 8, padding: 12, marginBottom: 12 },
  blockText: { color: '#C62828', fontSize: 14 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E3E8E5',
  },
  row: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F0F2F1' },
  label: { fontSize: 12, color: '#777' },
  value: { fontSize: 15, color: '#222', marginTop: 2 },
  docItem: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#F4FBF7',
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  docItemText: { color: GREEN, fontSize: 13, fontWeight: '600' },
  button: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  danger: { backgroundColor: '#C62828' },
  cancel: { backgroundColor: '#E0E0E0', marginRight: 10 },
  buttonText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#C62828', marginBottom: 6 },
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: '#FFF',
  },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13, fontWeight: '600', color: '#444' },
  chipTextOn: { color: '#FFF' },
  planBtn: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
});