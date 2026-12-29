# OpenJarvis Cloud Skills backend

This folder contains the first cloud Skill Builder backend. The mobile app is a GitHub Pages PWA; it cannot safely store a shared OpenRouter secret or provide cross-device persistence by itself.

## Supabase setup
1. Create a Supabase project.
2. In SQL Editor, run `supabase/schema.sql`.
3. Enable **Anonymous Sign-Ins** in Authentication → Providers → Anonymous (or replace this with a proper email login before public launch).
4. Deploy the Edge Function:
   ```sh
   supabase functions deploy skills
   ```
5. Set the function secret (never commit it):
   ```sh
   supabase secrets set OPENROUTER_API_KEY=sk-or-v1-...
   ```
6. Configure the mobile app with the Supabase project URL and publishable/anon key. These two values are intended for the client; the OpenRouter key is not.

## API actions
POST to `/functions/v1/skills` with a Supabase user access token:
- `{ "action": "list" }`
- `{ "action": "get", "id": "..." }`
- `{ "action": "build", "request": "...", "model": "anthropic/claude-sonnet-5.6" }`
- `{ "action": "improve", "request": "feedback", "skill": { ... } }`
- `{ "action": "save", "skill": { ... } }`

The builder returns a reviewed draft and test cases; it does not save automatically. The user must approve a draft before saving. Skills are stored per authenticated user under row-level security.

## Current MVP boundary
The first version creates and reviews reusable instruction-based skills and stores them in the cloud. It does not execute arbitrary generated code, browse the web independently, or control the phone. Real tool integrations and sandboxed execution are separate, permissioned additions.
