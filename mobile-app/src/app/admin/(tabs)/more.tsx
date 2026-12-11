import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAdmin } from '../../../context/AdminContext';

export default function MoreScreen() {
  const router = useRouter();
  const { admin, logout } = useAdmin();

  return (
    <View style={styles.screen}>
      <Text style={styles.name}>{admin?.name}</Text>
      <Text style={styles.email}>{admin?.email}</Text>

      <TouchableOpacity style={styles.button} onPress={() => router.push('/admin/plans' as any)}>
        <Text style={styles.buttonText}>Plans</Text>
      </TouchableOpacity>

            <TouchableOpacity style={styles.button} onPress={() => router.push('/admin/banners' as any)}>
        <Text style={styles.buttonText}>Ads</Text>
      </TouchableOpacity>

            <TouchableOpacity style={styles.button} onPress={() => router.push('/admin/news' as any)}>
        <Text style={styles.buttonText}>News</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.button} onPress={() => router.push('/admin/complaints' as any)}>
  <Text style={styles.buttonText}>Complaints</Text>
</TouchableOpacity>

      <TouchableOpacity style={styles.button} onPress={() => router.push('/admin/rates')}>
        <Text style={styles.buttonText}>Daily Rates</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.button} onPress={logout}>
        <Text style={styles.buttonText}>Logout</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  name: { fontSize: 20, fontWeight: '700', color: '#1B7F4B' },
  email: { fontSize: 14, color: '#666', marginTop: 4 },
  button: {
    backgroundColor: '#1B7F4B',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
    marginTop: 16,
  },
  buttonText: { color: '#FFF', fontWeight: '700' },
});