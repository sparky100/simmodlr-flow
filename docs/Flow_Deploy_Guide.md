# Flow deploy guide

How changes reach the live Flow site, and the few steps that are still manual.
Written for the person running the live service, at a desktop with the
[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) installed and signed in.

Flow, Loop and Lens share one Supabase project (ref `znkknldzdfajcrpabtmg`). A
database or `llm-proxy` change affects all three apps, so check all three.

## 1. What goes live when you merge

| Part | How it goes live | Your step |
|---|---|---|
| The Flow web app (`src/`, `public/`) | Merging to `main` triggers Cloudflare Pages, which builds and publishes it. The "Cloudflare Pages" check on a commit shows the result. | None. |
| Edge functions (`supabase/functions/`) | **Not automatic.** `.github/workflows/deploy-functions.yml` is meant to deploy them on merge, but it fails because its `SUPABASE_ACCESS_TOKEN` secret is empty. | Deploy by hand (section 2). |
| Database changes (`supabase/migrations/`) | **Not automatic.** | Apply by hand (section 3). |
| Loop and Lens | Their own repos and deploys. | Only when a change in Flow needs them (for example a Help prompt, section 2). |

When one change has several parts, follow the order given with the change (the
PR description or its live-steps note). If none is given, work out which side
can accept the other's old version, and deploy that side second. If you are
unsure, ask before deploying. For example, the feedback email change needed the
function deployed first: the database trigger was changed to call it without a
token, so if the database went first, the live function would reject the call
and emails would be lost silently. The PR description should say which parts it
contains.

## 2. Deploying edge functions

Always start from an up-to-date `main`. An old folder once put a stale
`llm-proxy` live.

```bash
git checkout main && git pull --ff-only && git log -1 --oneline
```

The last line must show the merge you expect. Then deploy only what changed:

```bash
supabase functions deploy llm-proxy        --project-ref znkknldzdfajcrpabtmg
supabase functions deploy results-api      --project-ref znkknldzdfajcrpabtmg --no-verify-jwt
supabase functions deploy notify-feedback  --project-ref znkknldzdfajcrpabtmg --no-verify-jwt
supabase functions deploy notify-new-signup --project-ref znkknldzdfajcrpabtmg --no-verify-jwt
supabase functions deploy import-model     --project-ref znkknldzdfajcrpabtmg
```

`--no-verify-jwt` matters: those three functions check their caller themselves
and must be deployed with the platform's JWT check off (`supabase/config.toml`
lists them for the same reason). Deploying without the flag silently turns the
check back on and callers get 401.

**Help prompts.** `llm-proxy` recognises each app's Help prompt by its hash
(`supabase/functions/llm-proxy/helpPromptHashes.ts`). If a change alters Flow's
Help prompt or a guide that feeds it, or the Help prompt in Loop or Lens:

1. Run `node scripts/help-prompt-hashes.mjs --loop ../sd-studio --lens ../lens` from this repo (drop an option if you don't have that repo checked out).
2. Add the new hash to `helpPromptHashes.ts`. Keep older hashes while older builds are still live.
3. Merge, then redeploy `llm-proxy`.

Until then Help in that app is treated as an ordinary AI request, so it counts
against limits and own-key rules.

**Secrets** (`RESEND_API_KEY`, `WEBHOOK_SECRET`, AI provider keys and so on) live
in Supabase, under Edge Functions, Secrets. They never go in the repository.
`.env.example` lists the names only.

## 3. Running database changes safely

Do not run `supabase db push`. The live migration history uses different
version numbers from the filenames in `supabase/migrations/` (for example
`weekly_patterns` is `20261226113607` live and `20261226090000` in the repo),
so it would try to re-apply old files to a database Loop and Lens also use.

Instead:

1. Read the migration and `supabase/migrations/README.md` for any ordering note (some migrations must go before a build, some after).
2. Open the Supabase dashboard, Advisors, and note the Security and Performance findings.
3. In the SQL editor, paste the **whole** migration file in one go, so it runs as one transaction, and run it.
4. Check the advisors again. There should be no new findings.
5. Confirm it took: for example, run `select * from <new table> limit 1;` or call the new function.

If a migration and a function change belong together, use the order given with
the change (see section 1).

## 4. Checking it worked, and going back

**Web app.** The About box shows the build's commit. It should match `main`.

**After any function or database change**, in each of Flow, Loop and Lens:

- Sign in, open a model and run it.
- Ask Help a question.
- Run one AI request.

**Functions.** Compare what is live with `main`: in the Supabase dashboard,
Edge Functions, open the function and compare its files with the repository at
the commit you deployed. Version numbers rise with every deploy, so note the new
one.

**Going back**

- *Web app:* in the Cloudflare Pages dashboard, open the project's deployments and roll back to the previous one. Or revert the PR on GitHub and merge the revert.
- *A function:* check out the last good commit, then run the same `supabase functions deploy` command with the same flag. Copies of earlier `llm-proxy` versions are kept in the project files (`llm-proxy-backup/`).
- *A migration:* migrations go forward only. To undo one, write a new migration that reverses it and apply it as in section 3. Take care before anything that drops data.

## 5. Tests and CI

The pull request checks (typecheck, lint, Vitest, build, Deno function tests)
are separate from deploying. They passing does not mean anything is live.
