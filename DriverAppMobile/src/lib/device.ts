import * as Crypto from 'expo-crypto';
import * as SecureStore from '@/lib/secure-store';
import { Platform } from 'react-native';

const INSTALL_ID_KEY = 'plugga.install_id';

let fingerprintPromise: Promise<string> | null = null;

/**
 * Impressão digital do aparelho exigida pela API (16–256 chars). Mandamos só o hash
 * SHA-256 de um id aleatório gerado na primeira execução, nunca um identificador da loja.
 */
export function getFingerprint(): Promise<string> {
  fingerprintPromise ??= (async () => {
    let installId = await SecureStore.getItemAsync(INSTALL_ID_KEY);
    if (!installId) {
      installId = Crypto.randomUUID();
      await SecureStore.setItemAsync(INSTALL_ID_KEY, installId);
    }
    return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `plugga:${installId}`);
  })().catch((err) => {
    fingerprintPromise = null;
    throw err;
  });
  return fingerprintPromise;
}

/** A API aceita só ios | android. */
export const devicePlatform: 'ios' | 'android' = Platform.OS === 'ios' ? 'ios' : 'android';
