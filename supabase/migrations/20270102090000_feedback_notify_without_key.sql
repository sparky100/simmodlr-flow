-- Feedback notifications without a stored key.
--
-- Until now the function that emails support about new feedback was called by
-- a trigger that carried a long-lived project key (either in the trigger
-- definition or in a database setting), and the function itself never checked
-- who was calling it. This replaces both with the same design as sign-up
-- notifications (20261018090000_notify_new_signup_v2.sql):
--
--   * the trigger posts only the feedback id, with no credentials;
--   * notify-feedback reads the row itself and emails only a row that is a few
--     minutes old and has not been announced before (feedback_notifications),
--     so a forged call can at most announce one real, just-submitted item once
--     and the email text always comes from the database, not the caller;
--   * the function's URL comes from Supabase Vault (secret `project_url`, the
--     same one notify_new_signup uses).
--
-- ORDER WHEN APPLYING TO A LIVE PROJECT
--   1. Deploy the new notify-feedback function with verify_jwt = false
--      (the trigger sends no token).
--   2. Apply this migration. It drops the old webhook trigger
--      "notify-feedback" and the old trigger function, so the key that was in
--      the webhook definition is no longer stored in the database.
--   3. Rotate the project's service role key (Dashboard, Project Settings,
--      API keys) and update anything outside Supabase that uses it.
--
-- The trigger can never block or fail a feedback submission: any error is
-- caught and logged as a warning.
--
-- Security: the function is SECURITY DEFINER with a fixed search_path and no
-- execute for public, anon or authenticated; the new table has RLS enabled and
-- no client access at all.

CREATE TABLE IF NOT EXISTS public.feedback_notifications (
  feedback_id uuid        PRIMARY KEY REFERENCES public.feedback (id) ON DELETE CASCADE,
  notified_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feedback_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback_notifications FROM anon, authenticated;

DROP POLICY IF EXISTS feedback_notifications_no_client_access ON public.feedback_notifications;
CREATE POLICY feedback_notifications_no_client_access ON public.feedback_notifications
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- The Database Webhook that carried the key in its definition.
DROP TRIGGER IF EXISTS "notify-feedback" ON public.feedback;
DROP TRIGGER IF EXISTS feedback_notify_on_insert ON public.feedback;

CREATE OR REPLACE FUNCTION public.notify_feedback_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url' LIMIT 1;
  IF v_url IS NULL THEN
    RAISE LOG 'notify_feedback_insert: vault secret project_url not set; skipping';
    RETURN NEW;
  END IF;
  PERFORM net.http_post(
    url     := rtrim(v_url, '/') || '/functions/v1/notify-feedback',
    body    := jsonb_build_object('id', NEW.id),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 5000
  );
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notify_feedback_insert: % (feedback not affected)', sqlerrm;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_feedback_insert() FROM PUBLIC, anon, authenticated;

-- The older copy from 20260524053043_feedback_notify_trigger.sql, which read the
-- key from a database setting.
DROP FUNCTION IF EXISTS private.notify_feedback_insert();

CREATE TRIGGER feedback_notify_on_insert
  AFTER INSERT ON public.feedback
  FOR EACH ROW EXECUTE FUNCTION public.notify_feedback_insert();
