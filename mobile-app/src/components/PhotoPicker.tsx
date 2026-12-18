import { useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const GREEN = '#1B7F4B';
const MAX_WIDTH = 1280;

type Props = {
  max: number; // photos allowed by the plan
  photos: string[]; // local file addresses of the chosen photos
  onChange: (photos: string[]) => void;
};

// Makes the photo smaller (max 1280 px wide) and saves it as JPEG, so uploads are fast
async function shrink(uri: string, width: number): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  if (width > MAX_WIDTH) {
    context.resize({ width: MAX_WIDTH });
  }
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  return result.uri;
}

export default function PhotoPicker({ max, photos, onChange }: Props) {
  const [busy, setBusy] = useState(false);

  if (max <= 0) {
    return (
      <View style={styles.upgradeBox}>
        <Text style={styles.upgradeText}>Upgrade your plan to add photos of your product.</Text>
      </View>
    );
  }

  const remaining = max - photos.length;

  const addAssets = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const added: string[] = [];
    for (const asset of assets.slice(0, remaining)) {
      added.push(await shrink(asset.uri, asset.width ?? 0));
    }
    onChange([...photos, ...added]);
  };

  const fromGallery = async () => {
    if (busy || remaining <= 0) return;
    try {
      setBusy(true);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: remaining > 1,
        selectionLimit: remaining,
        quality: 1,
      });
      if (!result.canceled) await addAssets(result.assets);
    } catch (err: any) {
      Alert.alert('Photo Error', err?.message || 'Could not add the photo.');
    } finally {
      setBusy(false);
    }
  };

  const fromCamera = async () => {
    if (busy || remaining <= 0) return;
    try {
      setBusy(true);
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Allow camera access to take a photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (!result.canceled) await addAssets(result.assets);
    } catch (err: any) {
      Alert.alert('Photo Error', err?.message || 'Could not take the photo.');
    } finally {
      setBusy(false);
    }
  };

  const removeAt = (index: number) => onChange(photos.filter((_, i) => i !== index));

  return (
    <View>
      <Text style={styles.label}>
        Photos (Optional) · {photos.length} of {max}
      </Text>

      {photos.length > 0 && (
        <View style={styles.grid}>
          {photos.map((uri, index) => (
            <View key={uri} style={styles.thumbBox}>
              <Image source={{ uri }} style={styles.thumb} />
              <TouchableOpacity style={styles.removeBtn} onPress={() => removeAt(index)}>
                <Text style={styles.removeText}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.addBtn, (busy || remaining <= 0) && styles.addBtnDisabled]}
          disabled={busy || remaining <= 0}
          onPress={fromCamera}
        >
          <Text style={styles.addBtnText}>Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.addBtn, (busy || remaining <= 0) && styles.addBtnDisabled]}
          disabled={busy || remaining <= 0}
          onPress={fromGallery}
        >
          <Text style={styles.addBtnText}>Gallery</Text>
        </TouchableOpacity>
        {busy && <ActivityIndicator color={GREEN} />}
      </View>

      <Text style={styles.hint}>Do not show phone numbers in the photos.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '600', color: '#222', marginBottom: 6, marginTop: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  thumbBox: { width: 84, height: 84 },
  thumb: { width: 84, height: 84, borderRadius: 8, backgroundColor: '#EEE' },
  removeBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#D32F2F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addBtn: {
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: '#F0FAF4',
  },
  addBtnDisabled: { opacity: 0.4 },
  addBtnText: { color: GREEN, fontWeight: '700', fontSize: 14 },
  hint: { color: '#888', fontSize: 12, marginTop: 6 },
  upgradeBox: {
    backgroundColor: '#FFFBEB',
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
    borderRadius: 6,
    padding: 12,
    marginTop: 14,
  },
  upgradeText: { fontSize: 13, color: '#78350F' },
});