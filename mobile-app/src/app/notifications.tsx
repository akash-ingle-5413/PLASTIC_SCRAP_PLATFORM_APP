import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUser } from '../context/UserContext';
import { userFetch } from '../api/userApi';
import { timeAgo } from '../utils/format';

type Notice = {
  id: number;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [items, setItems] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const data = await userFetch<{ notifications: Notice[] }>('/notifications', token);
      setItems(data.notifications);
      // Unread ones stay bold on this visit, then are marked read
      if (data.notifications.some((n) => !n.read)) {
        userFetch('/notifications/read-all', token, { method: 'POST' }).catch(() => {});
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [token])
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={{ width: 50 }} />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => String(n.id)}
          contentContainerStyle={{ padding: 16 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
            />
          }
          ListEmptyComponent={<Text style={styles.empty}>No notifications yet.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, !item.read && styles.cardUnread]}
              onPress={() => item.type === 'rates' && router.push('/rates')}
              activeOpacity={0.8}
            >
              <Ionicons
                name={item.type === 'rates' ? 'trending-up-outline' : 'notifications-outline'}
                size={22}
                color={GREEN}
              />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.title, !item.read && styles.bold]}>{item.title}</Text>
                <Text style={[styles.body, !item.read && styles.bold]}>{item.body}</Text>
                <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E3E8E5',
  },
  back: { color: GREEN, fontSize: 16, fontWeight: '600', width: 50 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: GREEN },
  empty: { textAlign: 'center', color: '#666', marginTop: 40 },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardUnread: { borderColor: GREEN, backgroundColor: '#F0FDF4' },
  title: { fontSize: 15, color: '#222' },
  body: { fontSize: 13, color: '#555', marginTop: 3, lineHeight: 18 },
  bold: { fontWeight: '700' },
  time: { fontSize: 11, color: '#888', marginTop: 6 },
});