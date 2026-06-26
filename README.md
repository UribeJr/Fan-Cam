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

## Getting started

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and create a room. Use another browser or incognito
window to join with the room code.

## Scripts

```bash
npm run dev     # Start the Next.js dev server on 0.0.0.0
npm run build   # Build for production
npm run start   # Start the production server using $PORT when available
npm run lint    # Run ESLint
npm run test    # Run Vitest unit tests
```

## MVP storage note

This implementation uses an in-memory server store and data URL photos so the
product can run immediately without external services. For production on Render
or another host, replace the in-memory store with Postgres and object storage;
local filesystem writes are not durable across deploys or restarts.