import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL, useUser } from '../../context/UserContext';
import ProductPreferences from '../../components/ProductPreferences';

type MyComplaint = {
  id: number;
  message: string;
  status: 'open' | 'resolved';
  adminReply: string | null;
  createdAt: string;
};

export default function AccountScreen() {
  const {
    currentUser,
    isSubscriber,
    isVerified,
    planName,
    planExpiry,
    syncUserFromServer,
    logoutUser,
  } = useUser();
  const router = useRouter();

  const [verificationStatus, setVerificationStatus] = useState<string>('not_submitted');
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [address, setAddress] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [complaints, setComplaints] = useState<MyComplaint[]>([]);
  const [complaintText, setComplaintText] = useState('');
  const [sendingComplaint, setSendingComplaint] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePin, setDeletePin] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadVerification = async () => {
    const token = (currentUser as any)?.token;
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/verification/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setVerificationStatus(data.verificationStatus || 'not_submitted');
        setRejectionReason(data.latestRequest?.rejection_reason || null);
        if (data.latestRequest) {
          setGstin(data.latestRequest.gstin || '');
          setPan(data.latestRequest.pan || '');
          setAddress(data.latestRequest.address || '');
          setPinCode(data.latestRequest.pin_code || '');
        }
      }
    } catch {
      // Keep UI usable if offline briefly
    }
  };

  const loadComplaints = async () => {
    const token = (currentUser as any)?.token;
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/complaints/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setComplaints(data.complaints || []);
    } catch {
      // Keep UI usable if offline briefly
    }
  };

  // Refresh the plan, Verified badge, verification status and complaints when this tab opens
  useFocusEffect(
    useCallback(() => {
      syncUserFromServer();
      loadVerification();
      loadComplaints();
    }, [currentUser?.token])
  );

  const handleSubmitVerification = async () => {
    if (submitting) return;
    const token = (currentUser as any)?.token;
    if (!token) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }

    const cleanGstin = gstin.trim().toUpperCase();
    const cleanPan = pan.trim().toUpperCase();
    const cleanAddress = address.trim();
    const cleanPin = pinCode.trim();

    if (
      cleanGstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)
    ) {
      Alert.alert('Invalid GSTIN', 'Enter a valid 15-character GSTIN or leave it blank.');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      Alert.alert('Invalid PAN', 'Enter a valid 10-character PAN (e.g., ABCDE1234F).');
      return;
    }
    if (cleanAddress.length < 3 || cleanAddress.length > 100) {
      Alert.alert('Invalid Address', 'Address must be 3 to 100 characters.');
      return;
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      Alert.alert('Invalid Pin Code', 'Pin code must be 6 digits.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch(`${API_BASE_URL}/verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          gstin: cleanGstin || null,
          pan: cleanPan,
          address: cleanAddress,
          pinCode: cleanPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert('Submission failed', data.error || 'Could not submit verification details.');
        return;
      }

      Alert.alert('Submitted', 'Your verification details are now under admin review.');
      setFormOpen(false);
      await loadVerification();
      await syncUserFromServer();
    } catch (err: any) {
      Alert.alert('Network error', err?.message || 'Could not reach backend.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendComplaint = async () => {
    if (sendingComplaint) return;
    const token = (currentUser as any)?.token;
    if (!token) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }
    const clean = complaintText.trim();
    if (clean.length < 10 || clean.length > 500) {
      Alert.alert('Invalid complaint', 'Complaint must be 10 to 500 characters.');
      return;
    }
    try {
      setSendingComplaint(true);
      const res = await fetch(`${API_BASE_URL}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert('Could not send', data.error || 'Please try again.');
        return;
      }
      Alert.alert('Sent', data.message || 'Complaint sent.');
      setComplaintText('');
      await loadComplaints();
    } catch (err: any) {
      Alert.alert('Network error', err?.message || 'Could not reach backend.');
    } finally {
      setSendingComplaint(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to log out of this device?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: () => logoutUser() },
    ]);
  };

    const closeDelete = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setDeletePin('');
  };

  const handleDeleteAccount = async () => {
    if (deleting) return;
    const token = (currentUser as any)?.token;
    if (!token) {
      Alert.alert('Session expired', 'Please log in again.');
      return;
    }
    if (!/^\d{6}$/.test(deletePin)) {
      Alert.alert('Invalid PIN', 'Enter your 6-digit PIN.');
      return;
    }
    try {
      setDeleting(true);
      const res = await fetch(`${API_BASE_URL}/account/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pin: deletePin }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert('Could not delete', data.message || data.error || 'Please try again.');
        return;
      }
      setDeleteOpen(false);
      setDeletePin('');
      logoutUser();
      Alert.alert('Account deleted', data.message || 'Your account has been deleted.');
    } catch (err: any) {
      Alert.alert('Network error', err?.message || 'Could not reach backend.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.pageTitle}>Account</Text>

      {/* Profile Summary Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Ionicons name="business" size={26} color={GREEN} />
        </View>
        <View style={styles.profileInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.firmName}>{currentUser?.firmName}</Text>
            {isVerified && (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={14} color={GREEN} />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            )}
          </View>
          {/* Subscriber access card */}
{/* {isSubscriber && (
  <View style={styles.proCard}>
    <Text style={styles.proCardTitle}>Subscriber Access Active</Text>
    <Text style={styles.proCardSub}>
      Poster names, mobile numbers, Call and WhatsApp are unlocked. {planExpiry}.
    </Text>
  </View>
)} */}
          <Text style={styles.roleMeta}>
            {currentUser?.role} • {currentUser?.city}, {currentUser?.state}
          </Text>
          <Text style={styles.phoneMeta}>+91 {currentUser?.mobile}</Text>
          {isSubscriber && (
  <View style={[styles.proCard, { marginTop: 10, marginBottom: 0 }]}>
    <Text style={styles.proCardTitle}>Subscriber Access Active</Text>
    <Text style={styles.proCardSub}>
      Poster names, mobile numbers, Call and WhatsApp are unlocked. {planExpiry}.
    </Text>
  </View>
)}
        </View>
      </View>

      {/* Subscription Card */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionTop}>
          <Text style={styles.sectionTitle}>{planName}</Text>
          <View style={[styles.planPill, isSubscriber ? styles.proPill : styles.freePill]}>
            <Text
              style={[
                styles.planPillText,
                isSubscriber ? styles.proPillText : styles.freePillText,
              ]}
            >
              {isSubscriber ? 'SUBSCRIBER' : 'FREE TIER'}
            </Text>
          </View>
        </View>
        <Text style={styles.expiryText}>{planExpiry}</Text>
        <Text style={styles.sectionDesc}>
          {isSubscriber
            ? 'You can see poster names, mobile numbers, and use the Call and WhatsApp buttons on offers from other subscribers.'
            : 'Free users see offers with poster details hidden, and their own offers show without a name or number. Tap below to view plans and subscribe.'}
        </Text>
        <TouchableOpacity style={styles.planBtn} onPress={() => router.push('/plans')}>
          <Text style={styles.planBtnText}>View & Get Plans</Text>
        </TouchableOpacity>
      </View>
      <ProductPreferences />

      {/* My Ads */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>My Ads</Text>
        <Text style={styles.sectionDesc}>
          Promote your product on the Home screen. Ads are checked by admin before they go live.
        </Text>
        <TouchableOpacity style={styles.planBtn} onPress={() => router.push('/my-ads')}>
          <Text style={styles.planBtnText}>Post & Manage Ads</Text>
        </TouchableOpacity>
      </View>

      {/* Complaints */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Complaint / Help</Text>
        <Text style={styles.sectionDesc}>
          Facing a problem? Write it here. Admin will reply and resolve it.
        </Text>
        <TextInput
          style={[styles.input, styles.complaintInput]}
          placeholder="Write your complaint (10 to 500 characters)"
          multiline
          maxLength={500}
          value={complaintText}
          onChangeText={setComplaintText}
        />
        <TouchableOpacity
          style={[styles.submitBtn, sendingComplaint && { opacity: 0.7 }]}
          disabled={sendingComplaint}
          onPress={handleSendComplaint}
        >
          {sendingComplaint ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.submitBtnText}>Send Complaint</Text>
          )}
        </TouchableOpacity>

        {complaints.slice(0, 5).map((c) => (
          <View key={c.id} style={styles.complaintItem}>
            <Text style={styles.complaintMsg}>{c.message}</Text>
            {c.status === 'resolved' ? (
              <Text style={styles.complaintReply}>Resolved. Admin: {c.adminReply}</Text>
            ) : (
              <Text style={styles.complaintWaiting}>Waiting for admin reply</Text>
            )}
          </View>
        ))}
      </View>

      {/* Verification */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Business Verification</Text>
        <Text style={styles.sectionDesc}>
          {isVerified || verificationStatus === 'approved'
            ? 'Your business is verified. The Verified badge shows on your offers.'
            : verificationStatus === 'pending'
            ? 'Verification under review by admin.'
            : 'Submit GSTIN (optional), PAN, address, and pin code for admin verification.'}
        </Text>

        {verificationStatus === 'rejected' && rejectionReason && !isVerified ? (
          <Text style={styles.rejectText}>Rejected: {rejectionReason}</Text>
        ) : null}

        {!isVerified && verificationStatus !== 'approved' && verificationStatus !== 'pending' && (
          <TouchableOpacity style={styles.verifyBtn} onPress={() => setFormOpen((v) => !v)}>
            <Text style={styles.verifyBtnText}>
              {formOpen
                ? 'Close Form'
                : verificationStatus === 'rejected'
                ? 'Re-submit Details'
                : 'Get Verified'}
            </Text>
          </TouchableOpacity>
        )}

        {formOpen && (
          <View style={styles.formBox}>
            <TextInput
              style={styles.input}
              placeholder="GSTIN (optional)"
              autoCapitalize="characters"
              maxLength={15}
              value={gstin}
              onChangeText={setGstin}
            />
            <TextInput
              style={styles.input}
              placeholder="PAN (e.g. ABCDE1234F) *"
              autoCapitalize="characters"
              maxLength={10}
              value={pan}
              onChangeText={setPan}
            />
            <TextInput
              style={styles.input}
              placeholder="Address (3–100 chars) *"
              maxLength={100}
              value={address}
              onChangeText={setAddress}
            />
            <TextInput
              style={styles.input}
              placeholder="Pin Code (6 digits) *"
              keyboardType="number-pad"
              maxLength={6}
              value={pinCode}
              onChangeText={setPinCode}
            />

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
              disabled={submitting}
              onPress={handleSubmitVerification}
            >
              {submitting ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.submitBtnText}>Submit for verification</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={18} color="#D32F2F" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>

            {/* Delete account */}
      <TouchableOpacity style={styles.deleteBtn} onPress={() => setDeleteOpen(true)}>
        <Ionicons name="trash-outline" size={18} color="#FFF" />
        <Text style={styles.deleteText}>Delete My Account</Text>
      </TouchableOpacity>

      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={closeDelete}>
        <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <View style={styles.popup}>
            <Text style={styles.popupTitle}>Delete account permanently</Text>
            <Text style={styles.popupText}>
              Your account, offers, ads, documents and notifications will be deleted for good.
              This cannot be undone. Payment records are kept for accounting without your
              personal details. You cannot delete the account while a paid plan is active.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your 6-digit PIN"
              secureTextEntry
              keyboardType="number-pad"
              maxLength={6}
              value={deletePin}
              onChangeText={(t) => setDeletePin(t.replace(/[^0-9]/g, ''))}
            />
            <View style={styles.popupRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={closeDelete}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dangerBtn, deleting && { opacity: 0.7 }]}
                disabled={deleting}
                onPress={handleDeleteAccount}
              >
                {deleting ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.dangerBtnText}>Delete forever</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
    container: { padding: 18, paddingTop: 48, paddingBottom: 120 },
  pageTitle: { fontSize: 22, fontWeight: '700', color: '#111', marginBottom: 14 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  profileInfo: { flex: 1 },
  proCard: {
  backgroundColor: '#064E3B',
  borderRadius: 10,
  padding: 14,
  marginBottom: 14,
},
proCardTitle: { fontSize: 14, fontWeight: '700', color: '#FDE68A' },
proCardSub: { fontSize: 12, color: '#D1FAE5', marginTop: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  firmName: { fontSize: 16, fontWeight: '700', color: '#111' },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  verifiedText: { fontSize: 11, fontWeight: '700', color: GREEN },
  roleMeta: { fontSize: 13, color: '#444', marginTop: 3 },
  phoneMeta: { fontSize: 12, color: '#666', marginTop: 2 },
  sectionCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sectionTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  planPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  freePill: { backgroundColor: '#FEF3C7' },
  proPill: { backgroundColor: '#FDE68A' },
  planPillText: { fontSize: 11, fontWeight: '800' },
  freePillText: { color: '#B45309' },
  proPillText: { color: '#78350F' },
  expiryText: { fontSize: 12, fontWeight: '600', color: GREEN, marginTop: 3 },
  sectionDesc: { fontSize: 13, color: '#555', lineHeight: 18, marginTop: 6 },
  planBtn: {
    marginTop: 10,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  planBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  rejectText: { color: '#C62828', fontSize: 12, fontWeight: '600', marginTop: 8 },
  verifyBtn: {
    marginTop: 10,
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  verifyBtnText: { color: GREEN, fontWeight: '700', fontSize: 14 },
  formBox: { marginTop: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginTop: 8,
    backgroundColor: '#FAFAFA',
  },
  submitBtn: {
    marginTop: 12,
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 13,
    marginTop: 4,
  },
  logoutText: { color: '#D32F2F', fontSize: 15, fontWeight: '700' },
    deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#C62828',
    borderRadius: 8,
    paddingVertical: 13,
    marginTop: 12,
  },
  deleteText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  popup: { backgroundColor: '#FFF', borderRadius: 12, padding: 18 },
  popupTitle: { fontSize: 17, fontWeight: '700', color: '#C62828' },
  popupText: { fontSize: 13, color: '#444', lineHeight: 18, marginTop: 8 },
  popupRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: { flex: 1, backgroundColor: '#E5E7EB', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  cancelBtnText: { color: '#374151', fontWeight: '700', fontSize: 14 },
  dangerBtn: { flex: 1.4, backgroundColor: '#C62828', borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  dangerBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  complaintInput: { minHeight: 80, textAlignVertical: 'top' },
  complaintItem: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  complaintMsg: { fontSize: 13, color: '#111' },
  complaintReply: { fontSize: 12, color: GREEN, fontWeight: '600', marginTop: 4 },
  complaintWaiting: { fontSize: 12, color: '#B45309', fontWeight: '600', marginTop: 4 },
});