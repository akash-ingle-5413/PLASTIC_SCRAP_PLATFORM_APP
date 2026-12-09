import { useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { API_BASE_URL, useUser } from '../context/UserContext';

const isSimplePin = (p: string) =>
  /^(\d)\1{5}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

export default function SetNewPinScreen() {
  const router = useRouter();
  const { setCurrentUser } = useUser();
  const { mobile, currentPin } = useLocalSearchParams<{ mobile: string; currentPin: string }>();

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errors, setErrors] = useState<{ newPin?: string; confirmPin?: string }>({});
  const [loading, setLoading] = useState(false);

  const digits = (t: string) => t.replace(/[^0-9]/g, '');

  const validate = () => {
    const e: { newPin?: string; confirmPin?: string } = {};
    if (newPin.length !== 6) e.newPin = 'Enter a 6 digit PIN';
    else if (isSimplePin(newPin)) e.newPin = 'PIN is too simple (not 111111 or 123456)';
    else if (newPin === currentPin) e.newPin = 'Must be different from the temporary PIN';

    if (confirmPin.length === 0) e.confirmPin = 'Please confirm your PIN';
    else if (confirmPin !== newPin) e.confirmPin = 'PINs do not match';

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSave = async () => {
    if (loading || !validate()) return;

    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/auth/set-new-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, currentPin, newPin }),
      });
      const data = await res.json();

      if (!res.ok) {
        Alert.alert('Could Not Save', data.error || 'Please try again.');
        return;
      }

      setCurrentUser(data.user);
      router.replace('/(tabs)/home');
    } catch {
      Alert.alert(
        'Connection Error',
        `Could not reach backend at ${API_BASE_URL}. Check your PC IPv4 and Wi-Fi connection.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Set New PIN</Text>
        <Text style={styles.subtitle}>
          Admin gave you a temporary PIN. Choose your own 6-digit PIN to continue.
        </Text>

        <Text style={styles.label}>New PIN</Text>
        <View style={[styles.pinRow, errors.newPin && styles.inputError]}>
          <TextInput
            style={styles.pinInput}
            placeholder="6 digit PIN"
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry={!showPin}
            value={newPin}
            onChangeText={(t) => setNewPin(digits(t))}
          />
          <TouchableOpacity onPress={() => setShowPin(!showPin)}>
            <Text style={styles.showText}>{showPin ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>
        {errors.newPin && <Text style={styles.errorText}>{errors.newPin}</Text>}

        <Text style={styles.label}>Confirm New PIN</Text>
        <View style={[styles.pinRow, errors.confirmPin && styles.inputError]}>
          <TextInput
            style={styles.pinInput}
            placeholder="Re-enter 6 digit PIN"
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry={!showPin}
            value={confirmPin}
            onChangeText={(t) => setConfirmPin(digits(t))}
          />
        </View>
        {errors.confirmPin && <Text style={styles.errorText}>{errors.confirmPin}</Text>}

        <TouchableOpacity
          style={[styles.button, loading && { opacity: 0.7 }]}
          disabled={loading}
          onPress={onSave}
        >
          {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Save</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, fontWeight: '700', color: GREEN, textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginTop: 6, marginBottom: 20, lineHeight: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#222', marginBottom: 6, marginTop: 14 },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
  },
  pinInput: { flex: 1, paddingVertical: 12, fontSize: 16 },
  showText: { color: GREEN, fontWeight: '600' },
  inputError: { borderColor: '#D32F2F' },
  errorText: { color: '#D32F2F', fontSize: 12, marginTop: 4 },
  button: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 14, alignItems: 'center', marginTop: 24 },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});