# Cortex

Cortex is an Agent Development Environment for Claude and Codex on your own computer. It runs one agent per thread, on the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) or on Codex's [app server](https://www.npmjs.com/package/@openai/codex).

- Work in several threads at once, each with its own files, model and agent.
- Connect a project to git repositories: each thread works on a branch of its own, and you review, commit and open pull requests from there.
- Give agents your own instructions, skills and MCP servers.

> **Agents run commands on your computer without asking.** A sandbox keeps commands off the network and lets them change files only in the thread's own folder and the temporary ones, but agents can read most files on the computer. Do not expose Cortex to a network. [Security](docs/security.md) has the details.

## Getting started

You need Node 24 or newer, pnpm, and an API key for Claude or OpenAI. On Linux, Claude also needs `bubblewrap` and `socat`.

```sh
pnpm install
cp .env.example .env   # then set ANTHROPIC_API_KEY or OPENAI_API_KEY
pnpm dev
```

Open http://localhost:5173. To use a ChatGPT plan or a gateway instead of a key, see [Setup](docs/setup.md).

To run the built app, use `pnpm build`, then `pnpm start`, and open http://localhost:3001.

## Documentation

- [Setup](docs/setup.md): logins, default models and folders
- [Security](docs/security.md): what agents can read, change and reach
- [Threads](docs/threads.md): files, waiting messages, rewinding and what keeps running
- [Projects](docs/projects.md): repositories, setup commands, commits and pull requests
- [Agents](docs/agents.md): agents, skills and MCP servers
- [Protocol](docs/protocol.md): the REST routes and the WebSocket

## Development

| Command                                     |                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm typecheck`, `pnpm lint`, `pnpm test`  | check every package; needs no credentials                                       |
| `pnpm test:browser`                         | component tests; first run `pnpm --filter web exec playwright install chromium` |
| `pnpm test:e2e`                             | end-to-end tests of the built app, in the same Chromium; needs no credentials   |
| `pnpm format`                               | format the code                                                                 |
| `pnpm --filter server db:generate --name …` | write a migration after changing a table; the server applies it when it starts  |

The server is in `apps/server`, the web client in `apps/web`, and what they share in `packages/`. Read [coding-conventions.md](coding-conventions.md) before you change code.

## License

Cortex is under the [MIT License](LICENSE). The licenses of the packages it uses are in the app, in **Settings**, under **About**.
