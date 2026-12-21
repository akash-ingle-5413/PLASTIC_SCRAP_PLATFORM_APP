import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const GREEN = '#1B7F4B';

type Props = {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
};

// Multi-select chips: tap to select, tap again to un-select
export default function ProductPicker({ options, selected, onChange }: Props) {
  const toggle = (name: string) => {
    onChange(selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]);
  };

  if (options.length === 0) {
    return <Text style={styles.empty}>No products available yet.</Text>;
  }

  return (
    <View style={styles.wrap}>
      {options.map((name) => {
        const active = selected.includes(name);
        return (
          <TouchableOpacity
            key={name}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => toggle(name)}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{name}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  chipTextActive: { color: '#FFFFFF' },
  empty: { fontSize: 13, color: '#6B7280', paddingVertical: 6 },
});