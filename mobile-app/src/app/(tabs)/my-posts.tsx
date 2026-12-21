import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUser } from '../../context/UserContext';
import { userFetch } from '../../api/userApi';
import { priceText, qtyText, timeAgo } from '../../utils/format';
import OtherPostForm from '../../components/OtherPostForm';

type PostStatus = 'active' | 'expired' | 'removed' | 'under_review';

type MyOffer = {
  id: number;
  category: 'plastic' | 'other';
productName: string | null;
productType: string | null;
deliveryTerms: string;
paymentTerms: string | null;
qualityNotes: string | null;
priceForEdit: number | null;
  offerType: 'sell' | 'buy';
  polymer: string;
  productForm: string;
  grade: string;
  colour: string;
  quantity: number;
  unit: string;
  pricePerKg: number | null;
  negotiable: boolean;
  city: string;
  state: string;
  postedAt: string;
  status: PostStatus;
  views: number;
  contactTaps: number;
};

const otherPrice = (price: number | null, negotiable: boolean, unit: string) =>
  negotiable ? 'Negotiable' : price === null ? '₹ ***' : `₹${price} / ${unit}`;

const STATUS_LABEL: Record<PostStatus, string> = {
  active: 'ACTIVE',
  expired: 'EXPIRED',
  removed: 'REMOVED',
  under_review: 'UNDER REVIEW',
};

export default function MyPostsScreen() {
  const router = useRouter();
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [posts, setPosts] = useState<MyOffer[]>([]);
  const [isSubscriber, setIsSubscriber] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'ALL' | PostStatus>('ALL');
  const [editing, setEditing] = useState<MyOffer | null>(null);
  const [editOptions, setEditOptions] = useState<any>(null);

  const load = async () => {
    try {
      const data = await userFetch<{ offers: MyOffer[]; isSubscriber: boolean }>('/my-offers', token);
      setPosts(data.offers);
      setIsSubscriber(data.isSubscriber);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load your offers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Reload every time this tab is opened
  useFocusEffect(
    useCallback(() => {
      load();
    }, [token])
  );

  const visiblePosts = posts.filter((item) => filter === 'ALL' || item.status === filter);

  const renew = async (post: MyOffer, days: number) => {
    try {
      await userFetch(`/offers/${post.id}/renew`, token, {
        method: 'POST',
        body: JSON.stringify({ validDays: days }),
      });
      load();
    } catch (err: any) {
      Alert.alert('Could Not Renew', err.message || 'Please try again.');
    }
  };

  const askRenew = (post: MyOffer) => {
    Alert.alert('Renew Offer', 'How long should the offer stay valid?', [
      { text: 'Cancel', style: 'cancel' },
      { text: '7 days', onPress: () => renew(post, 7) },
      { text: '30 days', onPress: () => renew(post, 30) },
    ]);
  };

  const openEdit = async (post: MyOffer) => {
  try {
    const opts = await userFetch<any>('/offers/options', token);
    setEditOptions(opts);
    setEditing(post);
  } catch (err: any) {
    Alert.alert('Error', err.message || 'Could not open the editor.');
  }
};

const confirmDelete = (post: MyOffer) => {
  const name =
    post.category === 'other' ? post.productName : `${post.polymer} (${post.grade})`;
  Alert.alert(
    'Delete Offer',
    `Delete your ${post.offerType.toUpperCase()} offer for ${name}? This cannot be undone.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const d: any = await userFetch(`/offers/${post.id}`, token, { method: 'DELETE' });
            if (d?.error) throw new Error(d.error);
            load();
          } catch (err: any) {
            Alert.alert('Could Not Delete', err.message || 'Please try again.');
          }
        },
      },
    ]
  );
};

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>My Posts</Text>
          <Text style={styles.subtitle}>Manage your buy & sell posts</Text>
        </View>
        <TouchableOpacity style={styles.newBtn} onPress={() => router.push('/(tabs)/post')}>
          <Ionicons name="add" size={18} color="#FFF" />
          <Text style={styles.newBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {(['ALL', 'active', 'expired', 'removed'] as const).map((tab) => {
          const active = filter === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(tab)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {tab === 'ALL'
                  ? `All (${posts.length})`
                  : tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Posts List */}
      {loading ? (
        <View style={styles.emptyBox}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
            />
          }
        >
          {visiblePosts.length === 0 ? (
            <View style={styles.emptyBox}>
             <Text style={styles.emptyTitle}>No posts in this view</Text>
              <Text style={styles.emptySub}>
                Tap "+ New" above to post a Buy or Sell plastic scrap offer.
              </Text>
            </View>
          ) : (
            visiblePosts.map((post) => {
              const isActive = post.status === 'active';
              const isExpired = post.status === 'expired';
              const isRemoved = post.status === 'removed';
              return (
                <View key={post.id} style={styles.card}>
                  <View style={styles.topRow}>
                    <View style={styles.badgeGroup}>
                      <View
                        style={[
                          styles.typeBadge,
                          post.offerType === 'sell' ? styles.sellBadge : styles.buyBadge,
                        ]}
                      >
                        <Text
                          style={[
                            styles.typeText,
                            post.offerType === 'sell' ? styles.sellText : styles.buyText,
                          ]}
                        >
                          {post.offerType.toUpperCase()}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          isActive ? styles.activeBadge : styles.closedBadge,
                        ]}
                      >
                        <Text
                          style={[styles.statusText, isActive ? styles.activeText : styles.closedText]}
                        >
                          {STATUS_LABEL[post.status]}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.dateText}>{timeAgo(post.postedAt)}</Text>
                  </View>

                  <View style={styles.mainRow}>
                    <View style={styles.mainLeft}>
                    <Text style={styles.polymer}>
  {post.category === 'other' ? post.productName : `${post.polymer} ${post.productForm}`}
</Text>
<Text style={styles.grade}>
  {post.category === 'other'
    ? post.productType || 'Other product'
    : `${post.grade} • ${post.colour}`}
</Text>
                    </View>
                    <View style={styles.mainRight}>
                      <Text style={styles.price}>
  {post.category === 'other'
    ? otherPrice(post.pricePerKg, post.negotiable, post.unit)
    : priceText(post.pricePerKg, post.negotiable)}
</Text>
                      <Text style={styles.qty}>Qty: {qtyText(post.quantity, post.unit)}</Text>
                    </View>
                  </View>

                  <Text style={styles.location}>
                    {post.city}, {post.state}
                  </Text>
                  <Text style={styles.location}>
                    {post.views} views • {post.contactTaps} contact taps
                  </Text>
                  {!isSubscriber && (
                    <Text style={styles.hiddenNote}>
                      Name and number hidden. Subscribe to show them.
                    </Text>
                  )}

                  {!isRemoved && (
                    <View style={styles.actionRow}>
                      {isExpired && (
                        <TouchableOpacity style={styles.toggleBtn} onPress={() => askRenew(post)}>
                          <Ionicons name="refresh-outline" size={16} color={GREEN} />
                          <Text style={styles.toggleBtnText}>Renew</Text>
                        </TouchableOpacity>
                      )}

                      {post.category === 'other' && (
  <TouchableOpacity style={styles.toggleBtn} onPress={() => openEdit(post)}>
    <Ionicons name="create-outline" size={16} color={GREEN} />
    <Text style={styles.toggleBtnText}>Edit</Text>
  </TouchableOpacity>
)}

                      <TouchableOpacity style={styles.deleteBtn} onPress={() => confirmDelete(post)}>
                        <Ionicons name="trash-outline" size={16} color="#D32F2F" />
                        <Text style={styles.deleteBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
      <Modal visible={!!editing} animationType="slide" onRequestClose={() => setEditing(null)}>
  {editing && editOptions && (
    <OtherPostForm
      options={editOptions}
      editId={editing.id}
      onBack={() => setEditing(null)}
      onSaved={load}
      initial={{
        offerType: editing.offerType.toUpperCase() as 'SELL' | 'BUY',
        productName: editing.productName ?? '',
        productType: editing.productType ?? '',
        quantity: String(editing.quantity),
        unit: editing.unit,
        price: editing.priceForEdit === null ? '' : String(editing.priceForEdit),
        negotiable: editing.negotiable,
        deliveryTerms: editing.deliveryTerms,
        city: editing.city,
        state: editing.state,
        paymentTerms: editing.paymentTerms ?? '',
        notes: editing.qualityNotes ?? '',
      }}
    />
  )}
</Modal>
    </View>
  );
}

const GREEN = '#1B7F4B';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F8F7', paddingTop: 48 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  title: { fontSize: 22, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 12, color: '#666', marginTop: 2 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: GREEN,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  newBtnText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#CCC',
  },
  filterChipActive: { backgroundColor: GREEN, borderColor: GREEN },
  filterText: { fontSize: 13, fontWeight: '600', color: '#444' },
  filterTextActive: { color: '#FFF' },
  listContainer: { padding: 18, paddingTop: 6, paddingBottom: 30 },
  emptyBox: { alignItems: 'center', marginTop: 48, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#333' },
  emptySub: { fontSize: 13, color: '#666', textAlign: 'center', marginTop: 6 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgeGroup: { flexDirection: 'row', gap: 6 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  sellBadge: { backgroundColor: '#DCFCE7' },
  buyBadge: { backgroundColor: '#DBEAFE' },
  typeText: { fontSize: 11, fontWeight: '700' },
  sellText: { color: '#166534' },
  buyText: { color: '#1E40AF' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  activeBadge: { backgroundColor: '#E8F5E9' },
  closedBadge: { backgroundColor: '#F3F4F6' },
  statusText: { fontSize: 11, fontWeight: '700' },
  activeText: { color: GREEN },
  closedText: { color: '#6B7280' },
  dateText: { fontSize: 12, color: '#888' },
  mainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  mainLeft: { flex: 1, paddingRight: 8 },
  polymer: { fontSize: 17, fontWeight: '700', color: '#111' },
  grade: { fontSize: 13, color: '#555', marginTop: 2 },
  mainRight: { alignItems: 'flex-end' },
  price: { fontSize: 16, fontWeight: '700', color: GREEN },
  qty: { fontSize: 12, color: '#555', marginTop: 2 },
  location: { fontSize: 12, color: '#666', marginTop: 8 },
  hiddenNote: { fontSize: 12, color: '#B45309', marginTop: 8 },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: GREEN,
    backgroundColor: '#F0FDF4',
  },
  toggleBtnText: { color: GREEN, fontSize: 13, fontWeight: '700' },
  deleteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  deleteBtnText: { color: '#D32F2F', fontSize: 13, fontWeight: '700' },
});