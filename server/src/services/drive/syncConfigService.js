import {
  encrypt,
  decrypt,
  createPassphraseCanary,
  verifyPassphraseCanary
} from '../../utils/crypto.js';
import { createHttpError } from '../../utils/httpError.js';

export const VALID_SCHEDULE_MODES = new Set(['off', 'on_launch', 'hourly', 'daily', 'weekly']);

function formatSyncConfig(row) {
  if (!row) {
    return {
      scheduleMode: 'off',
      includeSubagents: true,
      encryptionEnabled: false,
      hasEncryptionCanary: false,
      hasRememberedPassphrase: false,
      lastAutoBackupAt: null,
      updatedAt: null
    };
  }
  return {
    scheduleMode: row.schedule_mode || 'off',
    includeSubagents: Boolean(row.include_subagents),
    encryptionEnabled: Boolean(row.encryption_enabled),
    hasEncryptionCanary: Boolean(row.encryption_key_check),
    hasRememberedPassphrase: Boolean(row.remember_passphrase_enc),
    lastAutoBackupAt: row.last_auto_backup_at || null,
    updatedAt: row.updated_at || null
  };
}

export function getSyncConfig(hubDb, ownerId) {
  const row = hubDb.get('SELECT * FROM sync_configs WHERE owner_id = ?', ownerId);
  return formatSyncConfig(row);
}

export function updateSyncConfig({ hubDb, secretStore, ownerId, patch = {} }) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw createHttpError(400, 'VALIDATION_ERROR', 'Sync config payload must be a JSON object');
  }

  const existing = hubDb.get('SELECT * FROM sync_configs WHERE owner_id = ?', ownerId);

  let scheduleMode = existing?.schedule_mode || 'off';
  if (patch.scheduleMode !== undefined) {
    if (typeof patch.scheduleMode !== 'string' || !VALID_SCHEDULE_MODES.has(patch.scheduleMode)) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'scheduleMode must be one of: off, on_launch, hourly, daily, weekly');
    }
    scheduleMode = patch.scheduleMode;
  }

  let includeSubagents = existing ? Boolean(existing.include_subagents) : true;
  if (patch.includeSubagents !== undefined) {
    if (typeof patch.includeSubagents !== 'boolean') {
      throw createHttpError(400, 'VALIDATION_ERROR', 'includeSubagents must be a boolean');
    }
    includeSubagents = patch.includeSubagents;
  }

  let encryptionEnabled = existing ? Boolean(existing.encryption_enabled) : false;
  if (patch.encryptionEnabled !== undefined) {
    if (typeof patch.encryptionEnabled !== 'boolean') {
      throw createHttpError(400, 'VALIDATION_ERROR', 'encryptionEnabled must be a boolean');
    }
    encryptionEnabled = patch.encryptionEnabled;
  }

  let encryptionKeyCheck = existing?.encryption_key_check || null;
  let rememberPassphraseEnc = existing?.remember_passphrase_enc || null;
  let invalidateEncryptedCache = false;

  if (patch.passphrase !== undefined) {
    if (typeof patch.passphrase !== 'string' || patch.passphrase.length === 0) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'passphrase must be a non-empty string');
    }
    encryptionKeyCheck = createPassphraseCanary(patch.passphrase);
    invalidateEncryptedCache = true;
    if (patch.rememberPassphrase === true || (patch.rememberPassphrase === undefined && rememberPassphraseEnc)) {
      rememberPassphraseEnc = encrypt(patch.passphrase, secretStore.getMasterKey());
    }
  }

  if (patch.rememberPassphrase !== undefined) {
    if (typeof patch.rememberPassphrase !== 'boolean') {
      throw createHttpError(400, 'VALIDATION_ERROR', 'rememberPassphrase must be a boolean');
    }
    if (patch.rememberPassphrase === false) {
      rememberPassphraseEnc = null;
    } else if (patch.rememberPassphrase === true && patch.passphrase) {
      rememberPassphraseEnc = encrypt(patch.passphrase, secretStore.getMasterKey());
    }
  }

  if (encryptionEnabled && !encryptionKeyCheck) {
    throw createHttpError(400, 'VALIDATION_ERROR', 'A passphrase is required when enabling encryption');
  }

  const nowIso = new Date().toISOString();
  hubDb.transaction(() => {
    if (invalidateEncryptedCache) {
      // Invalidate encrypted bundle cache on passphrase rotation
      hubDb.run('DELETE FROM backup_bundle_cache WHERE owner_id = ? AND encrypted = 1', ownerId);
    }
    hubDb.run(
      `INSERT INTO sync_configs (
        owner_id, schedule_mode, include_subagents, encryption_enabled,
        encryption_key_check, remember_passphrase_enc, last_auto_backup_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_id) DO UPDATE SET
        schedule_mode = excluded.schedule_mode,
        include_subagents = excluded.include_subagents,
        encryption_enabled = excluded.encryption_enabled,
        encryption_key_check = excluded.encryption_key_check,
        remember_passphrase_enc = excluded.remember_passphrase_enc,
        updated_at = excluded.updated_at`,
      ownerId,
      scheduleMode,
      includeSubagents ? 1 : 0,
      encryptionEnabled ? 1 : 0,
      encryptionKeyCheck,
      rememberPassphraseEnc,
      existing?.last_auto_backup_at || null,
      nowIso
    );
  });

  return getSyncConfig(hubDb, ownerId);
}

export function resolveBackupPassphrase({ hubDb, secretStore, ownerId, providedPassphrase }) {
  const row = hubDb.get('SELECT * FROM sync_configs WHERE owner_id = ?', ownerId);
  if (!row || !row.encryption_enabled) {
    return {
      encryptionEnabled: false,
      passphrase: null,
      canary: null
    };
  }

  let candidate = null;
  if (providedPassphrase !== undefined) {
    if (typeof providedPassphrase !== 'string' || providedPassphrase.length === 0) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'passphrase must be a non-empty string');
    }
    candidate = providedPassphrase;
  }

  if (!candidate && row.remember_passphrase_enc) {
    candidate = decrypt(row.remember_passphrase_enc, secretStore.getMasterKey());
  }

  if (!candidate) {
    throw createHttpError(400, 'PASSPHRASE_REQUIRED', 'Encryption passphrase is required for encrypted backup');
  }

  if (row.encryption_key_check && !verifyPassphraseCanary(row.encryption_key_check, candidate)) {
    throw createHttpError(400, 'INVALID_PASSPHRASE', 'Incorrect encryption passphrase');
  }

  return {
    encryptionEnabled: true,
    passphrase: candidate,
    canary: row.encryption_key_check || createPassphraseCanary(candidate)
  };
}
