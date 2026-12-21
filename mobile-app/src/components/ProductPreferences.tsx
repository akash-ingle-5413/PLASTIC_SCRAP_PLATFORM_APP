import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useUser } from '../context/UserContext';
import { userFetch } from '../api/userApi';
import ProductPicker from './ProductPicker';

const GREEN = '#1B7F4B';

// Account card: the user changes the products they want to see
export default function ProductPreferences() {
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [options, setOptions] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const [opts, mine] = await Promise.all([
        userFetch<{ products: string[] }>('/product-options', token),
        userFetch<{ polymers: string[] }>('/preferences', token),
      ]);
      setOptions(opts.products);
      setSelected(mine.polymers);
    } catch {
      // keep the card usable if the network drops for a moment
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [token])
  );

  const save = async () => {
    try {
      setSaving(true);
      await userFetch('/preferences', token, {
        method: 'PUT',
        body: JSON.stringify({ polymers: selected }),
      });
      Alert.alert(
        'Saved',
        selected.length > 0
          ? 'Home, Rates and Offers now show only your products.'
          : 'No product selected, so you will see all products.'
      );
    } catch (err: any) {
      Alert.alert('Could not save', err?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>My Product Preferences</Text>
      <Text style={styles.desc}>
        Choose the products you are interested in. Home, Rates and Offers will show only these.
        Select nothing to see all products.
      </Text>

      {loading ? (
        <ActivityIndicator color={GREEN} style={{ marginVertical: 12 }} />
      ) : (
        <>
          <ProductPicker options={options} selected={selected} onChange={setSelected} />
          <TouchableOpacity
            style={[styles.btn, saving && { opacity: 0.7 }]}
            disabled={saving}
            onPress={save}
          >
            {saving ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.btnText}>Save Preferences</Text>
            )}
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#111827' },
  desc: { fontSize: 13, color: '#6B7280', marginTop: 4, marginBottom: 8 },
  btn: {
    backgroundColor: GREEN,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  btnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
});