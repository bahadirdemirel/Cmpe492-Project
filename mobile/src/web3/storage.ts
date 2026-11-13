import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Storage } from '@reown/appkit-react-native';

// Scope SDK storage so clearing a wallet session cannot erase app preferences
// or a payment waiting for backend confirmation.
const prefix = 'jukebox.wallet.';
async function getKeys() {
  return (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length));
}
export const walletStorage: Storage = {
  getKeys,
  async getEntries<T>() {
    const keys = await getKeys();
    const entries = await AsyncStorage.multiGet(keys.map(key => prefix + key));
    return entries.filter(([, value]) => value !== null).map(([key, value]) => [key.slice(prefix.length), JSON.parse(value!) as T] as [string, T]);
  },
  async getItem<T>(key: string) {
    const value = await AsyncStorage.getItem(prefix + key);
    return value === null ? undefined : JSON.parse(value) as T;
  },
  async setItem<T>(key: string, value: T) { await AsyncStorage.setItem(prefix + key, JSON.stringify(value)); },
  async removeItem(key: string) { await AsyncStorage.removeItem(prefix + key); },
};
