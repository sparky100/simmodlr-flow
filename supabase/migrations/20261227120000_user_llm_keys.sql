-- A user's own AI key (bring your own key) for the shared llm-proxy.
--
-- Flow, Loop and Lens share this database and one sign-in, so one key serves
-- all three. The key itself lives in Supabase Vault, encrypted; this table
-- only records that a key exists and its last four characters, so the app can
-- say "Key set, ends 1234". Nothing in the browser can read the key back, and
-- nothing but the llm-proxy (service role) can read or write it.
--
--   Browser:  select own row (user_id, provider, last4, checked_at) only.
--   Proxy:    save_user_llm_key / get_user_llm_key / remove_user_llm_key,
--             callable by the service role only.

CREATE TABLE IF NOT EXISTS public.user_llm_keys (
  user_id    uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider   text        NOT NULL CHECK (provider IN ('anthropic')),
  secret_id  uuid        NOT NULL,
  last4      text        NOT NULL CHECK (char_length(last4) = 4),
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_llm_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_llm_keys_own_read ON public.user_llm_keys;
CREATE POLICY user_llm_keys_own_read ON public.user_llm_keys
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON public.user_llm_keys FROM anon, authenticated;
-- Column grant: secret_id is never readable from the browser.
GRANT SELECT (user_id, provider, last4, checked_at) ON public.user_llm_keys TO authenticated;

-- Stores or replaces a user's key. Service role only.
CREATE OR REPLACE FUNCTION public.save_user_llm_key(p_user uuid, p_provider text, p_key text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_secret uuid;
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_key IS NULL OR char_length(p_key) < 20 THEN
    RAISE EXCEPTION 'invalid key' USING ERRCODE = '22023';
  END IF;

  SELECT secret_id INTO v_secret FROM public.user_llm_keys WHERE user_id = p_user;
  IF v_secret IS NULL THEN
    v_secret := vault.create_secret(p_key, 'user_llm_key:' || p_user::text, 'User-supplied AI key');
  ELSE
    PERFORM vault.update_secret(v_secret, p_key);
  END IF;

  INSERT INTO public.user_llm_keys (user_id, provider, secret_id, last4, checked_at)
  VALUES (p_user, p_provider, v_secret, right(p_key, 4), now())
  ON CONFLICT (user_id) DO UPDATE
    SET provider = EXCLUDED.provider, secret_id = EXCLUDED.secret_id,
        last4 = EXCLUDED.last4, checked_at = now();
END;
$$;

-- Returns a user's key, or null when none is set. Service role only.
CREATE OR REPLACE FUNCTION public.get_user_llm_key(p_user uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT s.decrypted_secret
      FROM public.user_llm_keys k
      JOIN vault.decrypted_secrets s ON s.id = k.secret_id
     WHERE k.user_id = p_user
  );
END;
$$;

-- Deletes a user's key and its vault secret. Service role only.
CREATE OR REPLACE FUNCTION public.remove_user_llm_key(p_user uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_secret uuid;
BEGIN
  IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT secret_id INTO v_secret FROM public.user_llm_keys WHERE user_id = p_user;
  DELETE FROM public.user_llm_keys WHERE user_id = p_user;
  IF v_secret IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = v_secret;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_user_llm_key(uuid, text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_user_llm_key(uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_user_llm_key(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_user_llm_key(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_user_llm_key(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.remove_user_llm_key(uuid) TO service_role;
