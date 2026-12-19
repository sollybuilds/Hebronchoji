import { db, doc, getDoc, isConfigured, setHardenedAuthMode } from './supabaseFirestore';
import { safeSessionStorage } from '../utils/safeStorage';
import type { Student, Teacher } from '../types';

const PORTAL_SESSION_TOKEN_KEY = 'school_portal_session_token';

let hardenedModeState: boolean | null = null;
let probePromise: Promise<boolean> | null = null;

function isMissingRpcError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

export function getPortalSessionToken(): string | null {
  try {
    return safeSessionStorage.getItem(PORTAL_SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setPortalSessionToken(token: string | null): void {
  try {
    if (token && token.trim()) {
      safeSessionStorage.setItem(PORTAL_SESSION_TOKEN_KEY, token.trim());
    } else {
      safeSessionStorage.removeItem(PORTAL_SESSION_TOKEN_KEY);
    }
  } catch {}
}

export function clearPortalSessionToken(): void {
  setPortalSessionToken(null);
}

export function isHardenedAuthActive(): boolean {
  return hardenedModeState === true;
}

export async function refreshAuthModeStatus(force = false): Promise<boolean> {
  if (!isConfigured) {
    hardenedModeState = false;
    setHardenedAuthMode(false);
    return false;
  }
  if (!force && hardenedModeState !== null) {
    return hardenedModeState;
  }
  if (!force && probePromise) {
    return probePromise;
  }

  probePromise = (async () => {
    try {
      // Check marker row first (returns HTTP 200 even when empty, preventing 404 console noise before SQL is run)
      const markerSnap = await getDoc(doc(db, 'portal_security', 'auth_config'));
      const markerData = markerSnap.exists() ? markerSnap.data() : null;
      if (!markerData || markerData.hardened !== true) {
        hardenedModeState = false;
        setHardenedAuthMode(false);
        return false;
      }

      const { data, error } = await db.client.rpc('portal_auth_status');
      if (error) {
        if (isMissingRpcError(error)) {
          hardenedModeState = false;
          setHardenedAuthMode(false);
          return false;
        }
        hardenedModeState = false;
        setHardenedAuthMode(false);
        return false;
      }
      const active = Boolean(data && (data as any).hardened === true);
      hardenedModeState = active;
      setHardenedAuthMode(active);
      return active;
    } catch {
      hardenedModeState = false;
      setHardenedAuthMode(false);
      return false;
    } finally {
      probePromise = null;
    }
  })();

  return probePromise;
}

export type PortalLoginRpcResult =
  | { supported: false }
  | {
      supported: true;
      ok: true;
      token: string;
      expiresAt: string;
      docId: string;
      account: Record<string, any>;
    }
  | {
      supported: true;
      ok: false;
      reason: 'not_found' | 'wrong_password' | 'invalid_input' | 'error';
      message?: string;
    };

export async function verifyPortalLoginRpc(
  role: 'staff' | 'student',
  identifier: string,
  password: string
): Promise<PortalLoginRpcResult> {
  if (!isConfigured) return { supported: false };
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false };

  try {
    const { data, error } = await db.client.rpc('verify_portal_login', {
      p_role: role,
      p_identifier: identifier,
      p_password: password
    });

    if (error) {
      if (isMissingRpcError(error)) {
        hardenedModeState = false;
        setHardenedAuthMode(false);
        return { supported: false };
      }
      return {
        supported: true,
        ok: false,
        reason: 'error',
        message: error.message || 'Authentication service failed.'
      };
    }

    hardenedModeState = true;
    setHardenedAuthMode(true);
    const payload = (data || {}) as any;

    if (payload.ok) {
      if (payload.token) {
        setPortalSessionToken(String(payload.token));
      }
      return {
        supported: true,
        ok: true,
        token: String(payload.token || ''),
        expiresAt: String(payload.expires_at || ''),
        docId: String(payload.doc_id || ''),
        account: (payload.account || {}) as Record<string, any>
      };
    }

    return {
      supported: true,
      ok: false,
      reason:
        payload.reason === 'wrong_password' || payload.reason === 'not_found' || payload.reason === 'invalid_input'
          ? payload.reason
          : 'error',
      message: payload.message ? String(payload.message) : undefined
    };
  } catch (err: any) {
    return {
      supported: true,
      ok: false,
      reason: 'error',
      message: err?.message || 'Network error during authentication.'
    };
  }
}

export async function verifyPortalSessionRpc(): Promise<{
  supported: boolean;
  valid: boolean;
  role?: string;
  accountId?: string;
}> {
  if (!isConfigured) return { supported: false, valid: true };
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false, valid: true };

  const token = getPortalSessionToken();
  if (!token) return { supported: true, valid: false };

  try {
    const { data, error } = await db.client.rpc('verify_portal_session', { p_token: token });
    if (error) {
      if (isMissingRpcError(error)) return { supported: false, valid: true };
      return { supported: true, valid: false };
    }
    const payload = (data || {}) as any;
    const valid = Boolean(payload.valid);
    if (!valid) {
      clearPortalSessionToken();
    }
    return {
      supported: true,
      valid,
      role: payload.role ? String(payload.role) : undefined,
      accountId: payload.account_id ? String(payload.account_id) : undefined
    };
  } catch {
    // Do not wipe offline/cached sessions during a transient network failure
    return { supported: true, valid: true };
  }
}

export async function logoutPortalSessionRpc(): Promise<void> {
  const token = getPortalSessionToken();
  clearPortalSessionToken();
  if (!isConfigured || !token) return;

  try {
    await db.client.rpc('portal_logout', { p_token: token });
  } catch {}
}

export async function adminSetPortalCredentialRpc(
  targetRole: 'staff' | 'student',
  targetAccountId: string,
  newPassword: string
): Promise<{ supported: boolean; ok: boolean; message?: string }> {
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false, ok: false };

  const token = getPortalSessionToken();
  if (!token) {
    return {
      supported: true,
      ok: false,
      message: 'Active admin session expired. Please sign out and sign back in.'
    };
  }

  const { data, error } = await db.client.rpc('admin_set_portal_credential', {
    p_token: token,
    p_target_role: targetRole,
    p_target_account_id: targetAccountId,
    p_new_password: newPassword
  });

  if (error) {
    if (isMissingRpcError(error)) {
      hardenedModeState = false;
      setHardenedAuthMode(false);
      return { supported: false, ok: false };
    }
    return { supported: true, ok: false, message: error.message };
  }

  const payload = (data || {}) as any;
  return {
    supported: true,
    ok: Boolean(payload.ok),
    message: payload.message ? String(payload.message) : undefined
  };
}

export async function adminBatchSetPortalCredentialsRpc(
  targetRole: 'staff' | 'student',
  targetAccountIds: string[],
  newPassword: string
): Promise<{ supported: boolean; ok: boolean; message?: string }> {
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false, ok: false };

  const token = getPortalSessionToken();
  if (!token) {
    return {
      supported: true,
      ok: false,
      message: 'Active admin session expired. Please sign out and sign back in.'
    };
  }

  const { data, error } = await db.client.rpc('admin_batch_set_portal_credentials', {
    p_token: token,
    p_target_role: targetRole,
    p_target_account_ids: targetAccountIds,
    p_new_password: newPassword
  });

  if (error) {
    if (isMissingRpcError(error)) {
      hardenedModeState = false;
      setHardenedAuthMode(false);
      return { supported: false, ok: false };
    }
    return { supported: true, ok: false, message: error.message };
  }

  const payload = (data || {}) as any;
  return {
    supported: true,
    ok: Boolean(payload.ok),
    message: payload.message ? String(payload.message) : undefined
  };
}

export async function adminRenameCredentialAccountRpc(
  targetRole: 'staff' | 'student',
  oldAccountId: string,
  newAccountId: string
): Promise<{ supported: boolean; ok: boolean; message?: string }> {
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false, ok: false };

  const token = getPortalSessionToken();
  if (!token) {
    return {
      supported: true,
      ok: false,
      message: 'Active admin session expired. Please sign out and sign back in.'
    };
  }

  const { data, error } = await db.client.rpc('admin_rename_credential_account', {
    p_token: token,
    p_target_role: targetRole,
    p_old_account_id: oldAccountId,
    p_new_account_id: newAccountId
  });

  if (error) {
    if (isMissingRpcError(error)) {
      hardenedModeState = false;
      setHardenedAuthMode(false);
      return { supported: false, ok: false };
    }
    return { supported: true, ok: false, message: error.message };
  }

  const payload = (data || {}) as any;
  return {
    supported: true,
    ok: Boolean(payload.ok),
    message: payload.message ? String(payload.message) : undefined
  };
}

export async function changeOwnPortalPasswordRpc(
  currentPassword: string,
  newPassword: string
): Promise<{ supported: boolean; ok: boolean; message?: string }> {
  const active = await refreshAuthModeStatus();
  if (!active) return { supported: false, ok: false };

  const token = getPortalSessionToken();
  if (!token) {
    return {
      supported: true,
      ok: false,
      message: 'Your session expired. Please sign out and sign back in.'
    };
  }

  const { data, error } = await db.client.rpc('change_own_portal_password', {
    p_token: token,
    p_current_password: currentPassword,
    p_new_password: newPassword
  });

  if (error) {
    if (isMissingRpcError(error)) {
      hardenedModeState = false;
      return { supported: false, ok: false };
    }
    return { supported: true, ok: false, message: error.message };
  }

  const payload = (data || {}) as any;
  return {
    supported: true,
    ok: Boolean(payload.ok),
    message: payload.message ? String(payload.message) : undefined
  };
}

export function stripClientCredentials<T extends Teacher | Student>(record: T): T {
  if (!record || typeof record !== 'object') return record;
  const clone: any = { ...record };
  delete clone.Password;
  delete clone.password;
  delete clone.PortalCredential;
  return clone as T;
}
