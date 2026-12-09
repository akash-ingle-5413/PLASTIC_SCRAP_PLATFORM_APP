export function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1d ago' : `${days}d ago`;
}

export function priceText(price: number | null, negotiable: boolean): string {
  return negotiable || price === null ? 'Negotiable' : `₹${price} / kg`;
}

export function qtyText(quantity: number, unit: string): string {
  return `${quantity} ${unit === 'tonne' ? 'Tons' : 'kg'}`;
}