# Contributing

This repository is primarily published as a reference implementation and product demo. Small, focused improvements are welcome.

## Development

Use the existing stack and patterns. Do not add dependencies unless the change clearly needs them.

Before opening a pull request, run:

```bash
npm run build
npx tsc --noEmit
npm run test:adaptation
npm run test:memory
npm run test:transcript
npm run test:transcript-cleanup
```

## Product Direction

Abyss Glow is a voice-first speaking companion. Keep the experience lightweight and conversation-centered. Avoid turning it into a course catalog, test-prep product, vocabulary trainer, or generic dashboard.

## Security And Privacy

Do not submit changes that log or expose raw secrets, private transcripts, OAuth tokens, API keys, service account credentials, or production data.

