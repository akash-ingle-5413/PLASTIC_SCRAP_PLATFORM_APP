// import { useState } from 'react';
// import {
//   Alert,
//   Linking,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from 'react-native';
// import { Ionicons } from '@expo/vector-icons';
// import { useUser } from '../../context/UserContext';

// type OfferType = 'SELL' | 'BUY';

// type ScrapOffer = {
//   id: string;
//   type: OfferType;
//   material: string;
//   grade: string;
//   quantity: string;
//   price: string;
//   city: string;
//   state: string;
//   firmName: string;
//   contactName: string;
//   phone: string;
//   verified: boolean;
//   postedAgo: string;
// };

// const SAMPLE_OFFERS: ScrapOffer[] = [
//   {
//     id: '1',
//     type: 'SELL',
//     material: 'PP Raffia',
//     grade: 'Natural Washed Flakes',
//     quantity: '15 Tons',
//     price: '₹76 / kg',
//     city: 'Pune',
//     state: 'Maharashtra',
//     firmName: 'Sahyadri Polymers Pvt Ltd',
//     contactName: 'Rajesh Patil',
//     phone: '9822012345',
//     verified: true,
//     postedAgo: '2h ago',
//   },
//   {
//     id: '2',
//     type: 'BUY',
//     material: 'HDPE Drums',
//     grade: 'Blue Regrind',
//     quantity: '25 Tons',
//     price: '₹82 / kg',
//     city: 'Ahmedabad',
//     state: 'Gujarat',
//     firmName: 'Shreeji Recyclers',
//     contactName: 'Mehul Shah',
//     phone: '9825098765',
//     verified: true,
//     postedAgo: '4h ago',
//   },
//   {
//     id: '3',
//     type: 'SELL',
//     material: 'PET Bottles',
//     grade: 'Baled Mixed Color',
//     quantity: '10 Tons',
//     price: '₹44 / kg',
//     city: 'Nashik',
//     state: 'Maharashtra',
//     firmName: 'GreenCycle Traders',
//     contactName: 'Amit Deshmukh',
//     phone: '9765011223',
//     verified: false,
//     postedAgo: '1d ago',
//   },
//   {
//     id: '4',
//     type: 'BUY',
//     material: 'LDPE Film',
//     grade: 'Clear Industrial Roll Scrap',
//     quantity: '8 Tons',
//     price: '₹87 / kg',
//     city: 'Surat',
//     state: 'Gujarat',
//     firmName: 'Narmada Plast Industries',
//     contactName: 'Kiran Patel',
//     phone: '9879044556',
//     verified: true,
//     postedAgo: '1d ago',
//   },
// ];

// export default function OffersScreen() {
//   const [searchQuery, setSearchQuery] = useState('');
//   const [filterType, setFilterType] = useState<'ALL' | OfferType>('ALL');
//   const { isSubscriber, setIsSubscriber } = useUser();

//   const filteredOffers = SAMPLE_OFFERS.filter((offer) => {
//     const matchesType = filterType === 'ALL' || offer.type === filterType;
//     const q = searchQuery.trim().toLowerCase();
//     const matchesSearch =
//       q.length === 0 ||
//       offer.material.toLowerCase().includes(q) ||
//       offer.grade.toLowerCase().includes(q) ||
//       offer.city.toLowerCase().includes(q) ||
//       offer.state.toLowerCase().includes(q);
//     return matchesType && matchesSearch;
//   });

//   const handleCall = (phone: string) => {
//     Linking.openURL(`tel:${phone}`).catch(() =>
//       Alert.alert('Error', 'Unable to open the phone dialer on this device.')
//     );
//   };

//   const handleWhatsApp = (offer: ScrapOffer) => {
//     const message = encodeURIComponent(
//       `Hello ${offer.contactName}, I saw your ${offer.type} offer for ${offer.material} (${offer.quantity}) on Plastic Scrap Platform.`
//     );
//     Linking.openURL(`https://wa.me/91${offer.phone}?text=${message}`).catch(() =>
//       Alert.alert('Error', 'Unable to open WhatsApp on this device.')
//     );
//   };

//   return (
//     <View style={styles.screen}>
//       {/* Header */}
//       <View style={styles.header}>
//         <Text style={styles.title}>Scrap Offers</Text>
//         {isSubscriber ? (
//           <View style={styles.proPill}>
//             <Ionicons name="star" size={12} color="#78350F" />
//             <Text style={styles.proPillText}>PRO UNLOCKED</Text>
//           </View>
//         ) : (
//           <TouchableOpacity
//             style={styles.freePill}
//             onPress={() => setIsSubscriber(true)}
//           >
//             <Text style={styles.freePillText}>Free Plan • Unlock Pro</Text>
//           </TouchableOpacity>
//         )}
//       </View>

//       {/* Search Bar */}
//       <View style={styles.searchBox}>
//         <Ionicons name="search" size={18} color="#777" />
//         <TextInput
//           style={styles.searchInput}
//           placeholder="Search PP, HDPE, PET, Pune, Gujarat..."
//           value={searchQuery}
//           onChangeText={setSearchQuery}
//         />
//         {searchQuery.length > 0 && (
//           <TouchableOpacity onPress={() => setSearchQuery('')}>
//             <Ionicons name="close-circle" size={18} color="#999" />
//           </TouchableOpacity>
//         )}
//       </View>

//       {/* Filter Tabs: All / Sell / Buy */}
//       <View style={styles.filterRow}>
//         {(['ALL', 'SELL', 'BUY'] as const).map((tab) => {
//           const active = filterType === tab;
//           return (
//             <TouchableOpacity
//               key={tab}
//               style={[styles.filterChip, active && styles.filterChipActive]}
//               onPress={() => setFilterType(tab)}
//             >
//               <Text style={[styles.filterText, active && styles.filterTextActive]}>
//                 {tab === 'ALL' ? 'All Offers' : tab === 'SELL' ? 'For Sale' : 'Wanted (Buy)'}
//               </Text>
//             </TouchableOpacity>
//           );
//         })}
//       </View>

//       {/* Offers List */}
//       <ScrollView contentContainerStyle={styles.listContainer}>
//         {filteredOffers.length === 0 ? (
//           <View style={styles.emptyBox}>
//             <Text style={styles.emptyText}>No matching offers found.</Text>
//           </View>
//         ) : (
//           filteredOffers.map((offer) => (
//             <View key={offer.id} style={styles.card}>
//               <View style={styles.cardTopRow}>
//                 <View
//                   style={[
//                     styles.typeBadge,
//                     offer.type === 'SELL' ? styles.sellBadge : styles.buyBadge,
//                   ]}
//                 >
//                   <Text
//                     style={[
//                       styles.typeBadgeText,
//                       offer.type === 'SELL' ? styles.sellText : styles.buyText,
//                     ]}
//                   >
//                     {offer.type}
//                   </Text>
//                 </View>
//                 <Text style={styles.postedAgo}>{offer.postedAgo}</Text>
//               </View>

//               <View style={styles.mainRow}>
//                 <View style={styles.mainLeft}>
//                   <Text style={styles.material}>{offer.material}</Text>
//                   <Text style={styles.grade}>{offer.grade}</Text>
//                 </View>
//                 <View style={styles.mainRight}>
//                   <Text style={styles.price}>{offer.price}</Text>
//                   <Text style={styles.qty}>Qty: {offer.quantity}</Text>
//                 </View>
//               </View>

//               <View style={styles.metaRow}>
//                 <Ionicons name="location-outline" size={14} color="#666" />
//                 <Text style={styles.metaText}>
//                   {offer.city}, {offer.state}
//                 </Text>
//               </View>

//               {/* Seller / Buyer Details */}
//               <View style={styles.sellerBox}>
//                 <View style={styles.sellerInfo}>
//                   <Text style={styles.firmName}>
//                     {isSubscriber ? offer.firmName : '•••••••••••• Pvt Ltd'}
//                   </Text>
//                   {offer.verified && (
//                     <View style={styles.verifiedTag}>
//                       <Ionicons name="checkmark-circle" size={14} color={GREEN} />
//                       <Text style={styles.verifiedText}>Verified</Text>
//                     </View>
//                   )}
//                 </View>
//                 <Text style={styles.contactSub}>
//                   {isSubscriber
//                     ? `${offer.contactName} • +91 ${offer.phone}`
//                     : 'Contact name & mobile hidden on Free plan'}
//                 </Text>
//               </View>

//               {isSubscriber ? (
//                 <View style={styles.actionRow}>
//                   <TouchableOpacity
//                     style={styles.callBtn}
//                     onPress={() => handleCall(offer.phone)}
//                   >
//                     <Ionicons name="call" size={16} color="#FFF" />
//                     <Text style={styles.actionBtnText}>Call</Text>
//                   </TouchableOpacity>

//                   <TouchableOpacity
//                     style={styles.whatsappBtn}
//                     onPress={() => handleWhatsApp(offer)}
//                   >
//                     <Ionicons name="logo-whatsapp" size={16} color="#FFF" />
//                     <Text style={styles.actionBtnText}>WhatsApp</Text>
//                   </TouchableOpacity>
//                 </View>
//               ) : (
//                 <TouchableOpacity
//                   style={styles.unlockBtn}
//                   onPress={() =>
//                     Alert.alert(
//                       'Pro Subscriber Only',
//                       'Upgrade to Pro to unlock firm names, phone numbers, and direct Call/WhatsApp buttons.',
//                       [
//                         { text: 'Preview Pro Now', onPress: () => setIsSubscriber(true) },
//                         { text: 'Cancel', style: 'cancel' },
//                       ]
//                     )
//                   }
//                 >
//                   <Ionicons name="lock-closed" size={14} color="#B45309" />
//                   <Text style={styles.unlockBtnText}>
//                     Unlock Contact Details (Pro Only)
//                   </Text>
//                 </TouchableOpacity>
//               )}
//             </View>
//           ))
//         )}
//       </ScrollView>
//     </View>
//   );
// }

// const GREEN = '#1B7F4B';

// const styles = StyleSheet.create({
//   screen: { flex: 1, backgroundColor: '#F6F8F7', paddingTop: 48 },
//   header: {
//     flexDirection: 'row',
//     justifyContent: 'space-between',
//     alignItems: 'center',
//     paddingHorizontal: 18,
//     marginBottom: 12,
//   },
//   title: { fontSize: 22, fontWeight: '700', color: '#111' },
//   proPill: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     gap: 4,
//     backgroundColor: '#FDE68A',
//     borderWidth: 1,
//     borderColor: '#F59E0B',
//     paddingHorizontal: 10,
//     paddingVertical: 5,
//     borderRadius: 16,
//   },
//   proPillText: { fontSize: 11, fontWeight: '800', color: '#78350F' },
//   freePill: {
//     backgroundColor: '#FEF3C7',
//     borderWidth: 1,
//     borderColor: '#FDE68A',
//     paddingHorizontal: 10,
//     paddingVertical: 5,
//     borderRadius: 16,
//   },
//   freePillText: { fontSize: 11, fontWeight: '700', color: '#92400E' },
//   searchBox: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     backgroundColor: '#FFF',
//     marginHorizontal: 18,
//     paddingHorizontal: 12,
//     borderRadius: 8,
//     borderWidth: 1,
//     borderColor: '#DDD',
//     height: 44,
//   },
//   searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: '#111' },
//   filterRow: {
//     flexDirection: 'row',
//     gap: 8,
//     paddingHorizontal: 18,
//     marginTop: 12,
//     marginBottom: 10,
//   },
//   filterChip: {
//     paddingHorizontal: 14,
//     paddingVertical: 7,
//     borderRadius: 20,
//     backgroundColor: '#FFF',
//     borderWidth: 1,
//     borderColor: '#CCC',
//   },
//   filterChipActive: { backgroundColor: GREEN, borderColor: GREEN },
//   filterText: { fontSize: 13, fontWeight: '600', color: '#444' },
//   filterTextActive: { color: '#FFF' },
//   listContainer: { padding: 18, paddingTop: 6, paddingBottom: 30 },
//   emptyBox: { alignItems: 'center', marginTop: 40 },
//   emptyText: { color: '#666', fontSize: 15 },
//   card: {
//     backgroundColor: '#FFF',
//     borderRadius: 12,
//     padding: 15,
//     marginBottom: 14,
//     borderWidth: 1,
//     borderColor: '#E5E7EB',
//   },
//   cardTopRow: {
//     flexDirection: 'row',
//     justifyContent: 'space-between',
//     alignItems: 'center',
//     marginBottom: 8,
//   },
//   typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
//   sellBadge: { backgroundColor: '#DCFCE7' },
//   buyBadge: { backgroundColor: '#DBEAFE' },
//   typeBadgeText: { fontSize: 11, fontWeight: '700' },
//   sellText: { color: '#166534' },
//   buyText: { color: '#1E40AF' },
//   postedAgo: { fontSize: 12, color: '#888' },
//   mainRow: {
//     flexDirection: 'row',
//     justifyContent: 'space-between',
//     alignItems: 'flex-start',
//   },
//   mainLeft: { flex: 1, paddingRight: 8 },
//   material: { fontSize: 17, fontWeight: '700', color: '#111' },
//   grade: { fontSize: 13, color: '#555', marginTop: 2 },
//   mainRight: { alignItems: 'flex-end' },
//   price: { fontSize: 16, fontWeight: '700', color: GREEN },
//   qty: { fontSize: 12, color: '#555', marginTop: 2 },
//   metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
//   metaText: { fontSize: 12, color: '#666' },
//   sellerBox: {
//     backgroundColor: '#F9FAFB',
//     borderRadius: 8,
//     padding: 10,
//     marginTop: 10,
//     borderWidth: 1,
//     borderColor: '#F0F0F0',
//   },
//   sellerInfo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
//   firmName: { fontSize: 13, fontWeight: '700', color: '#222' },
//   verifiedTag: { flexDirection: 'row', alignItems: 'center', gap: 2 },
//   verifiedText: { fontSize: 11, fontWeight: '700', color: GREEN },
//   contactSub: { fontSize: 12, color: '#666', marginTop: 2 },
//   actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
//   callBtn: {
//     flex: 1,
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'center',
//     gap: 6,
//     backgroundColor: '#1E293B',
//     paddingVertical: 10,
//     borderRadius: 8,
//   },
//   whatsappBtn: {
//     flex: 1,
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'center',
//     gap: 6,
//     backgroundColor: '#16A34A',
//     paddingVertical: 10,
//     borderRadius: 8,
//   },
//   actionBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
//   unlockBtn: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'center',
//     gap: 6,
//     backgroundColor: '#FEF3C7',
//     paddingVertical: 10,
//     borderRadius: 8,
//     marginTop: 12,
//   },
//   unlockBtnText: { color: '#B45309', fontSize: 12, fontWeight: '700' },
// });

import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUser } from '../../context/UserContext';
import { userFetch } from '../../api/userApi';
import OfferPhotos from '../../components/OfferPhotos';
import { priceText, qtyText, timeAgo } from '../../utils/format';

type OfferType = 'sell' | 'buy';

type ScrapOffer = {
  id: number;
  category: 'plastic' | 'other';
productName: string | null;
productType: string | null;
  offerType: OfferType;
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
  isMine: boolean;
  posterIsSubscriber: boolean;
  poster: { firmName: string; verified: boolean } | null;
  photoIds?: number[];
};

const otherPrice = (price: number | null, negotiable: boolean, unit: string) =>
  negotiable ? 'Negotiable' : price === null ? '₹ ***' : `₹${price} / ${unit}`;

export default function OffersScreen() {
  const { currentUser } = useUser();
  const token = currentUser?.token;

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | OfferType>('all');
  const [offers, setOffers] = useState<ScrapOffer[]>([]);
  const [isSubscriber, setIsSubscriber] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const q = `?type=${filterType === 'all' ? '' : filterType}&search=${encodeURIComponent(
        searchQuery.trim()
      )}`;
      const data = await userFetch<{ offers: ScrapOffer[]; isSubscriber: boolean }>(
        `/offers${q}`,
        token
      );
      setOffers(data.offers);
      setIsSubscriber(data.isSubscriber);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load offers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Reload when the tab opens, or when the search / filter changes
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(load, 300);
      return () => clearTimeout(t);
    }, [searchQuery, filterType, token])
  );

  const contact = async (offer: ScrapOffer, channel: 'call' | 'whatsapp') => {
    try {
      const d = await userFetch<{
        mobile: string;
        name: string;
        offerType: string;
        polymer: string;
        quantity: number;
        unit: string;
      }>(`/offers/${offer.id}/contact`, token, {
        method: 'POST',
        body: JSON.stringify({ channel }),
      });

      if (channel === 'call') {
        Linking.openURL(`tel:${d.mobile}`).catch(() =>
          Alert.alert('Error', 'Unable to open the phone dialer on this device.')
        );
      } else {
        const message = encodeURIComponent(
          `Hello ${d.name}, I saw your ${d.offerType.toUpperCase()} offer for ${d.polymer} (${qtyText(
            d.quantity,
            d.unit
          )}) on Plastic Scrap Platform.`
        );
        Linking.openURL(`https://wa.me/91${d.mobile}?text=${message}`).catch(() =>
          Alert.alert('Error', 'Unable to open WhatsApp on this device.')
        );
      }
    } catch (err: any) {
      Alert.alert('Cannot Contact', err.message || 'Please try again.');
    }
  };

  const showSubscribeInfo = () =>
    Alert.alert(
      'Subscribers Only',
      'Subscribe to see who posted this offer and to use Call and WhatsApp. Contact the CodeOne team to activate your plan.'
    );

  const renderPoster = (offer: ScrapOffer) => {
    // Own offer (SRD 6.3.8)
    if (offer.isMine) {
      return (
        <View style={styles.sellerBox}>
          <Text style={styles.firmName}>This is your offer</Text>
          <Text style={styles.contactSub}>Manage it from the My Posts tab.</Text>
        </View>
      );
    }

    // Poster is a free member: hidden from everyone (SRD 6.3.5.1)
    if (!offer.posterIsSubscriber) {
      return (
        <View style={styles.sellerBox}>
          <Text style={styles.firmName}>Contact not available</Text>
          <Text style={styles.contactSub}>Poster is a free member.</Text>
        </View>
      );
    }

    // Viewer is a free user (SRD 6.3.2)
    if (!isSubscriber || !offer.poster) {
      return (
        <>
          <View style={styles.sellerBox}>
            <Text style={styles.firmName}>•••••••••••••••</Text>
            <Text style={styles.contactSub}>Subscribe to see who posted this</Text>
          </View>
          <TouchableOpacity style={styles.unlockBtn} onPress={showSubscribeInfo}>
            <Ionicons name="lock-closed" size={14} color="#B45309" />
            <Text style={styles.unlockBtnText}>Subscribe to contact</Text>
          </TouchableOpacity>
        </>
      );
    }

    // Subscriber viewing a subscriber's offer
    return (
      <>
        <View style={styles.sellerBox}>
          <View style={styles.sellerInfo}>
            <Text style={styles.firmName}>{offer.poster.firmName}</Text>
            {offer.poster.verified && (
              <View style={styles.verifiedTag}>
                <Ionicons name="checkmark-circle" size={14} color={GREEN} />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.callBtn} onPress={() => contact(offer, 'call')}>
            <Ionicons name="call" size={16} color="#FFF" />
            <Text style={styles.actionBtnText}>Call</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.whatsappBtn} onPress={() => contact(offer, 'whatsapp')}>
            <Ionicons name="logo-whatsapp" size={16} color="#FFF" />
            <Text style={styles.actionBtnText}>WhatsApp</Text>
          </TouchableOpacity>
        </View>
      </>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Buy & Sell</Text>
        {isSubscriber ? (
          <View style={styles.proPill}>
            <Ionicons name="star" size={12} color="#78350F" />
            <Text style={styles.proPillText}>SUBSCRIBER</Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.freePill} onPress={showSubscribeInfo}>
            <Text style={styles.freePillText}>Free Plan • Subscribe</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#777" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search PP, HDPE, PET, Pune..."
          maxLength={50}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={18} color="#999" />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter Tabs: All / Sell / Buy */}
      <View style={styles.filterRow}>
        {(['all', 'sell', 'buy'] as const).map((tab) => {
          const active = filterType === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilterType(tab)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {tab === 'all' ? 'All Offers' : tab === 'sell' ? 'For Sale' : 'Wanted (Buy)'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Offers List */}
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
          {offers.length === 0 ? (
            <View style={styles.emptyBox}>
             <Text style={styles.emptyText}>No matching buy or sell posts found.</Text>
            </View>
          ) : (
            offers.map((offer) => (
              <View key={offer.id} style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.typeBadge,
                      offer.offerType === 'sell' ? styles.sellBadge : styles.buyBadge,
                    ]}
                  >
                    <Text
                      style={[
                        styles.typeBadgeText,
                        offer.offerType === 'sell' ? styles.sellText : styles.buyText,
                      ]}
                    >
                      {offer.offerType.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.postedAgo}>{timeAgo(offer.postedAt)}</Text>
                </View>

                <View style={styles.mainRow}>
                  <View style={styles.mainLeft}>
<Text style={styles.material}>
  {offer.category === 'other' ? offer.productName : `${offer.polymer} ${offer.productForm}`}
</Text>
<Text style={styles.grade}>
  {offer.category === 'other'
    ? offer.productType || 'Other product'
    : `${offer.grade} • ${offer.colour}`}
</Text>
                  </View>
                  <View style={styles.mainRight}>
                    <Text style={styles.price}>
  {offer.category === 'other'
    ? otherPrice(offer.pricePerKg, offer.negotiable, offer.unit)
    : priceText(offer.pricePerKg, offer.negotiable)}
</Text>
                    <Text style={styles.qty}>Qty: {qtyText(offer.quantity, offer.unit)}</Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Ionicons name="location-outline" size={14} color="#666" />
                  <Text style={styles.metaText}>
                    {offer.city}, {offer.state}
                  </Text>
                </View>

                <OfferPhotos photoIds={offer.photoIds ?? []} token={token} />

                {renderPoster(offer)}
                
              </View>
            ))
          )}
        </ScrollView>
      )}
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
  proPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE68A',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  proPillText: { fontSize: 11, fontWeight: '800', color: '#78350F' },
  freePill: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  freePillText: { fontSize: 11, fontWeight: '700', color: '#92400E' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    marginHorizontal: 18,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DDD',
    height: 44,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: '#111' },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    marginTop: 12,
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
  emptyBox: { alignItems: 'center', marginTop: 40 },
  emptyText: { color: '#666', fontSize: 15 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  sellBadge: { backgroundColor: '#DCFCE7' },
  buyBadge: { backgroundColor: '#DBEAFE' },
  typeBadgeText: { fontSize: 11, fontWeight: '700' },
  sellText: { color: '#166534' },
  buyText: { color: '#1E40AF' },
  postedAgo: { fontSize: 12, color: '#888' },
  mainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  mainLeft: { flex: 1, paddingRight: 8 },
  material: { fontSize: 17, fontWeight: '700', color: '#111' },
  grade: { fontSize: 13, color: '#555', marginTop: 2 },
  mainRight: { alignItems: 'flex-end' },
  price: { fontSize: 16, fontWeight: '700', color: GREEN },
  qty: { fontSize: 12, color: '#555', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  metaText: { fontSize: 12, color: '#666' },
  sellerBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F0F0F0',
  },
  sellerInfo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  firmName: { fontSize: 13, fontWeight: '700', color: '#222' },
  verifiedTag: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  verifiedText: { fontSize: 11, fontWeight: '700', color: GREEN },
  contactSub: { fontSize: 12, color: '#666', marginTop: 2 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  callBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    borderRadius: 8,
  },
  whatsappBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#16A34A',
    paddingVertical: 10,
    borderRadius: 8,
  },
  actionBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 12,
  },
  unlockBtnText: { color: '#B45309', fontSize: 12, fontWeight: '700' },
});