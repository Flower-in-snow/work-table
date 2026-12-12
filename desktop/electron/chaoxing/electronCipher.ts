import { safeStorage } from 'electron';
import type { SecretCipher } from './vault.js';

export function createElectronSafeStorageCipher(): SecretCipher {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (plainText: string) => safeStorage.encryptString(plainText).toString('base64'),
    decrypt: (encodedCipherText: string) =>
      safeStorage.decryptString(Buffer.from(encodedCipherText, 'base64')),
  };
}
