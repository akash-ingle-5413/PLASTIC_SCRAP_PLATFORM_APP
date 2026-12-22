import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import { API_BASE_URL } from '../context/UserContext';
import ProductPicker from '../components/ProductPicker';

const ROLES = ['Recycler', 'Trader or Supplier', 'Manufacturer'] as const;
type Role = (typeof ROLES)[number];

type FormErrors = {
  fullName?: string;
  mobile?: string;
  email?: string;
  pin?: string;
  confirmPin?: string;
  firmName?: string;
  stateName?: string;
  city?: string;
  terms?: string;
};

// PIN must not be all the same digit or a simple run (111111, 123456, 654321)
const isSimplePin = (p: string) =>
  /^(\d)\1{5}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

export default function RegisterScreen() {
  const router = useRouter();
  // const { setCurrentUser } = useUser();

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [firmName, setFirmName] = useState('');
  const [role, setRole] = useState<Role>('Recycler');
  const [stateName, setStateName] = useState('');
  const [city, setCity] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);

const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const fieldY = useRef<Record<string, number>>({});
  const inputRefs = useRef<Record<string, { focus: () => void } | null>>({});

  // Same order as the fields on the screen
  const FIELD_ORDER: (keyof FormErrors)[] = [
    'fullName', 'mobile', 'email', 'pin', 'confirmPin', 'firmName', 'stateName', 'city', 'terms',
  ];

  // Show the errors, scroll to the first wrong field and put the cursor in it
  const showErrors = (errs: FormErrors) => {
    setErrors(errs);
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (!first) return;
    const y = fieldY.current[first];
    if (y !== undefined) {
      scrollRef.current?.scrollTo({ y: Math.max(y - 90, 0), animated: true });
    }
    setTimeout(() => inputRefs.current[first]?.focus(), 300);
  };

  const [productOptions, setProductOptions] = useState<string[]>([]);
  const [products, setProducts] = useState<string[]>([]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/product-options`)
      .then((r) => r.json())
      .then((d) => setProductOptions(Array.isArray(d.products) ? d.products : []))
      .catch(() => {});
  }, []);

  const onMobileChange = (text: string) => setMobile(text.replace(/[^0-9]/g, ''));
  const onPinChange = (text: string) => setPin(text.replace(/[^0-9]/g, ''));
  const onConfirmPinChange = (text: string) => setConfirmPin(text.replace(/[^0-9]/g, ''));
  const onNameChange = (text: string) => setFullName(text.replace(/[^A-Za-z ]/g, ''));

  const validate = () => {
    const newErrors: FormErrors = {};
    const name = fullName.trim();
    const firm = firmName.trim();

    if (!name) {
      newErrors.fullName = 'Full name is required';
    } else if (name.length < 3 || name.length > 40) {
      newErrors.fullName = 'Enter 3 to 40 letters';
    }

    if (mobile.length === 0) {
      newErrors.mobile = 'Mobile number is required';
    } else if (mobile.length !== 10) {
      newErrors.mobile = 'Enter exactly 10 digits';
    }

    if (!email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      newErrors.email = 'Enter a valid email address';
    }

    if (pin.length === 0) {
      newErrors.pin = 'PIN is required';
    } else if (pin.length !== 6) {
      newErrors.pin = 'Enter a 6 digit PIN';
    } else if (isSimplePin(pin)) {
      newErrors.pin = 'PIN is too simple (not 111111 or 123456)';
    }

    if (confirmPin.length === 0) {
      newErrors.confirmPin = 'Please confirm your PIN';
    } else if (confirmPin !== pin) {
      newErrors.confirmPin = 'PINs do not match';
    }

    if (!firm) {
      newErrors.firmName = 'Firm name is required';
    } else if (firm.length < 3 || firm.length > 60) {
      newErrors.firmName = 'Enter 3 to 60 characters';
    }

    if (!stateName.trim()) {
      newErrors.stateName = 'State is required';
    }
    if (!city.trim()) {
      newErrors.city = 'City is required';
    }
    if (!acceptedTerms) {
      newErrors.terms = 'Please accept the Terms & Conditions';
    }

    showErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const onRegister = async () => {
    if (loading) return;
    if (!validate()) return;

    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobile,
          email: email.trim().toLowerCase(),
          pin,
          firmName: firmName.trim(),
          role,
          state: stateName.trim(),
          city: city.trim(),
          termsAccepted: acceptedTerms,
          polymers: products,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        // Show the server message under the right field when we can
        if (res.status === 409 && /mobile/i.test(data.error || '')) {
          showErrors({ mobile: data.error });
        } else if (res.status === 409 && /email/i.test(data.error || '')) {
          showErrors({ email: data.error });
        } else {
          Alert.alert('Registration Failed', data.error || 'Could not create the account.');
        }
        return;
      }

      // Account is created. The user now logs in with the mobile number and PIN.
      Alert.alert(
        'Account Created',
        'Your account is ready. Please log in with your mobile number and PIN.',
        [
          {
            text: 'OK',
            onPress: () => router.replace({ pathname: '/login', params: { mobile } }),
          },
        ]
      );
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
            behavior="padding"
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Image
          source={require('../../assets/images/scrapwala-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.title}>Create Account</Text>
        <Text style={styles.subtitle}>Join ScrapWala</Text>

        {/* Full Name */}
        <Text style={styles.label}>Full Name</Text>
        <TextInput
          ref={(r) => { inputRefs.current.fullName = r; }}
          onLayout={(e) => { fieldY.current.fullName = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.fullName && styles.inputError]}
          placeholder="Enter your full name"
          autoCapitalize="words"
          maxLength={40}
          value={fullName}
          onChangeText={onNameChange}
        />
        {errors.fullName && <Text style={styles.errorText}>{errors.fullName}</Text>}

        {/* Mobile Number */}
        <Text style={styles.label}>Mobile Number</Text>
        <TextInput
          ref={(r) => { inputRefs.current.mobile = r; }}
          onLayout={(e) => { fieldY.current.mobile = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.mobile && styles.inputError]}
          placeholder="10 digit mobile number"
          keyboardType="number-pad"
          maxLength={10}
          value={mobile}
          onChangeText={onMobileChange}
        />
        {errors.mobile && <Text style={styles.errorText}>{errors.mobile}</Text>}

        {/* Email */}
        <Text style={styles.label}>Email</Text>
        <TextInput
          ref={(r) => { inputRefs.current.email = r; }}
          onLayout={(e) => { fieldY.current.email = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.email && styles.inputError]}
          placeholder="name@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          value={email}
          onChangeText={setEmail}
        />
        {errors.email && <Text style={styles.errorText}>{errors.email}</Text>}

        {/* PIN */}
        <Text style={styles.label}>6-Digit PIN</Text>
        <View
          style={[styles.pinRow, errors.pin && styles.inputError]}
          onLayout={(e) => { fieldY.current.pin = e.nativeEvent.layout.y; }}
        >
          <TextInput
            ref={(r) => { inputRefs.current.pin = r; }}
            style={styles.pinInput}
            placeholder="6 digit PIN"
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry={!showPin}
            value={pin}
            onChangeText={onPinChange}
          />
          <TouchableOpacity onPress={() => setShowPin(!showPin)}>
            <Text style={styles.showText}>{showPin ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>
        {errors.pin && <Text style={styles.errorText}>{errors.pin}</Text>}

        {/* Confirm PIN */}
        <Text style={styles.label}>Confirm PIN</Text>
        <View
          style={[styles.pinRow, errors.confirmPin && styles.inputError]}
          onLayout={(e) => { fieldY.current.confirmPin = e.nativeEvent.layout.y; }}
        >
          <TextInput
            ref={(r) => { inputRefs.current.confirmPin = r; }}
            style={styles.pinInput}
            placeholder="Re-enter 6 digit PIN"
            keyboardType="number-pad"
            maxLength={6}
            secureTextEntry={!showConfirmPin}
            value={confirmPin}
            onChangeText={onConfirmPinChange}
          />
          <TouchableOpacity onPress={() => setShowConfirmPin(!showConfirmPin)}>
            <Text style={styles.showText}>{showConfirmPin ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
        </View>
        {errors.confirmPin && <Text style={styles.errorText}>{errors.confirmPin}</Text>}

        {/* Firm Name */}
        <Text style={styles.label}>Firm Name</Text>
        <TextInput
          ref={(r) => { inputRefs.current.firmName = r; }}
          onLayout={(e) => { fieldY.current.firmName = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.firmName && styles.inputError]}
          placeholder="Your company or firm name"
          maxLength={60}
          value={firmName}
          onChangeText={setFirmName}
        />
        {errors.firmName && <Text style={styles.errorText}>{errors.firmName}</Text>}

        {/* I am a */}
        <Text style={styles.label}>I am a</Text>
        <View style={styles.roleRow}>
          {ROLES.map((item) => {
            const selected = role === item;
            return (
              <TouchableOpacity
                key={item}
                style={[styles.roleChip, selected && styles.roleChipSelected]}
                onPress={() => setRole(item)}
              >
                <Text style={[styles.roleText, selected && styles.roleTextSelected]}>
                  {item}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* State */}
        <Text style={styles.label}>State</Text>
        <TextInput
          ref={(r) => { inputRefs.current.stateName = r; }}
          onLayout={(e) => { fieldY.current.stateName = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.stateName && styles.inputError]}
          placeholder="e.g., Maharashtra"
          autoCapitalize="words"
          value={stateName}
          onChangeText={setStateName}
        />
        {errors.stateName && <Text style={styles.errorText}>{errors.stateName}</Text>}

        {/* City */}
        <Text style={styles.label}>City</Text>
        <TextInput
          ref={(r) => { inputRefs.current.city = r; }}
          onLayout={(e) => { fieldY.current.city = e.nativeEvent.layout.y; }}
          style={[styles.input, errors.city && styles.inputError]}
          placeholder="e.g., Pune"
          autoCapitalize="words"
          value={city}
          onChangeText={setCity}
        />
        {errors.city && <Text style={styles.errorText}>{errors.city}</Text>}

        {/* Products I am interested in */}
        <Text style={styles.label}>Products I am interested in (optional)</Text>
        <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 6 }}>
          You will see rates and offers only for these products. Leave empty to see everything.
          You can change this later in Account.
        </Text>
        <ProductPicker options={productOptions} selected={products} onChange={setProducts} />

        {/* Terms Checkbox */}
        <TouchableOpacity
          style={styles.termsRow}
          onLayout={(e) => { fieldY.current.terms = e.nativeEvent.layout.y; }}
          onPress={() => setAcceptedTerms(!acceptedTerms)}
        >
          <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
            {acceptedTerms && <Text style={styles.checkmark}>✓</Text>}
          </View>
                  <Text style={styles.termsText}>
            I agree to the{' '}
            <Text style={styles.termsLink} onPress={() => router.push('/terms')}>
              Terms & Privacy Policy
            </Text>
          </Text>
        </TouchableOpacity>
        {errors.terms && <Text style={styles.errorText}>{errors.terms}</Text>}

        {/* Register button */}
        <TouchableOpacity
          style={[styles.button, loading && { opacity: 0.7 }]}
          disabled={loading}
          onPress={onRegister}
        >
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.buttonText}>Register</Text>
          )}
        </TouchableOpacity>

        {/* Back to Login */}
        <View style={styles.loginRow}>
          <Text style={styles.grey}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.link}>Login</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
    container: { flexGrow: 1, padding: 24, paddingTop: 52, paddingBottom: 120 },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignSelf: 'center',
    marginBottom: 10,
    backgroundColor: '#FFF',
  },
  title: { fontSize: 26, fontWeight: '700', color: GREEN, textAlign: 'center' },
  subtitle: { fontSize: 15, color: '#666', textAlign: 'center', marginBottom: 20 },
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
  inputError: { borderColor: '#D32F2F' },
  errorText: { color: '#D32F2F', fontSize: 12, marginTop: 4 },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  roleChip: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  roleChipSelected: { backgroundColor: GREEN, borderColor: GREEN },
  roleText: { fontSize: 13, fontWeight: '600', color: '#444' },
  roleTextSelected: { color: '#FFF' },
  termsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 18, gap: 10 },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: '#888',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: GREEN, borderColor: GREEN },
  checkmark: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  termsText: { fontSize: 14, color: '#333' },
    termsLink: { color: GREEN, fontWeight: '600', textDecorationLine: 'underline' },
  button: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  loginRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  grey: { color: '#666' },
  link: { color: GREEN, fontWeight: '600' },
});