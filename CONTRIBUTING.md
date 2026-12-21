# Contributing to FlowDesk

Thanks for your interest in contributing to FlowDesk.

This repository is primarily maintained as an internal Aceone project, but contributions are welcome. If you plan a larger change, open an issue first so the approach can be aligned before implementation.

## Ways to contribute

- Report bugs and regressions
- Propose improvements or new features
- Improve documentation
- Submit pull requests for fixes and enhancements

Before starting, check existing [issues](https://github.com/Lakshya52/FlowDesk/issues) and pull requests to avoid duplicate work.

## Project structure

- `client/` — React + TypeScript + Vite frontend
- `server/` — Node.js + Express + TypeScript + MongoDB backend
- `desktop/` — Electron desktop wrapper (optional)
- `tests/` / Playwright config — end-to-end tests

See `README.md` and `AI_AGENT_SETUP.md` for product and local AI/RAG setup details.

## Local setup

### Prerequisites

- Node.js 18+
- npm
- MongoDB 6+
- Git

### Install dependencies

```bash
# server
cd server
npm install

# client
cd ../client
npm install

# desktop (optional)
cd ../desktop
npm install
```

### Environment variables

Create local env files as needed (do not commit secrets):

- `server/.env`
- `client/.env`

Refer to `README.md` for required variables. Never commit credentials, tokens, `.env` files, database dumps, or private keys.

### Run locally

```bash
# terminal 1 - backend
cd server
npm run dev

# terminal 2 - frontend
cd client
npm run dev
```

## Branch and PR workflow

1. Fork the repository (or create a branch if you have access).
2. Create a focused branch from the latest `main`:
   ```bash
   git checkout -b fix/short-description
   ```
3. Make small, focused changes.
4. Run relevant checks locally.
5. Commit with a clear message.
6. Open a pull request.

### Branch naming examples

- `fix/login-token-refresh`
- `feat/lead-import-validation`
- `docs/update-contributing-guide`

## Development guidelines

- Keep changes scoped to the issue/problem being solved.
- Follow existing code patterns and naming in the area you touch.
- Use TypeScript types; avoid `any` unless there is a clear reason.
- Do not break tenant isolation, auth/RBAC checks, or existing API contracts.
- For backend changes, validate tenant/user scoping and permissions.
- For UI changes, keep behavior consistent across desktop/mobile layouts where applicable.
- Update documentation when behavior, setup, or config changes.

## Testing and checks

Run the checks relevant to your change before opening a PR.

```bash
# server typecheck
cd server
npx tsc --noEmit

# client build/typecheck
cd ../client
npm run build
```

If you changed behavior covered by tests, run the relevant tests (including Playwright/e2e when applicable) and mention what you ran in the PR.

## Pull request checklist

Please include:

- A clear summary of what changed and why
- Linked issue (e.g. `Closes #11`) when applicable
- Screenshots/video for UI changes
- Notes on testing performed
- Any migration/env/config follow-up required

PRs should be reviewable and focused. Large unrelated refactors should be split into separate PRs.

## Reporting bugs

When opening an issue, include:

- What happened vs. what you expected
- Steps to reproduce
- Affected area (client/server/desktop)
- Logs/screenshots/error messages (redact secrets)
- Environment details (OS, browser, Node version, app version)

## Security

Do not report sensitive security issues in public issues. Contact the repository maintainer/administrator directly with details and reproduction steps.

## License / access note

FlowDesk is a private/internal project. Access and usage are subject to repository owner/organization permissions.
