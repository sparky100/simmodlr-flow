-- Suspended users are locked out of Flow data in the database, not only in the
-- app screen. Until now suspension was enforced by the UI (App.jsx) and on some
-- Loop/Lens tables; Flow's own tables had no check, so a suspended account
-- could still read and write through the API.
--
-- Restrictive policies are ANDed with every existing policy, so no existing
-- policy is touched and normal users are unaffected (is_user_suspended returns
-- false for anyone without a profile row or with suspended = false).
-- profiles and feedback are left alone on purpose: a suspended user must still
-- be able to read their own profile to see the suspension screen.
-- Forward-only. Apply in the SQL editor, not with `supabase db push`.

do $$
declare
  t text;
begin
  foreach t in array array[
    'des_models', 'simulation_runs', 'model_versions', 'model_schedules',
    'experiments', 'studies', 'scenarios', 'share_links', 'published_models'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "Suspended users locked out" on public.%I', t);
      execute format(
        'create policy "Suspended users locked out" on public.%I as restrictive for all to authenticated '
        'using ((select public.is_user_suspended((select auth.uid()))) is not true) '
        'with check ((select public.is_user_suspended((select auth.uid()))) is not true)',
        t);
    end if;
  end loop;
end
$$;
