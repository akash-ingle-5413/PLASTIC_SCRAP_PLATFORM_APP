import { useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { API_BASE_URL } from '../context/UserContext';

type Props = {
  photoIds: number[];
  token?: string;
};

// Photos need the login token, so it is sent with every image request
const photoSource = (id: number, token?: string) => ({
  uri: `${API_BASE_URL}/offer-photos/${id}`,
  headers: { Authorization: `Bearer ${token ?? ''}` },
});

export default function OfferPhotos({ photoIds, token }: Props) {
  const { width, height } = useWindowDimensions();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (!photoIds || photoIds.length === 0) return null;

  const shown = photoIds.slice(0, 3);
  const extra = photoIds.length - shown.length;

  return (
    <View>
      <View style={styles.strip}>
        {shown.map((id, index) => (
          <TouchableOpacity key={id} activeOpacity={0.8} onPress={() => setViewerIndex(index)}>
            <Image source={photoSource(id, token)} style={styles.thumb} contentFit="cover" />
            {index === shown.length - 1 && extra > 0 && (
              <View style={styles.moreOverlay}>
                <Text style={styles.moreText}>+{extra}</Text>
              </View>
            )}
          </TouchableOpacity>
        ))}
      </View>

      <Modal
        visible={viewerIndex !== null}
        animationType="fade"
        onRequestClose={() => setViewerIndex(null)}
      >
        <View style={styles.viewer}>
          <FlatList
            data={photoIds}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(id) => String(id)}
            initialScrollIndex={viewerIndex ?? 0}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) =>
              setViewerIndex(Math.round(e.nativeEvent.contentOffset.x / width))
            }
            renderItem={({ item }) => (
              <View style={{ width, height, justifyContent: 'center' }}>
                <Image
                  source={photoSource(item, token)}
                  style={{ width, height: height * 0.8 }}
                  contentFit="contain"
                />
              </View>
            )}
          />

          <TouchableOpacity style={styles.closeBtn} onPress={() => setViewerIndex(null)}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.counter}>
            {(viewerIndex ?? 0) + 1} / {photoIds.length}
          </Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap: 8, marginTop: 10 },
  thumb: { width: 76, height: 76, borderRadius: 8, backgroundColor: '#EEE' },
  moreOverlay: {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: { color: '#FFF', fontSize: 18, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: '#000' },
  closeBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#FFF', fontSize: 18, fontWeight: '700' },
  counter: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
});