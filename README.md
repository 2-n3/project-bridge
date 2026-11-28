# Project Bridge v0.2

A personal project workspace that keeps project knowledge and work history in readable Markdown. The human owns decisions and confirms what is saved. Bridge builds context prompts locally; it does not call a paid AI API.

## Current state

This repository started empty. The app is a fresh v0.2 implementation. It uses external Supabase as its only data source; there is no local demo or mock persistence. Until valid public Supabase URL/key values are configured and the migration is applied, the UI shows a setup screen and does not claim to save data.

## Local setup

Requirements: Node.js 22.6 or newer and pnpm 9+ (npm also works). The version-matched Next.js WebAssembly compiler fallback is included for managed macOS setups that cannot load the unsigned native compiler.

1. Create a Supabase project or use a dedicated empty project.
2. In Supabase SQL Editor, apply `supabase/migrations/202611280001_initial_schema.sql`.
3. In Supabase Authentication settings, enable email/password sign-in and choose whether new accounts need email confirmation.
4. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and the project's **publishable/anon public key**. Never put a service-role key in this app.
5. Install and run:

   ```sh
   pnpm install
   pnpm dev
   ```

Open http://localhost:3000. Register, create a project, capture knowledge or a journal entry, select entries in AI Context, copy/export the prompt, then export the project ZIP. Extract the ZIP and open its folder in Obsidian.

The connection is verified at runtime when sign-in and project queries succeed. This repository has not yet been connected to a real Supabase project, so live persistence, Auth, RLS, and Storage remain unverified until those manual setup steps are done.

## Main workflow

- Create and archive/restore projects.
- Add flexible Markdown entries (knowledge, journal, session, research, decision, question, or another type), tags, and provenance (`user_confirmed`, `ai_proposed`, `unverified`). AI output is never inserted automatically.
- Add and complete tasks.
- Build a project prompt from only the entries selected by the user, project instructions, and open tasks. Copy or download it for ChatGPT, Claude, or Gemini.
- Use Bridge Capture to create a structured capture prompt and paste external AI output back for review before saving.
- Upload private files to Supabase Storage. Download links expire after one minute.
- Export/import Project Bridge ZIP v1. Import validates the archive and shows a preview first. Conflicting UUIDs can be skipped or duplicated under new UUIDs; import never silently overwrites existing records.

## Export format v1

An exported ZIP opens as a normal folder/Obsidian vault:

```text
README.md
manifest.json
PROJECT_CONTEXT.md
AI_INSTRUCTIONS.md
Knowledge/       # when there are knowledge records
Journal/         # when there are journal/session records
Research/        # when there are research/source records
Tasks/           # when there are tasks
Attachments/     # original binary files
```

Each Markdown note has YAML frontmatter containing stable UUID, type, title, date, provenance, and tags. Notes are linked with relative Obsidian links. The JSON manifest records project metadata and each note's path. Original attachment bytes are retained. ZIP v1 import rejects unsupported versions, malformed manifests, absolute/traversal paths, duplicate paths, symlinks, encrypted entries, unsupported compression, ZIP64, more than 250 files, a file over 25 MB, or over 100 MB uncompressed total. It previews before import and does not write archive contents to the server filesystem.

## Security and data ownership

- RLS is enabled for every user-owned table. Project-linked rows are constrained to the same owner.
- The Storage bucket is private; object paths begin with the authenticated user's UUID. Access is limited to that user's folder.
- Only the public Supabase anon/publishable key belongs in the browser. No service-role key is used.
- The SQL migration targets a fresh project and creates the schema; it does not migrate legacy data. Do not apply it to a project with conflicting tables without reviewing it first.

## Tests and checks

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

Automated tests cover archive round-trip for Markdown metadata and binary attachment preservation, zip-slip rejection, and manifest validation. A real Supabase persistence/RLS/Storage test requires configured credentials and a disposable Supabase project; no such credentials were available during initial development.

## Future integration seam

The data model uses stable UUIDs, explicit ownership, flexible entry types, and plain Markdown. This keeps a future versioned API or MCP adapter feasible. No MCP server or ChatGPT plugin is included in this MVP.
