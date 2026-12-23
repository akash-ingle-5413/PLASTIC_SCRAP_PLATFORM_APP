import { useRef, useState, type ComponentRef } from 'react';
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
import { useUser } from '../context/UserContext';
import { userFetch, userUpload } from '../api/userApi';
import PhotoPicker from './PhotoPicker';

const GREEN = '#1B7F4B';

type Props = {
 options: { units: string[]; deliveryTerms: string[]; validDays: number[]; photosPerOffer?: number };
  onBack: () => void;
  // used later for editing a post
  editId?: number;
  onSaved?: () => void;
  initial?: Partial<{
    offerType: 'SELL' | 'BUY';
    productName: string;
    productType: string;
    quantity: string;
    unit: string;
    price: string;
    negotiable: boolean;
    deliveryTerms: string;
    city: string;
    state: string;
    paymentTerms: string;
    notes: string;
  }>;
};


type Errors = Partial<Record<'productName' | 'quantity' | 'price' | 'city' | 'state', string>>;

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

export default function OtherPostForm({ options, onBack, editId, initial, onSaved }: Props) {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [offerType, setOfferType] = useState<'SELL' | 'BUY'>(initial?.offerType ?? 'SELL');
  const [productName, setProductName] = useState(initial?.productName ?? '');
  const [productType, setProductType] = useState(initial?.productType ?? '');
  const [quantity, setQuantity] = useState(initial?.quantity ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? options.units[0]);
  const [price, setPrice] = useState(initial?.price ?? '');
  const [negotiable, setNegotiable] = useState(initial?.negotiable ?? false);
  const [deliveryTerms, setDeliveryTerms] = useState(initial?.deliveryTerms ?? options.deliveryTerms[0]);
  const [validDays, setValidDays] = useState<number>(options.validDays[0]);
  const [city, setCity] = useState(initial?.city ?? currentUser?.city ?? '');
  const [stateName, setStateName] = useState(initial?.state ?? currentUser?.state ?? '');
  const [paymentTerms, setPaymentTerms] = useState(initial?.paymentTerms ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [posting, setPosting] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const validate = () => {
    const e: Errors = {};
    if (productName.trim().length < 3) e.productName = 'Enter the product name (3 to 60 letters)';
    if (!quantity.trim() || Number(quantity) <= 0) e.quantity = 'Enter a quantity more than 0';
    if (!negotiable && (!price.trim() || Number(price) <= 0)) {
      e.price = 'Enter a rate, or tick Negotiable';
    }
    if (!city.trim()) e.city = 'City is required';
    if (!stateName.trim()) e.state = 'State is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async () => {
    if (posting || !validate()) return;
    try {
      setPosting(true);
      const data: any = await userFetch(
        editId ? `/offers/${editId}` : '/offers/other',
        token,
        {
          method: editId ? 'PUT' : 'POST',
          body: JSON.stringify({
            offerType: offerType.toLowerCase(),
            productName: productName.trim(),
            productType: productType.trim(),
            state: stateName.trim(),
            city: city.trim(),
            quantity: quantity.trim(),
            unit,
            negotiable,
            price: negotiable ? '' : price.trim(),
            deliveryTerms,
            paymentTerms: paymentTerms.trim(),
            qualityNotes: notes.trim(),
            validDays,
          }),
        }
      );
            if (data?.error) throw new Error(data.error);

      // Upload the photos one by one (new posts only). A failed photo does not lose the offer.
      let failedPhotos = 0;
      let photoError = '';
      if (!editId) {
        for (const uri of photos) {
          try {
            await userUpload(`/offers/${data.id}/photos`, token, uri);
          } catch (e: any) {
            failedPhotos += 1;
            photoError = e?.message || 'Upload failed.';
          }
        }
      }
      const photoNote =
        failedPhotos > 0 ? `\n\n${failedPhotos} photo(s) could not be uploaded: ${photoError}` : '';
      if (editId) {
  Alert.alert('Offer Updated', 'Your changes are live.');
  onSaved?.();
  onBack();
  return;
}

setPhotos([]);
setProductName('');
setProductType('');
setQuantity('');
setPrice('');
setNegotiable(false);
setPaymentTerms('');
setNotes('');
setErrors({});

Alert.alert(
  'Offer Published',
  (data?.note ?? 'Your offer is now live.') + photoNote + '\n\nDo you want to post another offer?',
  [
    { text: 'No', style: 'cancel', onPress: onBack },
    {
      text: 'Yes',
      onPress: () => scrollRef.current?.scrollTo({ y: 0, animated: true }),
    },
  ],
  { cancelable: false }
);
    } catch (err: any) {
      Alert.alert('Could Not Save', err.message || 'Please try again.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
            behavior="padding"
    >
     <ScrollView ref={scrollRef} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.backText}>{editId ? '← Close' : '← Change product type'}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{editId ? 'Edit Offer' : 'Post Other Product'}</Text>
        <Text style={styles.subtitle}>Iron, steel, copper, paper... any product</Text>

        <Text style={styles.label}>I want to</Text>
        <View style={styles.typeRow}>
          {(['SELL', 'BUY'] as const).map((t) => {
            const active = offerType === t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.typeBtn, active && styles.typeBtnActive]}
                onPress={() => setOfferType(t)}
              >
                <Text style={[styles.typeBtnText, active && styles.typeBtnTextActive]}>
                  {t === 'SELL' ? 'SELL' : 'BUY'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Product Name</Text>
        <TextInput
          style={[styles.input, errors.productName && styles.inputError]}
          placeholder="e.g., Iron scrap"
          maxLength={60}
          value={productName}
          onChangeText={setProductName}
        />
        {errors.productName && <Text style={styles.errorText}>{errors.productName}</Text>}

        <Text style={styles.label}>Type / Details (Optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Heavy melting, 6mm thick"
          maxLength={60}
          value={productType}
          onChangeText={setProductType}
        />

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

        <Text style={styles.label}>Expected Rate (₹ / {unit})</Text>
        <TextInput
          style={[styles.input, errors.price && styles.inputError, negotiable && styles.inputDisabled]}
          placeholder="e.g., 45"
          keyboardType="decimal-pad"
          editable={!negotiable}
          value={negotiable ? '' : price}
          onChangeText={(t) => setPrice(cleanDecimal(t))}
        />
        {errors.price && <Text style={styles.errorText}>{errors.price}</Text>}
        <TouchableOpacity style={styles.checkRow} onPress={() => setNegotiable(!negotiable)}>
          <View style={[styles.checkbox, negotiable && styles.checkboxChecked]}>
            {negotiable && <Text style={styles.checkmark}>✓</Text>}
          </View>
          <Text style={styles.checkText}>Negotiable</Text>
        </TouchableOpacity>

        <Text style={styles.label}>Delivery Terms</Text>
        <Chips items={options.deliveryTerms} value={deliveryTerms} onSelect={setDeliveryTerms} />

        {!editId && (
          <>
            <Text style={styles.label}>Valid for (days)</Text>
            <Chips items={options.validDays} value={validDays} onSelect={setValidDays} />
          </>
        )}

        <Text style={styles.label}>City</Text>
        <TextInput
          style={[styles.input, errors.city && styles.inputError]}
          placeholder="e.g., Pune"
          autoCapitalize="words"
          value={city}
          onChangeText={setCity}
        />
        {errors.city && <Text style={styles.errorText}>{errors.city}</Text>}

        <Text style={styles.label}>State</Text>
        <TextInput
          style={[styles.input, errors.state && styles.inputError]}
          placeholder="e.g., Maharashtra"
          autoCapitalize="words"
          value={stateName}
          onChangeText={setStateName}
        />
        {errors.state && <Text style={styles.errorText}>{errors.state}</Text>}

        <Text style={styles.label}>Payment Terms (Optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., 50% advance"
          maxLength={100}
          value={paymentTerms}
          onChangeText={setPaymentTerms}
        />

        <Text style={styles.label}>Notes (Optional)</Text>
        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Quality, packaging, loading details..."
          multiline
          numberOfLines={3}
          maxLength={300}
          value={notes}
          onChangeText={setNotes}
        />
                <Text style={styles.hint}>Do not type phone numbers or email addresses here.</Text>

        {!editId && (
          <PhotoPicker max={options.photosPerOffer ?? 0} photos={photos} onChange={setPhotos} />
        )}

        <TouchableOpacity
          style={[styles.submitBtn, posting && { opacity: 0.7 }]}
          disabled={posting}
          onPress={onSubmit}
        >
          {posting ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={styles.submitBtnText}>{editId ? 'Save Changes' : 'Publish Offer'}</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
    container: { flexGrow: 1, padding: 20, paddingTop: 48, paddingBottom: 120 },
  backText: { fontSize: 14, color: GREEN, fontWeight: '600', marginBottom: 10 },
  title: { fontSize: 24, fontWeight: '700', color: GREEN },
  subtitle: { fontSize: 13, color: '#666', marginTop: 4, marginBottom: 16 },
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
});