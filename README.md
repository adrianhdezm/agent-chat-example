# agent-chat-example

An agent chat app over the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview): a React client, and an Express and WebSocket server that runs one agent per thread. It does what Anthropic's [simple-chatapp](https://github.com/anthropics/claude-agent-sdk-demos/tree/main/simple-chatapp) demo does, rebuilt as a pnpm monorepo.

> **The agent can run commands on your machine.** It has Bash and file tools that run without asking. It starts in `workspace/`, but that folder is not a sandbox. The server only listens on localhost and refuses requests from other websites. Do not expose it to a network.

## Getting started

You need Node 24 or newer, pnpm, and [credentials for Claude](#credentials).

```sh
pnpm install
cp .env.example .env   # then set your credentials
pnpm dev
```

Open http://localhost:5173. The server runs on port 3001, and Vite proxies `/api` and `/ws` to it.

To run the built app from the server alone, use `pnpm build`, then `pnpm start`, and open http://localhost:3001.

### Credentials

Set one of these in `.env`. The Agent SDK reads them itself.

| For                                           | Set                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| the Anthropic API                             | `ANTHROPIC_API_KEY`, a key from the [Claude Console](https://platform.claude.com/settings/keys) |
| a gateway or another tool that speaks its API | `ANTHROPIC_BASE_URL`, its address, and `ANTHROPIC_AUTH_TOKEN`, sent as a bearer token           |

With both a key and a token set, the token is used. A gateway has to offer the model named in [claude-agent.service.ts](apps/server/src/services/claude-agent.service.ts).

## Layout

```
apps/server       Express REST API, WebSocket server, Claude agents
apps/web          React, Vite and Tailwind client
packages/protocol the protocol: zod schemas and types both apps use
tooling/          the ESLint and TypeScript configs every package extends
workspace/        where the agent works (git-ignored)
data/             the SQLite file that keeps the threads (git-ignored)
```

The model, tools and system prompt are in [apps/server/src/services/claude-agent.service.ts](apps/server/src/services/claude-agent.service.ts). [coding-conventions.md](coding-conventions.md) says how the code is written.

## Protocol

| REST                            |                                                                       |
| ------------------------------- | --------------------------------------------------------------------- |
| `GET /api/threads`              | list threads, the most recently active first, with the status of each |
| `POST /api/threads`             | create a thread, with an optional `title`                             |
| `GET /api/threads/:id`          | read a thread                                                         |
| `DELETE /api/threads/:id`       | delete a thread and stop its agent                                    |
| `GET /api/threads/:id/messages` | read what was said in it                                              |
| `GET /health`                   | check the server and its database are up                              |

| WebSocket, at `/ws`        |                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| client: `subscribe`        | follow a thread, leaving the one before; answered with `subscribed`                                                  |
| client: `send`             | send a message to a thread's agent                                                                                   |
| client: `stop`             | end the turn the agent is on                                                                                         |
| server: `connected`        | the connection is ready                                                                                              |
| server: `subscribed`       | what was said so far, what each turn took, whether the agent is working, its reply so far and the messages that wait |
| server: `message_queued`   | a message was sent while the agent works, and waits for its turn                                                     |
| server: `message_added`    | a message was said, by someone or by the agent, whole                                                                |
| server: `message_delta`    | a piece of the reply the agent is writing                                                                            |
| server: `tool_started`     | the agent started using a tool, with its input                                                                       |
| server: `tool_finished`    | the tool finished, or failed                                                                                         |
| server: `turn_started`     | the agent started a turn                                                                                             |
| server: `turn_ended`       | the turn ended, completed, stopped or failed, with how long it took and the tokens it used                           |
| server: `threads_changed`  | to every client: a thread was created or deleted, or its status changed                                              |
| server: `thread_deleted`   | the thread was deleted, here or elsewhere                                                                            |
| server: `command_rejected` | a command could not be read, or its thread was not found                                                             |
| server: `agent_failed`     | the agent could not start or stop, or stopped unexpectedly                                                           |
| server: `agent_reset`      | the agent could not pick up the thread where it left off, and goes on without what was said                          |

The schemas are in [packages/protocol/src](packages/protocol/src).

## Commands

| Command                                     |                                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                  | run the server and the client, reloading on change                                                             |
| `pnpm typecheck`, `pnpm lint`, `pnpm test`  | check every package; needs no credentials                                                                      |
| `pnpm test:browser`                         | component tests in Chromium; first run `pnpm --filter web exec playwright install chromium`                    |
| `pnpm format`, `pnpm format:check`          | format, or check the formatting                                                                                |
| `pnpm --filter server db:generate --name …` | write a migration after changing a table in `apps/server/src/db/schemas`; the server applies it when it starts |

## Limits

- Threads are kept in SQLite, at `DATABASE_URL`, and a thread's agent picks up where it left off after a restart, from the SDK's own transcripts under `~/.claude/projects/`. A turn under way when the server stops ends as interrupted. Deleting a thread leaves its transcript there.
- Tool calls are shown as they happen and are not kept: opening the thread again shows what was said and what each turn took.
- A message sent while the agent works waits for its turn, and cannot be taken back.
- There are no accounts: whoever uses this machine's browser sees every thread.
- A thread's agent process stops after 30 minutes without a turn, and with it whatever it left running in the background, such as a dev server; the next message starts it again where it left off.
