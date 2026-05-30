# Abyss Glow

[中文说明](README.zh-CN.md)

Abyss Glow is a voice-first AI speaking companion for Chinese native speakers practicing English. The interface is intentionally small: a deep-sea jellyfish, live conversation text, and one voice button.

The product is not a test-prep app, vocabulary trainer, or course catalog. It focuses on helping users speak in realistic work and life situations, then review what they said after the session.

## Features

- Real-time voice conversation with Gemini Live API
- Browser microphone capture through `AudioWorklet`
- Streaming audio playback with interruption support
- Scenario-aware speaking practice
- Post-session transcript cleanup and learning reports
- Memory and adaptation rules for safer personalization
- Cloudflare Workers deployment through OpenNext and Wrangler

## Tech Stack

- Next.js 15 App Router
- React 19
- Tailwind CSS v4
- TypeScript strict mode
- NextAuth
- Google Gemini Live API
- Cloudflare Workers, OpenNext, Wrangler, and D1

## Getting Started

Install dependencies:

```bash
npm install
```

Create a local environment file:

```bash
cp .env.local.example .env.local
```

Fill in at least:

```env
GEMINI_API_KEY=
NEXTAUTH_URL=http://localhost:8787
AUTH_SECRET=
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=
```

Build the app:

```bash
npm run build
```

Run the Cloudflare/OpenNext preview:

```bash
npm run preview
```

The local preview runs on:

```text
http://localhost:8787
```

## Testing

Run the focused test suites:

```bash
npm run test:adaptation
npm run test:memory
npm run test:transcript
npm run test:transcript-cleanup
```

Run TypeScript checking:

```bash
npx tsc --noEmit
```

## Deployment Notes

This project targets Cloudflare Workers, not a traditional Node.js server. Local service verification should use:

```bash
npm run preview
```

Production secrets should be stored with Wrangler, for example:

```bash
npx wrangler secret put GEMINI_API_KEY
```

Configure your own D1 database in `wrangler.jsonc` before deploying.

## License

This project is open source under `AGPL-3.0-only`.

Commercial use is allowed under the terms of the AGPL-3.0 license. If you modify the software and provide it to users over a network, the AGPL requires you to make the corresponding source code available.

The `Abyss Glow` name, brand identity, and visual assets are not a trademark or brand-use grant. Do not use them to imply endorsement or operate a confusingly similar commercial service.
