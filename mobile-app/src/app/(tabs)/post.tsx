import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import { useUser } from '../../context/UserContext';
import { userFetch, userUpload } from '../../api/userApi';
import PhotoPicker from '../../components/PhotoPicker';
import OtherPostForm from '../../components/OtherPostForm';

const OFFER_TYPES = ['SELL', 'BUY'] as const;
type OfferType = (typeof OFFER_TYPES)[number];

type Options = {
  polymers: string[];
  productForms: string[];
  grades: string[];
  colours: string[];
  deliveryTerms: string[];
  units: string[];
  validDays: number[];
  isSubscriber: boolean;
   offerLimit: number;
  photosPerOffer: number;
};

type PostErrors = {
  quantity?: string;
  pricePerKg?: string;
  city?: string;
  stateName?: string;
  paymentTerms?: string;
  notes?: string;
};

// Allow digits and one decimal point, up to 2 decimals
const cleanDecimal = (text: string) => {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  const joined = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  const [whole, dec] = joined.split('.');
  return dec !== undefined ? `${whole}.${dec.slice(0, 2)}` : joined;
};

function Chips({
  items,
  value,
  onSelect,
}: {
  items: (string | number)[];
  value: string | number;
  onSelect: (v: any) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {items.map((item) => {
        const selected = value === item;
        return (
          <TouchableOpacity
            key={String(item)}
            style={[styles.chip, selected && styles.chipSelected]}
            onPress={() => onSelect(item)}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{item}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function PostOfferScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [options, setOptions] = useState<Options | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [posting, setPosting] = useState(false);

  const [offerType, setOfferType] = useState<OfferType>('SELL');
  const [polymer, setPolymer] = useState('');
  const [productForm, setProductForm] = useState('');
  const [grade, setGrade] = useState('');
  const [colour, setColour] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [pricePerKg, setPricePerKg] = useState('');
  const [negotiable, setNegotiable] = useState(false);
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [validDays, setValidDays] = useState<number>(15);
  const [city, setCity] = useState(currentUser?.city ?? '');
  const [stateName, setStateName] = useState(currentUser?.state ?? '');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<PostErrors>({});
  const [mode, setMode] = useState<'choose' | 'plastic' | 'other'>('choose');
  const [photos, setPhotos] = useState<string[]>([]);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // Load the dropdown lists and the user's offer limit
  useEffect(() => {
    const loadOptions = async () => {
      try {
        const data = await userFetch<Options>('/offers/options', token);
        setOptions(data);
        setPolymer((p) => p || data.polymers[0]);
        setProductForm((p) => p || data.productForms[0]);
        setGrade((p) => p || data.grades[0]);
        setColour((p) => p || data.colours[0]);
        setDeliveryTerms((p) => p || data.deliveryTerms[0]);
        setUnit((p) => p || data.units[0]);
        setValidDays((p) => (data.validDays.includes(p) ? p : data.validDays[0]));
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Could not load the form.');
      } finally {
        setLoadingOptions(false);
      }
    };
    loadOptions();
  }, [token]);

  const validate = () => {
    const newErrors: PostErrors = {};

    if (!quantity.trim() || Number(quantity) <= 0) {
      newErrors.quantity = 'Enter a quantity more than 0';
    }
    if (!negotiable && (!pricePerKg.trim() || Number(pricePerKg) <= 0)) {
      newErrors.pricePerKg = 'Enter a rate per kg, or tick Negotiable';
    }
    if (!city.trim()) newErrors.city = 'City is required';
    if (!stateName.trim()) newErrors.stateName = 'State is required';
    if (paymentTerms.length > 100) newErrors.paymentTerms = 'Up to 100 characters';
    if (notes.length > 300) newErrors.notes = 'Up to 300 characters';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const onSubmitOffer = async () => {
    if (posting || !validate()) return;

    try {
      setPosting(true);
      const data = await userFetch<{ note: string | null; id: number }>('/offers', token, {
        method: 'POST',
        body: JSON.stringify({
          offerType: offerType.toLowerCase(),
          polymer,
          productForm,
          grade,
          colour,
          state: stateName.trim(),
          city: city.trim(),
          quantity: quantity.trim(),
          unit,
          negotiable,
          price: negotiable ? '' : pricePerKg.trim(),
          deliveryTerms,
          paymentTerms: paymentTerms.trim(),
          qualityNotes: notes.trim(),
          validDays,
        }),
      });

      // Upload the photos one by one. The offer is already posted, so a failed photo does not lose it.
      let failedPhotos = 0;
      let photoError = '';
      for (const uri of photos) {
        try {
          await userUpload(`/offers/${data.id}/photos`, token, uri);
        } catch (e: any) {
          failedPhotos += 1;
          photoError = e?.message || 'Upload failed.';
        }
      }
      const photoNote =
        failedPhotos > 0 ? `\n\n${failedPhotos} photo(s) could not be uploaded: ${photoError}` : '';
      setPhotos([]);

      setQuantity('');
      setPricePerKg('');
      setNegotiable(false);
      setPaymentTerms('');
      setNotes('');
      setErrors({});

Alert.alert(
  'Offer Published',
  `${data.note ?? 'Your offer is now live.'}${photoNote}\n\nDo you want to post another offer?`,
  [
    { text: 'No', style: 'cancel', onPress: () => setMode('choose') },
    {
      text: 'Yes',
      onPress: () => scrollRef.current?.scrollTo({ y: 0, animated: true }),
    },
  ],
  { cancelable: false }
);
    } catch (err: any) {
      Alert.alert('Could Not Post', err.message || 'Please try again.');
    } finally {
      setPosting(false);
    }
  };

  if (loadingOptions) {
    return (
      <View style={[styles.flex, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  if (!options) {
    return (
      <View style={[styles.flex, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Text style={styles.errorText}>Could not load the form. Check your connection and reopen this tab.</Text>
      </View>
    );
  }

    if (mode === 'choose') {
    return (
      <View style={[styles.flex, { padding: 20, paddingTop: 56 }]}>
        <Text style={styles.title}>What do you want to post?</Text>
        <Text style={styles.subtitle}>Zero commission • Buyers and sellers connect directly</Text>

        <TouchableOpacity style={styles.chooseCard} onPress={() => setMode('plastic')}>
          <Text style={styles.chooseTitle}>♻️  Plastic Scrap</Text>
          <Text style={styles.chooseText}>Polymer, form, grade and colour details</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.chooseCard} onPress={() => setMode('other')}>
          <Text style={styles.chooseTitle}>📦  Other Product</Text>
          <Text style={styles.chooseText}>Iron, steel, copper, paper... any product</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (mode === 'other') {
    return <OtherPostForm options={options} onBack={() => setMode('choose')} />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
            behavior="padding"
    >
      <ScrollView ref={scrollRef} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => setMode('choose')}>
          <Text style={styles.backText}>← Change product type</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Post Scrap Offer</Text>
        <Text style={styles.subtitle}>
          Zero commission • Buyers and sellers connect directly
        </Text>

        {!options.isSubscriber && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>
              Free level: up to {options.offerLimit} active offers. Your name and number stay
              hidden on your offers until you subscribe.
            </Text>
          </View>
        )}

        {/* Offer Type */}
        <Text style={styles.label}>I want to</Text>
        <View style={styles.typeRow}>
          {OFFER_TYPES.map((type) => {
            const active = offerType === type;
            return (
              <TouchableOpacity
                key={type}
                style={[styles.typeBtn, active && styles.typeBtnActive]}
                onPress={() => setOfferType(type)}
              >
                <Text style={[styles.typeBtnText, active && styles.typeBtnTextActive]}>
                  {type === 'SELL' ? 'SELL Scrap' : 'BUY Scrap'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Polymer Type</Text>
        <Chips items={options.polymers} value={polymer} onSelect={setPolymer} />

        <Text style={styles.label}>Product Form</Text>
        <Chips items={options.productForms} value={productForm} onSelect={setProductForm} />

        <Text style={styles.label}>Grade</Text>
        <Chips items={options.grades} value={grade} onSelect={setGrade} />

        <Text style={styles.label}>Colour</Text>
        <Chips items={options.colours} value={colour} onSelect={setColour} />

        {/* Quantity */}
        <Text style={styles.label}>Quantity</Text>
        <TextInput
          style={[styles.input, errors.quantity && styles.inputError]}
          placeholder="e.g., 15"
          keyboardType="decimal-pad"
          value={quantity}
          onChangeText={(t) => setQuantity(cleanDecimal(t))}
        />
        {errors.quantity && <Text style={styles.errorText}>{errors.quantity}</Text>}
        <View style={{ marginTop: 8 }}>
          <Chips items={options.units} value={unit} onSelect={setUnit} />
        </View>

        {/* Rate per kg */}
        <Text style={styles.label}>Expected Rate (₹ / kg)</Text>
        <TextInput
          style={[
            styles.input,
            errors.pricePerKg && styles.inputError,
            negotiable && styles.inputDisabled,
          ]}
          placeholder="e.g., 78"
          keyboardType="decimal-pad"
          editable={!negotiable}
          value={negotiable ? '' : pricePerKg}
          onChangeText={(t) => setPricePerKg(cleanDecimal(t))}
        />
        {errors.pricePerKg && <Text style={styles.errorText}>{errors.pricePerKg}</Text>}
        <TouchableOpacity style={styles.checkRow} onPress={() => setNegotiable(!negotiable)}>
          <View style={[styles.checkbox, negotiable && styles.checkboxChecked]}>
            {negotiable && <Text style={styles.checkmark}>✓</Text>}
          </View>
          <Text style={styles.checkText}>Negotiable</Text>
        </TouchableOpacity>

        <Text style={styles.label}>Delivery Terms</Text>
        <Chips items={options.deliveryTerms} value={deliveryTerms} onSelect={setDeliveryTerms} />

        <Text style={styles.label}>Valid for (days)</Text>
        <Chips items={options.validDays} value={validDays} onSelect={setValidDays} />

        {/* City */}
        <Text style={styles.label}>City</Text>
        <TextInput
          style={[styles.input, errors.city && styles.inputError]}
          placeholder="e.g., Pune"
          autoCapitalize="words"
          value={city}
          onChangeText={setCity}
        />
        {errors.city && <Text style={styles.errorText}>{errors.city}</Text>}

        {/* State */}
        <Text style={styles.label}>State</Text>
        <TextInput
          style={[styles.input, errors.stateName && styles.inputError]}
          placeholder="e.g., Maharashtra"
          autoCapitalize="words"
          value={stateName}
          onChangeText={setStateName}
        />
        {errors.stateName && <Text style={styles.errorText}>{errors.stateName}</Text>}

        {/* Payment terms */}
        <Text style={styles.label}>Payment Terms (Optional)</Text>
        <TextInput
          style={[styles.input, errors.paymentTerms && styles.inputError]}
          placeholder="e.g., 50% advance"
          maxLength={100}
          value={paymentTerms}
          onChangeText={setPaymentTerms}
        />
        {errors.paymentTerms && <Text style={styles.errorText}>{errors.paymentTerms}</Text>}

        {/* Quality notes */}
        <Text style={styles.label}>Quality Notes (Optional)</Text>
        <TextInput
          style={[styles.input, styles.notesInput, errors.notes && styles.inputError]}
          placeholder="Moisture %, packaging details, loading support..."
          multiline
          numberOfLines={3}
          maxLength={300}
          value={notes}
          onChangeText={setNotes}
        />
        {errors.notes && <Text style={styles.errorText}>{errors.notes}</Text>}
        <Text style={styles.hint}>Do not type phone numbers or email addresses here.</Text>

             <PhotoPicker max={options.photosPerOffer ?? 0} photos={photos} onChange={setPhotos} />

        {/* Submit Button */}
        
        <TouchableOpacity
          style={[styles.submitBtn, posting && { opacity: 0.7 }]}
          disabled={posting}
          onPress={onSubmitOffer}
        >
          {posting ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.submitBtnText}>Publish Offer</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
    container: { flexGrow: 1, padding: 20, paddingTop: 48, paddingBottom: 120 },
  title: { fontSize: 24, fontWeight: '700', color: GREEN },
  subtitle: { fontSize: 13, color: '#666', marginTop: 4, marginBottom: 16 },
  infoBox: {
    backgroundColor: '#FFFBEB',
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
    borderRadius: 6,
    padding: 12,
    marginBottom: 6,
  },
  infoText: { fontSize: 13, color: '#78350F', lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '600', color: '#222', marginBottom: 6, marginTop: 14 },
  typeRow: { flexDirection: 'row', gap: 10 },
  typeBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#CCC',
    alignItems: 'center',
    backgroundColor: '#FFF',
  },
  typeBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  typeBtnText: { fontSize: 14, fontWeight: '700', color: '#444' },
  typeBtnTextActive: { color: '#FFF' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CCC',
    backgroundColor: '#FFF',
  },
  chipSelected: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13, fontWeight: '600', color: '#333' },
  chipTextSelected: { color: '#FFF' },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: '#111',
    backgroundColor: '#FFF',
  },
  inputDisabled: { backgroundColor: '#F3F4F6' },
  notesInput: { minHeight: 76, textAlignVertical: 'top' },
  inputError: { borderColor: '#D32F2F' },
  errorText: { color: '#D32F2F', fontSize: 12, marginTop: 4 },
  hint: { color: '#888', fontSize: 12, marginTop: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 10 },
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
  checkText: { fontSize: 14, color: '#333' },
  submitBtn: {
    backgroundColor: GREEN,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  submitBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
    backText: { fontSize: 14, color: GREEN, fontWeight: '600', marginBottom: 10 },
  chooseCard: {
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 12,
    padding: 18,
    marginTop: 14,
    backgroundColor: '#F0FAF4',
  },
  chooseTitle: { fontSize: 18, fontWeight: '700', color: GREEN },
  chooseText: { fontSize: 13, color: '#555', marginTop: 4 },
});