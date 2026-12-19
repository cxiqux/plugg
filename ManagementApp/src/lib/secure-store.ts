/**
 * Armazenamento seguro (Keychain no iOS, Keystore no Android) via expo-secure-store.
 * No navegador o Metro usa ./secure-store.web.ts, porque o expo-secure-store não tem implementação web.
 */
export { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
