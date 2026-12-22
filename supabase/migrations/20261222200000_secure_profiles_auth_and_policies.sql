ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_user_id uuid;

UPDATE public.profiles AS profile
SET auth_user_id = profile.id
WHERE profile.auth_user_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM auth.users AS auth_user
    WHERE auth_user.id = profile.id
  );

CREATE UNIQUE INDEX IF NOT EXISTS profiles_auth_user_id_key
  ON public.profiles (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.legacy_login_credentials (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  password_hash text NOT NULL
);

ALTER TABLE public.legacy_login_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.legacy_login_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legacy_login_credentials TO service_role;

CREATE TABLE IF NOT EXISTS public.legacy_login_rate_limits (
  identifier_hash text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  attempt_count integer NOT NULL
);

ALTER TABLE public.legacy_login_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS legacy_login_rate_limits_window_started_at_idx
  ON public.legacy_login_rate_limits (window_started_at);
REVOKE ALL ON TABLE public.legacy_login_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.legacy_login_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_legacy_login_attempt(p_identifier_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  attempt_window timestamptz;
  attempts integer;
BEGIN
  IF p_identifier_hash IS NULL OR BTRIM(p_identifier_hash) = '' THEN
    RETURN false;
  END IF;

  INSERT INTO public.legacy_login_rate_limits (
    identifier_hash,
    window_started_at,
    attempt_count
  )
  VALUES (p_identifier_hash, now(), 1)
  ON CONFLICT (identifier_hash)
  DO UPDATE SET
    window_started_at = CASE
      WHEN public.legacy_login_rate_limits.window_started_at <= now() - interval '10 minutes'
        THEN now()
      ELSE public.legacy_login_rate_limits.window_started_at
    END,
    attempt_count = CASE
      WHEN public.legacy_login_rate_limits.window_started_at <= now() - interval '10 minutes'
        THEN 1
      ELSE public.legacy_login_rate_limits.attempt_count + 1
    END
  RETURNING window_started_at, attempt_count INTO attempt_window, attempts;

  RETURN attempt_window > now() - interval '10 minutes' AND attempts <= 10;
END
$function$;

REVOKE ALL ON FUNCTION public.consume_legacy_login_attempt(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_legacy_login_attempt(text) TO service_role;

CREATE OR REPLACE FUNCTION public.clear_legacy_login_credential()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  DELETE FROM public.legacy_login_credentials AS credential
  USING public.profiles AS profile
  WHERE credential.profile_id = profile.id
    AND (
      profile.auth_user_id = auth.uid()
      OR profile.id = auth.uid()
    )
$function$;

REVOKE ALL ON FUNCTION public.clear_legacy_login_credential() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_legacy_login_credential() TO authenticated;

INSERT INTO public.legacy_login_credentials (profile_id, password_hash)
SELECT profile.id, profile.password::text
FROM public.profiles AS profile
WHERE profile.password IS NOT NULL
  AND BTRIM(profile.password::text) <> ''
ON CONFLICT (profile_id) DO NOTHING;

UPDATE public.profiles
SET password = ''
WHERE password IS NOT NULL
  AND BTRIM(password::text) <> '';

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.current_owner_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT CASE
    WHEN LOWER(BTRIM(COALESCE(profile.role, ''))) = 'owner'
      THEN COALESCE(NULLIF(BTRIM(profile.owner_id::text), ''), profile.id::text)
    ELSE NULLIF(BTRIM(profile.owner_id::text), '')
  END
  FROM public.profiles AS profile
  WHERE profile.auth_user_id = auth.uid()
     OR profile.id = auth.uid()
  ORDER BY (profile.auth_user_id = auth.uid()) DESC
  LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public.current_owner_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_owner_id() TO authenticated, service_role;

DROP POLICY IF EXISTS product_categories_owner_access ON public.product_categories;
CREATE POLICY product_categories_owner_access
ON public.product_categories
FOR ALL
TO authenticated
USING (owner_id = public.current_owner_id())
WITH CHECK (owner_id = public.current_owner_id());

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT LOWER(BTRIM(profile.role))
  FROM public.profiles AS profile
  WHERE profile.auth_user_id = auth.uid()
     OR profile.id = auth.uid()
  ORDER BY (profile.auth_user_id = auth.uid()) DESC
  LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owner_id_is_unclaimed(p_owner_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT NULLIF(BTRIM(p_owner_id), '') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.owner_id::text = p_owner_id
        AND LOWER(BTRIM(COALESCE(profile.role, ''))) = 'owner'
    )
$function$;

REVOKE ALL ON FUNCTION public.owner_id_is_unclaimed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_id_is_unclaimed(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prevent_profile_auth_link_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF (
    OLD.id IS DISTINCT FROM NEW.id
    OR OLD.auth_user_id IS DISTINCT FROM NEW.auth_user_id
  )
    AND current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Profile identity can only be changed by a trusted server.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS profiles_identity_immutable ON public.profiles;
CREATE TRIGGER profiles_identity_immutable
BEFORE UPDATE OF id, auth_user_id ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_profile_auth_link_change();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $migration$
DECLARE
  existing_policy record;
BEGIN
  FOR existing_policy IN
    SELECT p.polname
    FROM pg_policy AS p
    WHERE p.polrelid = 'public.profiles'::regclass
  LOOP
    EXECUTE format('DROP POLICY %I ON public.profiles', existing_policy.polname);
  END LOOP;
END
$migration$;

CREATE POLICY profiles_select_same_owner
ON public.profiles
FOR SELECT
TO authenticated
USING (
  id = auth.uid()
  OR auth_user_id = auth.uid()
  OR owner_id::text = public.current_owner_id()
);

CREATE POLICY profiles_insert_same_owner
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (
  (
    id = auth.uid()
    AND auth_user_id = auth.uid()
    AND LOWER(BTRIM(COALESCE(role, ''))) = 'owner'
    AND public.owner_id_is_unclaimed(owner_id::text)
  )
  OR (
    owner_id::text = public.current_owner_id()
    AND LOWER(BTRIM(COALESCE(role, ''))) <> 'owner'
    AND public.current_user_role() IN ('owner', 'admin')
  )
);

CREATE POLICY profiles_update_same_owner
ON public.profiles
FOR UPDATE
TO authenticated
USING (
  id = auth.uid()
  OR auth_user_id = auth.uid()
  OR (
    owner_id::text = public.current_owner_id()
    AND public.current_user_role() IN ('owner', 'admin')
  )
)
WITH CHECK (
  (
    id = auth.uid()
    AND auth_user_id = auth.uid()
    AND COALESCE(NULLIF(BTRIM(owner_id::text), ''), id::text)
      = public.current_owner_id()
    AND LOWER(BTRIM(COALESCE(role, ''))) = 'owner'
  )
  OR (
    auth_user_id = auth.uid()
    AND owner_id::text = public.current_owner_id()
    AND LOWER(BTRIM(COALESCE(role, ''))) <> 'owner'
  )
  OR (
    owner_id::text = public.current_owner_id()
    AND LOWER(BTRIM(COALESCE(role, ''))) <> 'owner'
    AND public.current_user_role() IN ('owner', 'admin')
  )
);

CREATE POLICY profiles_delete_same_owner
ON public.profiles
FOR DELETE
TO authenticated
USING (
  owner_id::text = public.current_owner_id()
  AND LOWER(BTRIM(COALESCE(role, ''))) <> 'owner'
  AND public.current_user_role() IN ('owner', 'admin')
);

NOTIFY pgrst, 'reload schema';
