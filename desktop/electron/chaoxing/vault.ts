import {
  isSafeChaoxingUrl,
  type ChaoxingAccountStatus,
  type ChaoxingAutoLoginPayloadRequest,
  type ChaoxingAutoLoginPayloadResponse,
  type ChaoxingCourseSummary,
  type SaveChaoxingAccountInput,
} from '@workingtable/shared';
import type { WorkingTableDatabase } from '../db/database.js';
import { encryptChaoxingAes, maskPhoneNumber } from './crypto.js';

export interface SecretCipher {
  isAvailable(): boolean;
  encrypt(plainText: string): string;
  decrypt(encodedCipherText: string): string;
}

export interface ChaoxingCredentials {
  phone: string;
  password: string;
}

interface StoredChaoxingMeta {
  maskedPhone: string | null;
  autoLoginEnabled: boolean;
  autoSyncOnLaunch: boolean;
  credentialVersion: number;
  selectedCourseKeys: string[];
  savedCourses: ChaoxingCourseSummary[];
  lastLoginTestAt: string | null;
  lastDesktopSyncAt: string | null;
}

const VAULT_STORAGE_KEY = 'chaoxing_vault_encrypted_v1';
const META_STORAGE_KEY = 'chaoxing_account_meta_v1';

const DEFAULT_META: StoredChaoxingMeta = {
  maskedPhone: null,
  autoLoginEnabled: true,
  autoSyncOnLaunch: false,
  credentialVersion: 0,
  selectedCourseKeys: [],
  savedCourses: [],
  lastLoginTestAt: null,
  lastDesktopSyncAt: null,
};

export class ChaoxingAccountVault {
  private readonly db: WorkingTableDatabase;
  private readonly cipher: SecretCipher;

  constructor(db: WorkingTableDatabase, cipher: SecretCipher) {
    this.db = db;
    this.cipher = cipher;
  }

  private readMeta(): StoredChaoxingMeta {
    const raw = this.db.getPrivateData<Partial<StoredChaoxingMeta>>(META_STORAGE_KEY, {});
    return {
      maskedPhone: typeof raw.maskedPhone === 'string' ? raw.maskedPhone : null,
      autoLoginEnabled:
        typeof raw.autoLoginEnabled === 'boolean'
          ? raw.autoLoginEnabled
          : DEFAULT_META.autoLoginEnabled,
      autoSyncOnLaunch:
        typeof raw.autoSyncOnLaunch === 'boolean'
          ? raw.autoSyncOnLaunch
          : DEFAULT_META.autoSyncOnLaunch,
      credentialVersion:
        typeof raw.credentialVersion === 'number' && Number.isFinite(raw.credentialVersion)
          ? raw.credentialVersion
          : 0,
      selectedCourseKeys: Array.isArray(raw.selectedCourseKeys)
        ? raw.selectedCourseKeys.filter((k): k is string => typeof k === 'string')
        : [],
      savedCourses: Array.isArray(raw.savedCourses) ? raw.savedCourses : [],
      lastLoginTestAt: typeof raw.lastLoginTestAt === 'string' ? raw.lastLoginTestAt : null,
      lastDesktopSyncAt: typeof raw.lastDesktopSyncAt === 'string' ? raw.lastDesktopSyncAt : null,
    };
  }

  private writeMeta(meta: StoredChaoxingMeta): void {
    this.db.setPrivateData(META_STORAGE_KEY, meta);
  }

  private hasStoredCiphertext(): boolean {
    const raw = this.db.getPrivateData<string | null>(VAULT_STORAGE_KEY, null);
    return typeof raw === 'string' && raw.length > 0;
  }

  getDecryptedCredentials(): ChaoxingCredentials | null {
    const encoded = this.db.getPrivateData<string | null>(VAULT_STORAGE_KEY, null);
    if (!encoded || typeof encoded !== 'string') {
      return null;
    }
    if (!this.cipher.isAvailable()) {
      return null;
    }
    try {
      const json = this.cipher.decrypt(encoded);
      const parsed = JSON.parse(json) as Partial<ChaoxingCredentials>;
      if (typeof parsed.phone === 'string' && typeof parsed.password === 'string') {
        const phone = parsed.phone.trim();
        const password = parsed.password;
        if (phone && password) {
          return { phone, password };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  getStatus(): ChaoxingAccountStatus {
    const meta = this.readMeta();
    const safeStorageAvailable = this.cipher.isAvailable();
    const hasCredentials = this.hasStoredCiphertext() && safeStorageAvailable;
    return {
      hasCredentials,
      maskedPhone: hasCredentials ? meta.maskedPhone : null,
      autoLoginEnabled: meta.autoLoginEnabled,
      autoSyncOnLaunch: meta.autoSyncOnLaunch,
      credentialVersion: meta.credentialVersion,
      selectedCourseKeys: meta.selectedCourseKeys,
      savedCourses: meta.savedCourses,
      lastLoginTestAt: meta.lastLoginTestAt,
      lastDesktopSyncAt: meta.lastDesktopSyncAt,
      safeStorageAvailable,
    };
  }

  saveAccount(input: SaveChaoxingAccountInput): ChaoxingAccountStatus {
    const meta = this.readMeta();
    const incomingPhone = typeof input.phone === 'string' ? input.phone.trim() : undefined;
    const incomingPassword =
      typeof input.password === 'string' && input.password.length > 0 ? input.password : undefined;

    if (incomingPhone !== undefined || incomingPassword !== undefined) {
      if (!this.cipher.isAvailable()) {
        throw new Error('当前系统不支持安全加密存储（safeStorage），已拒绝明文保存密码');
      }

      const existing = this.getDecryptedCredentials();
      const nextPhone = incomingPhone !== undefined && incomingPhone.length > 0
        ? incomingPhone
        : existing?.phone ?? '';
      const nextPassword = incomingPassword ?? existing?.password ?? '';

      if (!nextPhone) {
        throw new Error('请输入学习通登录手机号');
      }
      if (!nextPassword) {
        throw new Error('请输入学习通登录密码');
      }

      const encrypted = this.cipher.encrypt(
        JSON.stringify({ phone: nextPhone, password: nextPassword })
      );
      this.db.setPrivateData(VAULT_STORAGE_KEY, encrypted);
      meta.maskedPhone = maskPhoneNumber(nextPhone);
      meta.credentialVersion += 1;
    }

    if (typeof input.autoLoginEnabled === 'boolean') {
      meta.autoLoginEnabled = input.autoLoginEnabled;
    }
    if (typeof input.autoSyncOnLaunch === 'boolean') {
      meta.autoSyncOnLaunch = input.autoSyncOnLaunch;
    }

    this.writeMeta(meta);
    return this.getStatus();
  }

  clearCredentials(): ChaoxingAccountStatus {
    const meta = this.readMeta();
    this.db.deletePrivateData(VAULT_STORAGE_KEY);
    meta.maskedPhone = null;
    meta.lastLoginTestAt = null;
    meta.credentialVersion += 1;
    this.writeMeta(meta);
    return this.getStatus();
  }

  saveCoursesCache(courses: ChaoxingCourseSummary[]): ChaoxingAccountStatus {
    const meta = this.readMeta();
    meta.savedCourses = courses;
    this.writeMeta(meta);
    return this.getStatus();
  }

  saveSelectedCourseKeys(keys: string[]): ChaoxingAccountStatus {
    const meta = this.readMeta();
    const unique = Array.from(new Set(keys.filter((k) => typeof k === 'string' && k.trim())));
    meta.selectedCourseKeys = unique;
    this.writeMeta(meta);
    return this.getStatus();
  }

  markLoginTestSuccess(): ChaoxingAccountStatus {
    const meta = this.readMeta();
    meta.lastLoginTestAt = new Date().toISOString();
    this.writeMeta(meta);
    return this.getStatus();
  }

  markDesktopSyncCompleted(): ChaoxingAccountStatus {
    const meta = this.readMeta();
    meta.lastDesktopSyncAt = new Date().toISOString();
    this.writeMeta(meta);
    return this.getStatus();
  }

  buildEncryptedAutoLoginPayload(
    request: ChaoxingAutoLoginPayloadRequest,
    options: {
      chaoxingAdapterEnabled: boolean;
      pendingJumpUrl: string | null;
    }
  ): ChaoxingAutoLoginPayloadResponse {
    const status = this.getStatus();
    const safePending =
      options.pendingJumpUrl && isSafeChaoxingUrl(options.pendingJumpUrl)
        ? options.pendingJumpUrl
        : null;
    const safeRefer =
      request.referUrl && isSafeChaoxingUrl(request.referUrl) ? request.referUrl : null;
    const resolvedTarget = safePending ?? safeRefer ?? 'https://i.chaoxing.com';

    if (!options.chaoxingAdapterEnabled) {
      return {
        ok: true,
        enabled: false,
        hasCredentials: status.hasCredentials,
        credentialVersion: status.credentialVersion,
        fid: '-1',
        reason: '学习通适配器已在桌面端关闭',
      };
    }

    if (!status.autoLoginEnabled) {
      return {
        ok: true,
        enabled: false,
        hasCredentials: status.hasCredentials,
        credentialVersion: status.credentialVersion,
        fid: '-1',
        reason: '学习通浏览器自动登录已关闭',
      };
    }

    const creds = this.getDecryptedCredentials();
    if (!creds) {
      return {
        ok: true,
        enabled: true,
        hasCredentials: false,
        credentialVersion: status.credentialVersion,
        fid: '-1',
        reason: '桌面端尚未配置学习通加密凭据',
      };
    }

    return {
      ok: true,
      enabled: true,
      hasCredentials: true,
      credentialVersion: status.credentialVersion,
      fid: '-1',
      unameEncrypted: encryptChaoxingAes(creds.phone, request.transferKey),
      passwordEncrypted: encryptChaoxingAes(creds.password, request.transferKey),
      targetUrl: resolvedTarget,
      fromWorkingTableJump: Boolean(safePending),
    };
  }
}
