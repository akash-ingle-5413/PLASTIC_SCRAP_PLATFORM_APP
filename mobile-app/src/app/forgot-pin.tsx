import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../context/UserContext';

type Step = 'email' | 'otp' | 'pin' | 'admin';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_SECONDS = 60;

// Same rule as the backend: not 111111 or a simple run like 123456
function isSimplePin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  return '0123456789'.includes(pin) || '9876543210'.includes(pin);
}

export default function ForgotPinScreen() {
  const router = useRouter();

  const [step, setStep] = useState<Step>('email');
  const [loading, setLoading] = useState(false);

  // Email OTP flow
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);

  // Admin backup flow (your original form)
  const [mobile, setMobile] = useState('');
  const [firmOrName, setFirmOrName] = useState('');
  const [errors, setErrors] = useState<{ mobile?: string; firmOrName?: string }>({});

  // Resend timer
  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  // Sends a JSON request and returns the answer
  const postJson = async (path: string, body: object) => {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let data: any = {};
    try {
      data = await res.json();
    } catch {
      // no JSON in the answer
    }
    return { ok: res.ok, data };
  };

  const showConnectionError = () => {
    Alert.alert(
      'Connection Error',
      `Could not reach backend at ${API_BASE_URL}. Check your PC IPv4 and Wi-Fi connection.`
    );
  };

  // ---------------------------------------------------------------------
  // Step 1: send OTP to the email
  // ---------------------------------------------------------------------
  const onSendOtp = async () => {
    if (loading) return;
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setError('Email is required');
      return;
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Enter a valid email address');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const { ok, data } = await postJson('/auth/forgot-pin/send-otp', { email: cleanEmail });
      if (!ok) {
        setError(data.error || 'Could not send the OTP.');
        return;
      }
      setEmail(cleanEmail);
      setOtp('');
      setCountdown(RESEND_SECONDS);
      setStep('otp');
    } catch {
      showConnectionError();
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP (step 2)
  const onResendOtp = async () => {
    if (loading || countdown > 0) return;
    try {
      setLoading(true);
      setError('');
      const { ok, data } = await postJson('/auth/forgot-pin/send-otp', { email });
      if (!ok) {
        setError(data.error || 'Could not send the OTP.');
        return;
      }
      setOtp('');
      setCountdown(RESEND_SECONDS);
      Alert.alert('OTP sent', 'A new OTP has been sent to your email.');
    } catch {
      showConnectionError();
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------------------
  // Step 2: check the OTP
  // ---------------------------------------------------------------------
  const onVerifyOtp = async () => {
    if (loading) return;
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the 6-digit OTP');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const { ok, data } = await postJson('/auth/forgot-pin/verify-otp', { email, otp });
      if (!ok) {
        setError(data.error || 'Could not verify the OTP.');
        return;
      }
      setNewPin('');
      setConfirmPin('');
      setStep('pin');
    } catch {
      showConnectionError();
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------------------
  // Step 3: save the new PIN
  // ---------------------------------------------------------------------
  const onSavePin = async () => {
    if (loading) return;

    if (!/^\d{6}$/.test(newPin)) {
      setError('New PIN must be exactly 6 digits');
      return;
    }
    if (isSimplePin(newPin)) {
      setError('PIN is too simple. Do not use 111111 or 123456.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('New PIN and Confirm PIN do not match');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const { ok, data } = await postJson('/auth/forgot-pin/reset', {
        email,
        otp,
        newPin,
        confirmPin,
      });
      if (!ok) {
        const message: string = data.error || 'Could not change the PIN.';
        // The OTP ran out or was cancelled: go back to the code step
        if (message.includes('OTP')) {
          setOtp('');
          setStep('otp');
        }
        setError(message);
        return;
      }

      Alert.alert('PIN changed', 'Your PIN has been changed. Please log in with your new PIN.', [
        { text: 'Back to Login', onPress: () => router.back() },
      ]);
    } catch {
      showConnectionError();
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------------------
  // Backup: ask the admin to reset the PIN (your original code)
  // ---------------------------------------------------------------------
  const onMobileChange = (text: string) => setMobile(text.replace(/[^0-9]/g, ''));

  const validateAdmin = () => {
    const newErrors: { mobile?: string; firmOrName?: string } = {};

    if (mobile.length === 0) {
      newErrors.mobile = 'Mobile number is required';
    } else if (mobile.length !== 10) {
      newErrors.mobile = 'Enter exactly 10 digits';
    }

    if (!firmOrName.trim()) {
      newErrors.firmOrName = 'Enter your registered name or firm name';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const onSubmitRequest = async () => {
    if (loading) return;
    if (!validateAdmin()) return;

    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/auth/forgot-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, firmOrName: firmOrName.trim() }),
      });
      const data = await res.json();

      if (!res.ok) {
        // Show the server message under the mobile field (e.g. "Mobile number is not registered")
        setErrors({ mobile: data.error || 'Could not send the request.' });
        return;
      }

      Alert.alert(
        'Request Submitted',
        `Your PIN reset request for ${mobile} has been sent to the CodeOne Admin team. They will contact you shortly after verification.`,
        [{ text: 'Back to Login', onPress: () => router.back() }]
      );
    } catch {
      showConnectionError();
    } finally {
      setLoading(false);
    }
  };

  const goToStep = (next: Step) => {
    setError('');
    setErrors({});
    setStep(next);
  };

  // ---------------------------------------------------------------------
  // Screen
  // ---------------------------------------------------------------------
  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Forgot PIN</Text>

        {/* ---------------- Step 1: Email ---------------- */}
        {step === 'email' && (
          <>
            <Text style={styles.subtitle}>
              Enter the email you used to register. We will send a 6-digit code to it.
            </Text>

            <Text style={styles.label}>Registered Email</Text>
            <TextInput
              style={[styles.input, !!error && styles.inputError]}
              placeholder="name@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={150}
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setError('');
              }}
            />
            {!!error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              style={[styles.button, loading && { opacity: 0.7 }]}
              disabled={loading}
              onPress={onSendOtp}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Send OTP</Text>
              )}
            </TouchableOpacity>

            <View style={styles.backRow}>
              <Text style={styles.grey}>Cannot open your email? </Text>
              <TouchableOpacity onPress={() => goToStep('admin')}>
                <Text style={styles.link}>Request admin reset</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* ---------------- Step 2: OTP ---------------- */}
        {step === 'otp' && (
          <>
            <Text style={styles.subtitle}>
              We sent a 6-digit code to {email}. It is valid for 10 minutes. Do not share it with anyone.
            </Text>

            <Text style={styles.label}>Enter OTP</Text>
            <TextInput
              style={[styles.input, styles.otpInput, !!error && styles.inputError]}
              placeholder="------"
              keyboardType="number-pad"
              maxLength={6}
              value={otp}
              onChangeText={(t) => {
                setOtp(t.replace(/[^0-9]/g, ''));
                setError('');
              }}
            />
            {!!error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              style={[styles.button, loading && { opacity: 0.7 }]}
              disabled={loading}
              onPress={onVerifyOtp}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Verify OTP</Text>
              )}
            </TouchableOpacity>

            <View style={styles.backRow}>
              <Text style={styles.grey}>Did not get the code? </Text>
              {countdown > 0 ? (
                <Text style={styles.grey}>Resend in {countdown}s</Text>
              ) : (
                <TouchableOpacity onPress={onResendOtp} disabled={loading}>
                  <Text style={styles.link}>Resend OTP</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.backRow}>
              <TouchableOpacity onPress={() => goToStep('email')}>
                <Text style={styles.link}>Change email</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* ---------------- Step 3: New PIN ---------------- */}
        {step === 'pin' && (
          <>
            <Text style={styles.subtitle}>
              OTP verified. Choose your own new 6-digit PIN.
            </Text>

            <Text style={styles.label}>New PIN</Text>
            <View style={styles.pinRow}>
              <TextInput
                style={[styles.input, styles.pinInput, !!error && styles.inputError]}
                placeholder="6 digit PIN"
                keyboardType="number-pad"
                secureTextEntry={!showPin}
                maxLength={6}
                value={newPin}
                onChangeText={(t) => {
                  setNewPin(t.replace(/[^0-9]/g, ''));
                  setError('');
                }}
              />
              <TouchableOpacity style={styles.showBtn} onPress={() => setShowPin((v) => !v)}>
                <Text style={styles.link}>{showPin ? 'Hide' : 'Show'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Confirm New PIN</Text>
            <TextInput
              style={[styles.input, !!error && styles.inputError]}
              placeholder="Type the PIN again"
              keyboardType="number-pad"
              secureTextEntry={!showPin}
              maxLength={6}
              value={confirmPin}
              onChangeText={(t) => {
                setConfirmPin(t.replace(/[^0-9]/g, ''));
                setError('');
              }}
            />
            {!!error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              style={[styles.button, loading && { opacity: 0.7 }]}
              disabled={loading}
              onPress={onSavePin}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Save New PIN</Text>
              )}
            </TouchableOpacity>
          </>
        )}

        {/* ---------------- Backup: admin reset ---------------- */}
        {step === 'admin' && (
          <>
            <Text style={styles.subtitle}>
              Submit your details below. Our Admin team will verify your account and reset your 6-digit PIN.
            </Text>

            {/* Info Banner */}
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                Note: The CodeOne Admin team will call you, verify your account and reset your PIN. Use this only if you cannot open your registered email.
              </Text>
            </View>

            {/* Registered Mobile Number */}
            <Text style={styles.label}>Registered Mobile Number</Text>
            <TextInput
              style={[styles.input, errors.mobile && styles.inputError]}
              placeholder="10 digit mobile number"
              keyboardType="number-pad"
              maxLength={10}
              value={mobile}
              onChangeText={onMobileChange}
            />
            {errors.mobile && <Text style={styles.errorText}>{errors.mobile}</Text>}

            {/* Registered Name or Firm Name */}
            <Text style={styles.label}>Full Name or Firm Name</Text>
            <TextInput
              style={[styles.input, errors.firmOrName && styles.inputError]}
              placeholder="Enter your name or firm name"
              autoCapitalize="words"
              value={firmOrName}
              onChangeText={setFirmOrName}
            />
            {errors.firmOrName && (
              <Text style={styles.errorText}>{errors.firmOrName}</Text>
            )}

            {/* Submit Button */}
            <TouchableOpacity
              style={[styles.button, loading && { opacity: 0.7 }]}
              disabled={loading}
              onPress={onSubmitRequest}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Request PIN Reset</Text>
              )}
            </TouchableOpacity>

            <View style={styles.backRow}>
              <TouchableOpacity onPress={() => goToStep('email')}>
                <Text style={styles.link}>Reset with email instead</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* Back to Login */}
        <View style={styles.backRow}>
          <Text style={styles.grey}>Remembered your PIN? </Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.link}>Back to Login</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '700', color: GREEN, textAlign: 'center' },
  subtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 20,
  },
  infoBox: {
    backgroundColor: '#E8F5E9',
    borderLeftWidth: 4,
    borderLeftColor: GREEN,
    borderRadius: 6,
    padding: 12,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 13,
    color: '#1B5E20',
    lineHeight: 18,
  },
  label: { fontSize: 14, fontWeight: '600', color: '#222', marginBottom: 6, marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  inputError: { borderColor: '#D32F2F' },
  errorText: { color: '#D32F2F', fontSize: 12, marginTop: 4 },
  otpInput: { textAlign: 'center', fontSize: 22, letterSpacing: 8, fontWeight: '700' },
  pinRow: { flexDirection: 'row', alignItems: 'center' },
  pinInput: { flex: 1 },
  showBtn: { paddingHorizontal: 12, paddingVertical: 12 },
  button: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  backRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  grey: { color: '#666' },
  link: { color: GREEN, fontWeight: '600' },
});