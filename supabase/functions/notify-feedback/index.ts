/**
 * notify-feedback — Supabase Edge Function
 *
 * Emails support@simmodlr.app when feedback is submitted. See handler.ts for how
 * requests are checked. Deploy with verify_jwt = false (the database trigger
 * sends no token; the handler reads the row itself and claims it once).
 */
import { createHandler } from "./handler.ts";

Deno.serve(createHandler({ env: key => Deno.env.get(key), fetch }));
