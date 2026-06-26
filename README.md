# Fan Cam

Fan Cam is a private BeReal-style photo challenge MVP for friends at sporting
events, Fan Fest, watch parties, concerts, and weekend trips.

Friends create or join an invite-code room. The host starts a surprise photo
challenge and everyone has two minutes to capture the moment. Posting unlocks
the live challenge feed, and closed challenges remain visible in the shared
timeline.

## MVP features

- Private room creation with short invite codes
- Host-only challenge controls
- Two-minute challenge windows
- Camera capture with upload fallback
- One submission per member per challenge
- Post-to-unlock live feeds
- Shared room timeline and member roster
- Supabase-backed production mode with Auth, Postgres, Storage, and Realtime

## Getting started

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and create a room. Use another browser or incognito
window to join with the room code. Without Supabase environment variables, the
app uses an in-memory local store for fast development.

## Production setup with Supabase

1. Create a Supabase project.
2. Run `supabase/migrations/0001_fan_cam_schema.sql` in the SQL editor or via
   the Supabase CLI.
3. Enable Auth providers. Email magic links work by default; anonymous sign-in
   is optional but useful for event demos.
4. Copy `.env.example` to `.env.local` and fill:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_AUTH_REDIRECT_URL=
```

When all Supabase values are set, the API automatically switches from the local
memory store to Supabase. Photos are uploaded to the private
`fan-cam-submissions` Storage bucket and feed images are served through signed
URLs.

## Deploying on Vercel

This repo includes `vercel.json` for a standard Next.js deployment. Configure
the same environment variables in Vercel for Production and Preview. Add your
Vercel domain to Supabase Auth redirect URLs, for example:

```txt
https://your-project.vercel.app
https://your-project.vercel.app/**
```

If using MCP, connect Supabase and Vercel MCP servers, create/select the
Supabase project, run the migration, then set the Vercel project environment
variables from the Supabase project credentials.

## Scripts

```bash
npm run dev     # Start the Next.js dev server on 0.0.0.0
npm run build   # Build for production
npm run start   # Start the production server using $PORT when available
npm run lint    # Run ESLint
npm run test    # Run Vitest unit tests
```

## Storage note

Local fallback mode uses an in-memory server store and data URL photos so the
product can run immediately without external services. Production mode uses
Supabase Postgres and private Supabase Storage instead.