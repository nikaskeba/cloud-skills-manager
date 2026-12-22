# Cloud Skills Manager

A local-first workspace for creating, organizing and reviewing AI agent skills across coding tools.

**[Live interactive portfolio demo](https://nikaskeba.github.io/cloud-skills-manager/)**

The live demo uses sample skills and browser-local storage. Model responses, GitHub imports and agent installations are simulated. The local Node.js application supports real public GitHub skill imports, filesystem-backed agent directories, and API-connected AI Skill Studio.

## Features

- Import complete multi-file skill folders from public GitHub repositories at a pinned commit.
- Organize skills by category, browse nested files, edit text and preview image assets.
- Install copies into popular agent directories including Codex, Claude Code, OpenCode, Cursor and Gemini CLI.
- Create and edit complex skills using configured OpenAI, Anthropic, Gemini, OpenRouter and custom OpenAI-compatible models.
- Inspect proposed multi-file changes, approve changes and restore historical revisions.

## Run locally

Requires Node.js 22 or later.

```sh
node manager/server.mjs
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Configure model profiles under **Model settings**. Model requests use your configured provider and API key. Credentials and skills remain in the local application data directory (`~/.cloudskills` by default).

## Architecture

- `manager/public/` — web interface
- `manager/server.mjs` — local HTTP API and filesystem operations
- `manager/github.mjs` — commit-pinned repository imports
- `manager/studio.mjs` — model adapters, staged editing and revisions
- `manager/installer/` — companion Native Messaging helper and local installer source
- `docs/` — standalone portfolio demo with synthetic data

The browser extension prototype uses a pre-existing third-party package and is excluded from this public repository. The local manager runs independently. The future authenticated cloud service and device synchronization are planned.

## Deployment

GitHub Pages serves the standalone demo from `docs/`. It does not expose the local filesystem or model credentials. The Node server binds to loopback and is intended for local use.
