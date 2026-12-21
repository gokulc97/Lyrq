jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn().mockImplementation(() => {
    const map = new Map<string, string>();
    return {
      getString: (k: string) => map.get(k),
      set: (k: string, v: unknown) => map.set(k, String(v)),
      getBoolean: (k: string) => {
        const v = map.get(k);
        return v === undefined ? undefined : v === 'true';
      },
      getNumber: (k: string) => {
        const v = map.get(k);
        return v === undefined ? undefined : Number(v);
      },
      delete: (k: string) => map.delete(k),
    };
  }),
}));

jest.mock('react-native-quick-sqlite', () => ({
  open: jest.fn(() => {
    throw new Error('Use in-memory fallback in Jest');
  }),
}));
