import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { useAdmin } from '../../context/AdminContext';

export default function AdminLoginScreen() {
  const router = useRouter();
  const { login } = useAdmin();

  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);

  const onLogin = async () => {
    if (loading) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    if (!pin.trim()) {
      Alert.alert('PIN Required', 'Please enter your PIN.');
      return;
    }

    setLoading(true);
    const error = await login(email, pin.trim());
    setLoading(false);

    if (error) {
      Alert.alert('Login Failed', error);
    }
    // On success, admin/_layout.tsx sends you to the dashboard
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
            behavior="padding"
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Image
          source={require('../../../assets/images/scrapwala-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.title}>Admin Login</Text>
        <Text style={styles.subtitle}>ScrapWala • CodeOne team only</Text>

        <Text style={styles.label}>Email Address</Text>
        <TextInput
          style={styles.input}
          placeholder="admin@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          value={email}
          onChangeText={setEmail}
        />

        <Text style={styles.label}>PIN</Text>
        <View style={styles.pinRow}>
          <TextInput
            style={styles.pinInput}
            placeholder="Enter PIN"
            secureTextEntry={!showPin}
            value={pin}
            onChangeText={setPin}
          />
          <TouchableOpacity onPress={() => setShowPin(!showPin)}>
            <Text style={styles.showText}>{showPin ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.button, loading && { opacity: 0.7 }]}
          disabled={loading}
          onPress={onLogin}
        >
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.buttonText}>Login</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.replace('/login')} style={styles.linkBtn}>
          <Text style={styles.link}>Back to user login</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
   container: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingBottom: 120 },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignSelf: 'center',
    marginBottom: 10,
    backgroundColor: '#FFF',
  },
  title: { fontSize: 26, fontWeight: '700', color: GREEN, textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 20 },
  label: { fontSize: 14, fontWeight: '600', color: '#222', marginBottom: 6, marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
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
  button: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  linkBtn: { marginTop: 20, alignItems: 'center' },
  link: { color: GREEN, fontWeight: '600' },
});