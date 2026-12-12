import crypto from 'node:crypto';
import { CHAOXING_DEFAULT_TRANSFER_KEY } from '@workingtable/shared';

function resolveAesParams(rawKey?: string): {
  algorithm: 'aes-128-cbc' | 'aes-192-cbc' | 'aes-256-cbc';
  keyBuf: Buffer;
  ivBuf: Buffer;
} {
  const candidate =
    typeof rawKey === 'string' && rawKey.trim().length > 0
      ? rawKey.trim()
      : CHAOXING_DEFAULT_TRANSFER_KEY;

  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (candidateBuf.length === 16) {
    return { algorithm: 'aes-128-cbc', keyBuf: candidateBuf, ivBuf: candidateBuf };
  }
  if (candidateBuf.length === 24) {
    return {
      algorithm: 'aes-192-cbc',
      keyBuf: candidateBuf,
      ivBuf: candidateBuf.subarray(0, 16),
    };
  }
  if (candidateBuf.length === 32) {
    return {
      algorithm: 'aes-256-cbc',
      keyBuf: candidateBuf,
      ivBuf: candidateBuf.subarray(0, 16),
    };
  }

  const fallbackBuf = Buffer.from(CHAOXING_DEFAULT_TRANSFER_KEY, 'utf8');
  return { algorithm: 'aes-128-cbc', keyBuf: fallbackBuf, ivBuf: fallbackBuf };
}

/**
 * Encrypts a string using Chaoxing's passport2 `encryptByAES` scheme:
 * AES-128-CBC with PKCS7 padding, key === iv === transferKey, Base64 output.
 */
export function encryptChaoxingAes(
  plaintext: string,
  transferKey: string = CHAOXING_DEFAULT_TRANSFER_KEY
): string {
  const { algorithm, keyBuf, ivBuf } = resolveAesParams(transferKey);
  const cipher = crypto.createCipheriv(algorithm, keyBuf, ivBuf);
  cipher.setAutoPadding(true);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return encrypted.toString('base64');
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.trim();
  if (!cleaned) return '';
  if (cleaned.length >= 7) {
    return `${cleaned.slice(0, 3)}****${cleaned.slice(-4)}`;
  }
  if (cleaned.length >= 3) {
    return `${cleaned.slice(0, 1)}***${cleaned.slice(-1)}`;
  }
  return '****';
}
