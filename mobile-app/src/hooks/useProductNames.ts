import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { userFetch } from '../api/userApi';

// Product names for the filter chips: the user's chosen products,
// or every product the admin has added when the user chose none.
export function useProductNames(token: string | undefined): string[] {
  const [names, setNames] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const [opts, mine] = await Promise.all([
            userFetch<{ products: string[] }>('/product-options', token),
            userFetch<{ polymers: string[] }>('/preferences', token),
          ]);
          if (alive) setNames(mine.polymers.length > 0 ? mine.polymers : opts.products);
        } catch {
          // keep the old chips if the network drops
        }
      })();
      return () => {
        alive = false;
      };
    }, [token])
  );

  return names;
}