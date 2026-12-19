import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { safeStorage } from '../utils/safeStorage';

export type FirestoreLike = { client: SupabaseClient };
export type CollectionReference = { kind: 'collection'; collection: string };
export type DocumentReference = { kind: 'document'; collection: string; id: string };
export type QueryConstraint = { field: string; operator: '=='; value: unknown };
export type QueryReference = { kind: 'query'; collection: string; constraints: QueryConstraint[] };

type Row = { collection: string; doc_id: string; data: any; updated_at?: string };

const rawUrl =
  (typeof import.meta !== 'undefined' &&
    import.meta.env &&
    (import.meta.env.VITE_SUPABASE_URL ||
      import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
      import.meta.env.SUPABASE_URL)) ||
  '';
const rawKey =
  (typeof import.meta !== 'undefined' &&
    import.meta.env &&
    (import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      import.meta.env.SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_KEY ||
      import.meta.env.SUPABASE_KEY)) ||
  '';

const supabaseUrl = String(rawUrl).trim();
const supabaseKey = String(rawKey).trim();

// Keep one authoritative configuration check for every service and UI status.
export const isConfigured = Boolean(
  /^https:\/\/[^\s]+$/i.test(supabaseUrl) &&
    supabaseKey.length > 20 &&
    !/placeholder|offline/i.test(supabaseUrl)
);

export type SupabaseIssue = {
  code?: string;
  message: string;
  hint?: string;
  kind: 'permission' | 'missing_table' | 'network' | 'unknown';
  updatedAt: string;
};

let lastSupabaseIssue: SupabaseIssue | null = null;

function classifySupabaseError(error: any): SupabaseIssue {
  const code = error?.code ? String(error.code) : undefined;
  const message = error?.message ? String(error.message) : String(error || 'Unknown database error');
  const hint = error?.hint ? String(error.hint) : undefined;
  const lower = `${code || ''} ${message} ${hint || ''}`.toLowerCase();

  let kind: SupabaseIssue['kind'] = 'unknown';
  if (
    code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    kind = 'permission';
  } else if (
    code === '42P01' ||
    code === 'PGRST205' ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table')
  ) {
    kind = 'missing_table';
  } else if (lower.includes('fetch') || lower.includes('network') || lower.includes('timeout')) {
    kind = 'network';
  }

  return {
    code,
    message,
    hint,
    kind,
    updatedAt: new Date().toISOString()
  };
}

export function getLastSupabaseIssue(): SupabaseIssue | null {
  return lastSupabaseIssue;
}

export function clearLastSupabaseIssue(): void {
  lastSupabaseIssue = null;
}

export const SUPABASE_SETUP_SQL = `-- Run this in your Supabase SQL Editor to prepare and harden the school portal database:
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.school_portal_records (
  collection text NOT NULL,
  doc_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection, doc_id)
);

CREATE INDEX IF NOT EXISTS idx_school_portal_records_collection
  ON public.school_portal_records (collection);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.school_portal_records TO anon, authenticated;

ALTER TABLE public.school_portal_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow portal access" ON public.school_portal_records;
CREATE POLICY "Allow portal access"
  ON public.school_portal_records
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Private server-side credential hashes (never readable by anon/browser)
CREATE TABLE IF NOT EXISTS public.school_portal_credentials (
  role text NOT NULL,
  account_id text NOT NULL,
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role, account_id)
);

REVOKE ALL ON TABLE public.school_portal_credentials FROM PUBLIC, anon, authenticated;
ALTER TABLE public.school_portal_credentials ENABLE ROW LEVEL SECURITY;

-- Private server-side portal sessions (12-hour signed tokens)
CREATE TABLE IF NOT EXISTS public.portal_sessions (
  token text PRIMARY KEY,
  role text NOT NULL,
  account_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.portal_sessions FROM PUBLIC, anon, authenticated;
ALTER TABLE public.portal_sessions ENABLE ROW LEVEL SECURITY;

-- Internal helper to migrate legacy v1: PortalCredential tokens cleanly into bcrypt hashes
CREATE OR REPLACE FUNCTION public._decode_portal_cred(p_token text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_bytes bytea;
  v_len int;
  v_i int;
BEGIN
  IF p_token IS NULL OR left(p_token, 3) <> 'v1:' THEN
    RETURN '';
  END IF;
  v_bytes := decode(substring(p_token FROM 4), 'base64');
  v_len := octet_length(v_bytes);
  IF v_len = 0 THEN
    RETURN '';
  END IF;
  FOR v_i IN 0..(v_len - 1) LOOP
    v_bytes := set_byte(v_bytes, v_i, get_byte(v_bytes, v_i) # 90);
  END LOOP;
  RETURN convert_from(v_bytes, 'UTF8');
EXCEPTION WHEN OTHERS THEN
  RETURN '';
END;
$$;
REVOKE ALL ON FUNCTION public._decode_portal_cred(text) FROM PUBLIC, anon, authenticated;

-- Migrate any existing accounts into school_portal_credentials and scrub JSON password fields
DO $$
DECLARE
  r RECORD;
  v_pwd text;
BEGIN
  FOR r IN
    SELECT collection, doc_id, data
    FROM public.school_portal_records
    WHERE collection IN ('teachers', 'students')
  LOOP
    v_pwd := COALESCE(
      NULLIF(trim(r.data->>'Password'), ''),
      NULLIF(trim(r.data->>'password'), ''),
      NULLIF(trim(public._decode_portal_cred(r.data->>'PortalCredential')), '')
    );

    IF v_pwd IS NULL THEN
      IF r.collection = 'teachers' THEN
        IF lower(COALESCE(r.data->>'Role', '')) = 'admin' OR lower(r.doc_id) = 'admin' THEN
          v_pwd := 'admin';
        ELSE
          v_pwd := 'password123';
        END IF;
      ELSE
        v_pwd := 'password';
      END IF;
    END IF;

    INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
    VALUES (
      CASE WHEN r.collection = 'teachers' THEN 'staff' ELSE 'student' END,
      r.doc_id,
      crypt(v_pwd, gen_salt('bf')),
      now()
    )
    ON CONFLICT (role, account_id) DO NOTHING;
  END LOOP;

  UPDATE public.school_portal_records
  SET data = data - 'Password' - 'password' - 'PortalCredential'
  WHERE collection IN ('teachers', 'students')
    AND (data ? 'Password' OR data ? 'password' OR data ? 'PortalCredential');
END $$;

-- Trigger ensures raw or encoded passwords are never stored in school_portal_records
CREATE OR REPLACE FUNCTION public.strip_portal_credential_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.collection IN ('teachers', 'students') THEN
    NEW.data := COALESCE(NEW.data, '{}'::jsonb) - 'Password' - 'password' - 'PortalCredential';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_strip_portal_credentials ON public.school_portal_records;
CREATE TRIGGER trg_strip_portal_credentials
  BEFORE INSERT OR UPDATE ON public.school_portal_records
  FOR EACH ROW
  EXECUTE FUNCTION public.strip_portal_credential_fields();

-- Auth status probe
CREATE OR REPLACE FUNCTION public.portal_auth_status()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('hardened', true);
$$;
REVOKE ALL ON FUNCTION public.portal_auth_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portal_auth_status() TO anon, authenticated;

-- Server-side login verification with bcrypt + 12h session issuance
CREATE OR REPLACE FUNCTION public.verify_portal_login(
  p_role text,
  p_identifier text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(COALESCE(p_identifier, ''));
  v_pwd text := trim(COALESCE(p_password, ''));
  v_norm text := regexp_replace(lower(v_clean), '[[:space:]._-]', '', 'g');
  v_student_norm text := regexp_replace(lower(v_clean), '[[:space:]/_-]', '', 'g');
  v_doc_id text := NULL;
  v_account jsonb := NULL;
  v_stored_hash text := NULL;
  v_default_pwd text := NULL;
  v_session_role text := NULL;
  v_token text := NULL;
  v_expires timestamptz := now() + interval '12 hours';
  v_has_any_admin boolean := false;
BEGIN
  IF v_clean = '' OR v_pwd = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF lower(COALESCE(p_role, '')) = 'staff' THEN
    IF lower(v_clean) = 'admin' THEN
      SELECT r.doc_id, r.data INTO v_doc_id, v_account
      FROM public.school_portal_records r
      WHERE r.collection = 'teachers'
        AND (
          (lower(COALESCE(r.data->>'Username', '')) = 'admin' AND lower(COALESCE(r.data->>'Role', '')) = 'admin')
          OR lower(COALESCE(r.data->>'Username', '')) = 'admin'
          OR lower(r.doc_id) = 'admin'
        )
      ORDER BY CASE WHEN lower(COALESCE(r.data->>'Role', '')) = 'admin' THEN 0 ELSE 1 END
      LIMIT 1;

      IF v_doc_id IS NULL THEN
        SELECT EXISTS(
          SELECT 1 FROM public.school_portal_records
          WHERE collection = 'teachers' AND lower(COALESCE(data->>'Role', '')) = 'admin'
        ) INTO v_has_any_admin;

        IF NOT v_has_any_admin THEN
          IF v_pwd = 'admin' THEN
            v_token := encode(gen_random_bytes(32), 'hex');
            INSERT INTO public.portal_sessions (token, role, account_id, expires_at)
            VALUES (v_token, 'admin', 'admin', v_expires);
            RETURN jsonb_build_object(
              'ok', true,
              'token', v_token,
              'expires_at', v_expires,
              'doc_id', 'admin',
              'account', jsonb_build_object(
                'Username', 'admin',
                'ClassAssigned', 'Admin',
                'FullName', 'Portal Administrator',
                'Role', 'admin'
              )
            );
          ELSE
            RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
          END IF;
        ELSE
          RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
        END IF;
      END IF;
    ELSE
      SELECT r.doc_id, r.data INTO v_doc_id, v_account
      FROM public.school_portal_records r
      WHERE r.collection = 'teachers'
        AND (
          lower(COALESCE(r.data->>'Username', '')) = lower(v_clean)
          OR lower(r.doc_id) = lower(regexp_replace(v_clean, '[^a-zA-Z0-9]', '_', 'g'))
        )
      LIMIT 1;

      IF v_doc_id IS NULL THEN
        SELECT r.doc_id, r.data INTO v_doc_id, v_account
        FROM public.school_portal_records r
        WHERE r.collection = 'teachers'
          AND lower(COALESCE(r.data->>'Role', '')) <> 'admin'
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(COALESCE(r.data->'PreviousUsernames', '[]'::jsonb)) elem
            WHERE lower(elem) = lower(v_clean)
          )
        LIMIT 1;
      END IF;

      IF v_doc_id IS NULL THEN
        SELECT r.doc_id, r.data INTO v_doc_id, v_account
        FROM public.school_portal_records r
        WHERE r.collection = 'teachers'
          AND lower(COALESCE(r.data->>'Role', '')) <> 'admin'
          AND (
            regexp_replace(lower(COALESCE(r.data->>'ClassAssigned', '')), '[[:space:]._-]', '', 'g') = regexp_replace(v_norm, '^teacher', '')
            OR ('teacher_' || regexp_replace(lower(COALESCE(r.data->>'ClassAssigned', '')), '[[:space:]._-]', '', 'g')) = lower(v_clean)
          )
        LIMIT 1;
      END IF;
    END IF;

    IF v_doc_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;

    v_session_role := CASE
      WHEN lower(COALESCE(v_account->>'Role', '')) = 'admin' OR lower(COALESCE(v_account->>'Username', '')) = 'admin' THEN 'admin'
      ELSE 'teacher'
    END;

    SELECT c.password_hash INTO v_stored_hash
    FROM public.school_portal_credentials c
    WHERE c.role = 'staff' AND c.account_id = v_doc_id;

    IF v_stored_hash IS NULL THEN
      v_default_pwd := CASE WHEN v_session_role = 'admin' THEN 'admin' ELSE 'password123' END;
      IF v_pwd <> v_default_pwd THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
      END IF;
      INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
      VALUES ('staff', v_doc_id, crypt(v_pwd, gen_salt('bf')), now())
      ON CONFLICT (role, account_id) DO NOTHING;
    ELSE
      IF crypt(v_pwd, v_stored_hash) <> v_stored_hash THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
      END IF;
    END IF;

    DELETE FROM public.portal_sessions WHERE expires_at < now();
    v_token := encode(gen_random_bytes(32), 'hex');
    INSERT INTO public.portal_sessions (token, role, account_id, expires_at)
    VALUES (v_token, v_session_role, v_doc_id, v_expires);

    RETURN jsonb_build_object(
      'ok', true,
      'token', v_token,
      'expires_at', v_expires,
      'doc_id', v_doc_id,
      'account', v_account - 'Password' - 'password' - 'PortalCredential'
    );
  ELSIF lower(COALESCE(p_role, '')) = 'student' THEN
    SELECT r.doc_id, r.data INTO v_doc_id, v_account
    FROM public.school_portal_records r
    WHERE r.collection = 'students'
      AND (
        regexp_replace(lower(COALESCE(r.data->>'StudentID', '')), '[[:space:]/_-]', '', 'g') = v_student_norm
        OR lower(COALESCE(r.data->>'StudentID', '')) = lower(v_clean)
        OR lower(r.doc_id) = lower(regexp_replace(v_clean, '[^a-zA-Z0-9]', '_', 'g'))
      )
    LIMIT 1;

    IF v_doc_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;

    SELECT c.password_hash INTO v_stored_hash
    FROM public.school_portal_credentials c
    WHERE c.role = 'student' AND c.account_id = v_doc_id;

    IF v_stored_hash IS NULL THEN
      IF v_pwd <> 'password' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
      END IF;
      INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
      VALUES ('student', v_doc_id, crypt(v_pwd, gen_salt('bf')), now())
      ON CONFLICT (role, account_id) DO NOTHING;
    ELSE
      IF crypt(v_pwd, v_stored_hash) <> v_stored_hash THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
      END IF;
    END IF;

    DELETE FROM public.portal_sessions WHERE expires_at < now();
    v_token := encode(gen_random_bytes(32), 'hex');
    INSERT INTO public.portal_sessions (token, role, account_id, expires_at)
    VALUES (v_token, 'student', v_doc_id, v_expires);

    RETURN jsonb_build_object(
      'ok', true,
      'token', v_token,
      'expires_at', v_expires,
      'doc_id', v_doc_id,
      'account', v_account - 'Password' - 'password' - 'PortalCredential'
    );
  END IF;

  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;
REVOKE ALL ON FUNCTION public.verify_portal_login(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_portal_login(text, text, text) TO anon, authenticated;

-- Verify active session token
CREATE OR REPLACE FUNCTION public.verify_portal_session(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sess RECORD;
BEGIN
  SELECT token, role, account_id, expires_at INTO v_sess
  FROM public.portal_sessions
  WHERE token = trim(COALESCE(p_token, '')) AND expires_at > now();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'role', v_sess.role,
    'account_id', v_sess.account_id,
    'expires_at', v_sess.expires_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.verify_portal_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_portal_session(text) TO anon, authenticated;

-- Logout session revocation
CREATE OR REPLACE FUNCTION public.portal_logout(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.portal_sessions WHERE token = trim(COALESCE(p_token, ''));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.portal_logout(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portal_logout(text) TO anon, authenticated;

-- User self-service password change (requires active session + matching current password)
CREATE OR REPLACE FUNCTION public.change_own_portal_password(
  p_token text,
  p_current_password text,
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess RECORD;
  v_cred_role text;
  v_stored_hash text;
  v_curr text := trim(COALESCE(p_current_password, ''));
  v_next text := trim(COALESCE(p_new_password, ''));
BEGIN
  SELECT token, role, account_id, expires_at INTO v_sess
  FROM public.portal_sessions
  WHERE token = trim(COALESCE(p_token, '')) AND expires_at > now();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Session expired. Please sign in again.');
  END IF;

  IF length(v_next) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'message', 'New password must be at least 4 characters long.');
  END IF;

  v_cred_role := CASE WHEN v_sess.role = 'student' THEN 'student' ELSE 'staff' END;

  SELECT password_hash INTO v_stored_hash
  FROM public.school_portal_credentials
  WHERE role = v_cred_role AND account_id = v_sess.account_id;

  IF v_stored_hash IS NOT NULL AND crypt(v_curr, v_stored_hash) <> v_stored_hash THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Current password does not match.');
  END IF;

  INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
  VALUES (v_cred_role, v_sess.account_id, crypt(v_next, gen_salt('bf')), now())
  ON CONFLICT (role, account_id)
  DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.change_own_portal_password(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_own_portal_password(text, text, text) TO anon, authenticated;

-- Admin-only credential setter (single account)
CREATE OR REPLACE FUNCTION public.admin_set_portal_credential(
  p_token text,
  p_target_role text,
  p_target_account_id text,
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess RECORD;
  v_role text := CASE WHEN lower(COALESCE(p_target_role, '')) = 'student' THEN 'student' ELSE 'staff' END;
  v_account_id text := trim(COALESCE(p_target_account_id, ''));
  v_pwd text := trim(COALESCE(p_new_password, ''));
BEGIN
  SELECT token, role, account_id, expires_at INTO v_sess
  FROM public.portal_sessions
  WHERE token = trim(COALESCE(p_token, '')) AND expires_at > now();

  IF NOT FOUND OR v_sess.role <> 'admin' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Active administrator session required to modify credentials.');
  END IF;

  IF v_account_id = '' OR v_pwd = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Target account ID and non-empty password are required.');
  END IF;

  INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
  VALUES (v_role, v_account_id, crypt(v_pwd, gen_salt('bf')), now())
  ON CONFLICT (role, account_id)
  DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_portal_credential(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_portal_credential(text, text, text, text) TO anon, authenticated;

-- Admin-only batch credential setter
CREATE OR REPLACE FUNCTION public.admin_batch_set_portal_credentials(
  p_token text,
  p_target_role text,
  p_target_account_ids text[],
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess RECORD;
  v_role text := CASE WHEN lower(COALESCE(p_target_role, '')) = 'student' THEN 'student' ELSE 'staff' END;
  v_pwd text := trim(COALESCE(p_new_password, ''));
  v_hash text;
  v_id text;
BEGIN
  SELECT token, role, account_id, expires_at INTO v_sess
  FROM public.portal_sessions
  WHERE token = trim(COALESCE(p_token, '')) AND expires_at > now();

  IF NOT FOUND OR v_sess.role <> 'admin' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Active administrator session required.');
  END IF;

  IF v_pwd = '' OR p_target_account_ids IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Accounts and password are required.');
  END IF;

  v_hash := crypt(v_pwd, gen_salt('bf'));
  FOREACH v_id IN ARRAY p_target_account_ids LOOP
    IF trim(COALESCE(v_id, '')) <> '' THEN
      INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
      VALUES (v_role, trim(v_id), v_hash, now())
      ON CONFLICT (role, account_id)
      DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_batch_set_portal_credentials(text, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_batch_set_portal_credentials(text, text, text[], text) TO anon, authenticated;

-- Admin-only credential ID rename (keeps existing bcrypt hash when username/StudentID changes)
CREATE OR REPLACE FUNCTION public.admin_rename_credential_account(
  p_token text,
  p_target_role text,
  p_old_account_id text,
  p_new_account_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sess RECORD;
  v_role text := CASE WHEN lower(COALESCE(p_target_role, '')) = 'student' THEN 'student' ELSE 'staff' END;
  v_old text := trim(COALESCE(p_old_account_id, ''));
  v_new text := trim(COALESCE(p_new_account_id, ''));
  v_hash text;
BEGIN
  SELECT token, role, account_id, expires_at INTO v_sess
  FROM public.portal_sessions
  WHERE token = trim(COALESCE(p_token, '')) AND expires_at > now();

  IF NOT FOUND OR v_sess.role <> 'admin' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Active administrator session required.');
  END IF;

  IF v_old = '' OR v_new = '' OR v_old = v_new THEN
    RETURN jsonb_build_object('ok', true);
  END IF;

  SELECT password_hash INTO v_hash
  FROM public.school_portal_credentials
  WHERE role = v_role AND account_id = v_old;

  IF v_hash IS NOT NULL THEN
    INSERT INTO public.school_portal_credentials (role, account_id, password_hash, updated_at)
    VALUES (v_role, v_new, v_hash, now())
    ON CONFLICT (role, account_id)
    DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();

    DELETE FROM public.school_portal_credentials
    WHERE role = v_role AND account_id = v_old;
  END IF;

  IF v_role = 'staff' THEN
    UPDATE public.portal_sessions
    SET account_id = v_new
    WHERE account_id = v_old AND role IN ('admin', 'teacher');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_rename_credential_account(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_rename_credential_account(text, text, text, text) TO anon, authenticated;

-- Mark hardened server-side auth as active so clients detect it via a standard 200 OK read
INSERT INTO public.school_portal_records (collection, doc_id, data, updated_at)
VALUES ('portal_security', 'auth_config', jsonb_build_object('hardened', true, 'version', 1), now())
ON CONFLICT (collection, doc_id)
DO UPDATE SET data = EXCLUDED.data, updated_at = now();`;

export const SUPABASE_HARDENING_SQL = SUPABASE_SETUP_SQL;

// Fallback dummy credentials prevent @supabase/supabase-js from throwing on initialization
export const db: FirestoreLike = {
  client: createClient(
    isConfigured ? supabaseUrl : 'https://placeholder-offline-db.supabase.co',
    isConfigured ? supabaseKey : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder'
  )
};

export const collection = (_db: FirestoreLike, name: string): CollectionReference => ({
  kind: 'collection',
  collection: name
});

export const doc = (_db: FirestoreLike, name: string, id: string): DocumentReference => ({
  kind: 'document',
  collection: name,
  id
});

export const query = (
  source: CollectionReference,
  ...constraints: QueryConstraint[]
): QueryReference => ({
  kind: 'query',
  collection: source.collection,
  constraints
});

export const where = (field: string, operator: '==', value: unknown): QueryConstraint => ({
  field,
  operator,
  value
});

const sourceFor = (source: CollectionReference | QueryReference) => source;

// Safe localStorage persistence helpers for offline or unconfigured mode
function getLocalRows(collectionName: string): Row[] {
  try {
    const raw = safeStorage.getItem(`school_coll_${collectionName}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function saveLocalRows(collectionName: string, rows: Row[]): void {
  try {
    safeStorage.setItem(`school_coll_${collectionName}`, JSON.stringify(rows));
  } catch {}
}

const CREDENTIAL_COLLECTIONS = new Set(['teachers', 'students']);

let hardenedAuthMode = false;

export function setHardenedAuthMode(active: boolean): void {
  hardenedAuthMode = active;
}

export function getHardenedAuthMode(): boolean {
  return hardenedAuthMode;
}

function encodeCredential(password: string): string {
  try {
    const bytes = new TextEncoder().encode(password);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b ^ 0x5a);
    });
    return `v1:${btoa(bin)}`;
  } catch {
    return '';
  }
}

function decodeCredential(token: unknown): string {
  if (typeof token !== 'string' || !token.startsWith('v1:')) return '';
  try {
    const bin = atob(token.slice(3));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i) ^ 0x5a;
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function hydrateCredentialOnRead(collectionName: string, data: any): any {
  if (!data || typeof data !== 'object' || !CREDENTIAL_COLLECTIONS.has(collectionName)) {
    return data;
  }
  if (hardenedAuthMode) {
    const sanitized = { ...data };
    delete sanitized.Password;
    delete sanitized.password;
    delete sanitized.PortalCredential;
    return sanitized;
  }
  const hasPassword = typeof data.Password === 'string' && data.Password.trim().length > 0;
  if (hasPassword) return data;
  const decoded = decodeCredential(data.PortalCredential);
  if (decoded) {
    return { ...data, Password: decoded };
  }
  return data;
}

function prepareCredentialOnWrite(collectionName: string, data: any): any {
  if (!data || typeof data !== 'object' || !CREDENTIAL_COLLECTIONS.has(collectionName)) {
    return data;
  }
  const next = { ...data };
  if (hardenedAuthMode) {
    delete next.Password;
    delete next.password;
    delete next.PortalCredential;
    return next;
  }
  if (typeof next.Password === 'string' && next.Password.trim().length > 0) {
    const encoded = encodeCredential(next.Password.trim());
    if (encoded) {
      next.PortalCredential = encoded;
    }
  }
  return next;
}

const rowsFor = async (
  source: CollectionReference | QueryReference,
  client: SupabaseClient
): Promise<Row[]> => {
  const collName = sourceFor(source).collection;

  if (!isConfigured) {
    let rows = getLocalRows(collName);
    if (source.kind === 'query') {
      rows = rows.filter((r) =>
        source.constraints.every((c) => String(r.data?.[c.field]) === String(c.value))
      );
    }
    return rows;
  }

  const applyConstraints = (request: any) => {
    if (source.kind === 'query') {
      for (const constraint of source.constraints) {
        request = request.eq(`data->>${constraint.field}`, String(constraint.value));
      }
    }
    return request;
  };

  try {
    const PAGE_SIZE = collName === 'students' ? 250 : 500;
    const allRows: Row[] = [];
    let lastDocId: string | null = null;

    while (true) {
      let request = client
        .from('school_portal_records')
        .select('collection, doc_id, data')
        .eq('collection', collName)
        .order('doc_id', { ascending: true })
        .limit(PAGE_SIZE);

      if (lastDocId !== null) {
        request = request.gt('doc_id', lastDocId);
      }

      request = applyConstraints(request);

      const { data, error } = await request;
      if (error) {
        lastSupabaseIssue = classifySupabaseError(error);
        throw error;
      }
      const batch = (data || []) as Row[];
      allRows.push(...batch);
      if (batch.length < PAGE_SIZE) break;

      const nextLastId = batch[batch.length - 1]?.doc_id ?? null;
      if (!nextLastId || nextLastId === lastDocId) break;
      lastDocId = nextLastId;
    }

    return allRows;
  } catch (keysetError) {
    // Fallback to smaller range chunks without ORDER BY if keyset sort timed out
    try {
      const FALLBACK_PAGE_SIZE = 250;
      const fallbackRows: Row[] = [];
      let from = 0;

      while (true) {
        let request = client
          .from('school_portal_records')
          .select('collection, doc_id, data')
          .eq('collection', collName)
          .order('doc_id', { ascending: true })
          .range(from, from + FALLBACK_PAGE_SIZE - 1);

        request = applyConstraints(request);

        const { data, error } = await request;
        if (error) {
          lastSupabaseIssue = classifySupabaseError(error);
          throw error;
        }
        const batch = (data || []) as Row[];
        fallbackRows.push(...batch);
        if (batch.length < FALLBACK_PAGE_SIZE) break;
        from += FALLBACK_PAGE_SIZE;
      }

      return fallbackRows;
    } catch (error) {
      // Never turn a live Supabase outage into an empty login/data result.
      // Local fallback is only valid when the app is intentionally offline.
      lastSupabaseIssue = classifySupabaseError(error || keysetError);
      console.warn('Supabase read failed:', error || keysetError);
      throw error;
    }
  }
};

const snapshot = (rows: Row[]) => {
  const docs = rows.map((row) => {
    const hydratedData = hydrateCredentialOnRead(row.collection, row.data);
    return {
      id: row.doc_id,
      ref: { kind: 'document' as const, collection: row.collection, id: row.doc_id },
      data: () => hydratedData,
      exists: () => true
    };
  });
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    forEach: (callback: (value: (typeof docs)[number]) => void) => docs.forEach(callback)
  };
};

export async function getDocs(source: CollectionReference | QueryReference) {
  return snapshot(await rowsFor(source, db.client));
}
export const getDocsFromServer = getDocs;

export async function getDoc(reference: DocumentReference): Promise<any> {
  const collName = reference.collection;
  const docId = reference.id;

  if (!isConfigured) {
    const rows = getLocalRows(collName);
    const found = rows.find((r) => r.doc_id === docId);
    return {
      id: docId,
      ref: reference,
      exists: () => Boolean(found),
      data: () => found?.data || undefined
    };
  }

  try {
    const { data, error } = await db.client
      .from('school_portal_records')
      .select('collection, doc_id, data')
      .eq('collection', collName)
      .eq('doc_id', docId)
      .maybeSingle();
    if (error) throw error;
    const hydrated = data?.data ? hydrateCredentialOnRead(collName, data.data) : undefined;
    return {
      id: docId,
      ref: reference,
      exists: () => Boolean(data),
      data: () => hydrated
    };
  } catch (error) {
    console.warn('Supabase document read failed:', error);
    throw error;
  }
}

export async function setDoc(
  reference: DocumentReference,
  value: any,
  options?: { merge?: boolean; mustExist?: boolean }
) {
  const collName = reference.collection;
  const docId = reference.id;
  let payload = value;

  const rows = getLocalRows(collName);
  const existingIdx = rows.findIndex((r) => r.doc_id === docId);

  if (options?.merge || options?.mustExist) {
    // A merge must be applied to the REAL stored row. Merging only with this browser's
    // local copy used to overwrite the whole remote row with just the patch
    // (e.g. { Password } or { Class }), wiping StudentID/FullName and making the
    // record vanish from lists and login while its ID stayed "assigned".
    let base: any = existingIdx >= 0 ? rows[existingIdx].data : undefined;
    if (isConfigured) {
      const { data: remote, error } = await db.client
        .from('school_portal_records')
        .select('data')
        .eq('collection', collName)
        .eq('doc_id', docId)
        .maybeSingle();
      if (error) throw error; // never write a partial patch over a row we could not read
      base = remote?.data || undefined;
    }
    if (options?.mustExist && !base) return; // update() on a missing doc must not create a ghost row
    payload = { ...(base || {}), ...value };
  }

  payload = prepareCredentialOnWrite(collName, payload);

  const updatedRow: Row = {
    collection: collName,
    doc_id: docId,
    data: payload,
    updated_at: new Date().toISOString()
  };

  if (isConfigured) {
    const { error } = await db.client.from('school_portal_records').upsert(
      {
        collection: collName,
        doc_id: docId,
        data: payload,
        updated_at: updatedRow.updated_at
      },
      { onConflict: 'collection,doc_id' }
    );
    if (error) {
      lastSupabaseIssue = classifySupabaseError(error);
      throw error;
    }
    lastSupabaseIssue = null;
  }

  if (existingIdx >= 0) {
    rows[existingIdx] = updatedRow;
  } else {
    rows.push(updatedRow);
  }
  saveLocalRows(collName, rows);
}

export async function deleteDoc(reference: DocumentReference) {
  const collName = reference.collection;
  const docId = reference.id;

  const rows = getLocalRows(collName).filter((r) => r.doc_id !== docId);
  saveLocalRows(collName, rows);

  if (!isConfigured) return;

  try {
    const { error } = await db.client
      .from('school_portal_records')
      .delete()
      .eq('collection', collName)
      .eq('doc_id', docId);
    if (error) console.warn('Supabase delete notice:', error.message);
  } catch (err) {
    console.warn('Supabase delete fallback to local storage:', err);
  }
}

export function serverTimestamp() {
  return new Date().toISOString();
}

export const Timestamp = {
  now: () => ({ toDate: () => new Date(), toMillis: () => Date.now() })
};

export function writeBatch(_db: FirestoreLike) {
  type BatchOp =
    | { kind: 'set'; reference: DocumentReference; value: any; options?: { merge?: boolean; mustExist?: boolean } }
    | { kind: 'delete'; reference: DocumentReference };
  const operations: BatchOp[] = [];

  return {
    set: (reference: DocumentReference, value: any, options?: { merge?: boolean }) =>
      operations.push({ kind: 'set', reference, value, options }),
    update: (reference: DocumentReference, value: any) =>
      operations.push({ kind: 'set', reference, value, options: { merge: true, mustExist: true } }),
    delete: (reference: DocumentReference) =>
      operations.push({ kind: 'delete', reference }),
    commit: async () => {
      if (operations.length === 0) return;

      if (!isConfigured) {
        for (const op of operations) {
          if (op.kind === 'delete') {
            await deleteDoc(op.reference);
          } else {
            await setDoc(op.reference, op.value, op.options);
          }
        }
        return;
      }

      // Group consecutive/similar operations efficiently: deletes first, then batched upserts
      const deletes = operations.filter((op): op is Extract<BatchOp, { kind: 'delete' }> => op.kind === 'delete');
      const sets = operations.filter((op): op is Extract<BatchOp, { kind: 'set' }> => op.kind === 'set');

      for (const op of deletes) {
        await deleteDoc(op.reference);
      }

      if (sets.length === 0) return;

      // Deduplicate sets by collection+id (last write wins), preserving merge flags
      const byKey = new Map<string, Extract<BatchOp, { kind: 'set' }>>();
      for (const op of sets) {
        byKey.set(`${op.reference.collection}::${op.reference.id}`, op);
      }
      const uniqueSets = Array.from(byKey.values());

      // Fetch existing remote rows in chunks for any merge/mustExist operations
      const mergeOps = uniqueSets.filter((op) => op.options?.merge || op.options?.mustExist);
      const remoteExisting = new Map<string, any>();

      if (mergeOps.length > 0) {
        const byColl = new Map<string, string[]>();
        for (const op of mergeOps) {
          const arr = byColl.get(op.reference.collection) || [];
          arr.push(op.reference.id);
          byColl.set(op.reference.collection, arr);
        }

        for (const [collName, docIds] of byColl.entries()) {
          for (let i = 0; i < docIds.length; i += 100) {
            const idChunk = docIds.slice(i, i + 100);
            const { data, error } = await db.client
              .from('school_portal_records')
              .select('doc_id, data')
              .eq('collection', collName)
              .in('doc_id', idChunk);
            if (error) {
              lastSupabaseIssue = classifySupabaseError(error);
              throw error;
            }
            (data || []).forEach((r: any) => {
              remoteExisting.set(`${collName}::${r.doc_id}`, r.data);
            });
          }
        }
      }

      const nowIso = new Date().toISOString();
      const rowsToUpsert: Row[] = [];
      const localUpdatesByColl = new Map<string, Row[]>();

      for (const op of uniqueSets) {
        const key = `${op.reference.collection}::${op.reference.id}`;
        let payload = op.value;
        if (op.options?.merge || op.options?.mustExist) {
          const base = remoteExisting.get(key);
          if (op.options?.mustExist && !base) continue;
          payload = { ...(base || {}), ...op.value };
        }
        payload = prepareCredentialOnWrite(op.reference.collection, payload);
        const row: Row = {
          collection: op.reference.collection,
          doc_id: op.reference.id,
          data: payload,
          updated_at: nowIso
        };
        rowsToUpsert.push(row);
        const list = localUpdatesByColl.get(op.reference.collection) || [];
        list.push(row);
        localUpdatesByColl.set(op.reference.collection, list);
      }

      // Chunked upsert (50 rows per request) — stops immediately on permission/schema error
      for (let i = 0; i < rowsToUpsert.length; i += 50) {
        const chunk = rowsToUpsert.slice(i, i + 50);
        const { error } = await db.client
          .from('school_portal_records')
          .upsert(chunk, { onConflict: 'collection,doc_id' });
        if (error) {
          lastSupabaseIssue = classifySupabaseError(error);
          throw error;
        }
      }

      lastSupabaseIssue = null;

      // Sync local cache after successful remote commit
      for (const [collName, updatedRows] of localUpdatesByColl.entries()) {
        const existingLocal = getLocalRows(collName);
        const localMap = new Map<string, Row>();
        existingLocal.forEach((r) => localMap.set(r.doc_id, r));
        updatedRows.forEach((r) => localMap.set(r.doc_id, r));
        saveLocalRows(collName, Array.from(localMap.values()));
      }
    }
  };
}

export async function runTransaction(
  _db: FirestoreLike,
  callback: (transaction: { get: typeof getDoc; set: typeof setDoc }) => Promise<any>
): Promise<any> {
  const transaction = { get: getDoc, set: setDoc };
  return callback(transaction);
}

export function onSnapshot(
  source: CollectionReference | QueryReference,
  next: (value: ReturnType<typeof snapshot>) => void,
  error?: (reason: unknown) => void
) {
  let active = true;
  const poll = async () => {
    try {
      if (active) next(await getDocs(source));
    } catch (reason) {
      error?.(reason);
    }
  };
  void poll();
  if (typeof window !== 'undefined') {
    const timer = window.setInterval(poll, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }
  return () => {
    active = false;
  };
}

export function handleSupabaseError(
  error: unknown,
  operationType: string,
  path: string | null
) {
  console.warn('Database operation notice:', {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  });
}

export default db;
