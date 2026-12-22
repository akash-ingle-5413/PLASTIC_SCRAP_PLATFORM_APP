import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { API_BASE_URL, useUser } from '../context/UserContext';

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mobile?: string }>();
  const { setCurrentUser } = useUser();

  // After registering, the new user's mobile number is already filled in
  const [mobile, setMobile] = useState(
    String(params.mobile ?? '').replace(/\D/g, '').slice(0, 10)
  );
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const handleLogin = async () => {
    const cleanMobile = mobile.trim();
    const cleanPin = pin.trim();

    if (!/^\d{10}$/.test(cleanMobile)) {
      Alert.alert('Invalid Mobile', 'Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!/^\d{6}$/.test(cleanPin)) {
      Alert.alert('Invalid PIN', 'Please enter your 6-digit PIN.');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: cleanMobile, pin: cleanPin }),
      });
      const data = await res.json();

      if (!res.ok) {
        Alert.alert('Login Failed', data.error || 'Could not sign in.');
        return;
      }

          if (data.user.mustChangePin) {
        router.replace({
          pathname: '/set-new-pin',
          params: { mobile: cleanMobile, currentPin: cleanPin },
        });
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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F6F8F7' }} behavior="padding">
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
    >
      <Image
        source={require('../../assets/images/scrapwala-logo.png')}
        style={styles.logo}
        resizeMode="contain"
      />
      <Text style={styles.title}>ScrapWala</Text>
      <Text style={styles.subtitle}>Sign in with your mobile number and 6-digit PIN</Text>

      <Text style={styles.label}>Mobile Number</Text>
      <TextInput
        style={styles.input}
        placeholder="10-digit mobile number"
        keyboardType="phone-pad"
        maxLength={10}
        value={mobile}
        onChangeText={(t) => setMobile(t.replace(/\D/g, ''))}
      />

      <Text style={styles.label}>6-Digit PIN</Text>
           <View style={styles.pinRow}>
        <TextInput
          style={styles.pinInput}
          placeholder="Enter 6-digit PIN"
          keyboardType="number-pad"
          secureTextEntry={!showPin}
          maxLength={6}
          value={pin}
          onChangeText={(t) => setPin(t.replace(/\D/g, ''))}
        />
        <TouchableOpacity onPress={() => setShowPin(!showPin)}>
          <Text style={styles.linkText}>{showPin ? 'Hide' : 'Show'}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={() => router.push('/forgot-pin')} style={styles.forgotBtn}>
        <Text style={styles.linkText}>Forgot PIN?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.btn, loading && { opacity: 0.7 }]}
        disabled={loading}
        onPress={handleLogin}
      >
        {loading ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.btnText}>Login</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={() => router.push('/register')} style={styles.linkBtn}>
        <Text style={styles.linkText}>New user? Create an account</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => router.push('/admin/login')} style={styles.linkBtn}>
        <Text style={styles.linkText}>Admin login</Text>
      </TouchableOpacity>
      
        </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flexGrow: 1, backgroundColor: '#F6F8F7', padding: 20, justifyContent: 'center' },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignSelf: 'center',
    marginBottom: 12,
    backgroundColor: '#FFF',
  },
  title: { fontSize: 26, fontWeight: '700', color: GREEN, marginBottom: 6, textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#555', marginBottom: 20, textAlign: 'center' },
  label: { fontSize: 13, fontWeight: '600', color: '#222', marginBottom: 6 },
  input: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    marginBottom: 14,
  },
    pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  pinInput: { flex: 1, paddingVertical: 11, fontSize: 15 },
  forgotBtn: {
    alignSelf: 'flex-end',
    marginTop: -6,
    marginBottom: 14,
  },
  btn: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  btnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  linkBtn: { marginTop: 16, alignItems: 'center' },
  linkText: { color: GREEN, fontSize: 14, fontWeight: '600' },
});