# agent-chat-example

A conversational agent app over the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview): a React client, and an Express and WebSocket server that runs one agent per conversation. It is modelled on Anthropic's [simple-chatapp](https://github.com/anthropics/claude-agent-sdk-demos/tree/main/simple-chatapp) demo, rebuilt as a pnpm monorepo.

> **The agent can run commands on your machine.** It has Bash and file tools that run without asking. It starts in `workspace/`, but that folder is not a sandbox. The server only listens on localhost and refuses requests from other websites. Do not expose it to a network.

## Getting started

You need Node 24 or newer, pnpm, and an [Anthropic API key](https://platform.claude.com/settings/keys).

```sh
pnpm install
cp .env.example .env   # then set ANTHROPIC_API_KEY
pnpm dev
```

Open http://localhost:5173. The server runs on port 3001, and Vite proxies `/api` and `/ws` to it.

To run the built app from the server alone, use `pnpm build`, then `pnpm start`, and open http://localhost:3001.

## Layout

```
apps/server       Express REST API, WebSocket server, Claude agents
apps/web          React, Vite and Tailwind client
packages/shared   the protocol: zod schemas and types both apps use
tooling/          the ESLint and TypeScript configs every package extends
workspace/        where the agent works (git-ignored)
```

The model, tools and system prompt are in [apps/server/src/agent/claude-agent.ts](apps/server/src/agent/claude-agent.ts). [coding-conventions.md](coding-conventions.md) says how the code is written.

## Protocol

| REST                                  |                                                    |
| ------------------------------------- | -------------------------------------------------- |
| `GET /api/conversations`              | list conversations, the most recently active first |
| `POST /api/conversations`             | create a conversation, with an optional `title`    |
| `GET /api/conversations/:id`          | read a conversation                                |
| `DELETE /api/conversations/:id`       | delete a conversation and stop its agent           |
| `GET /api/conversations/:id/messages` | read its messages, tool calls included             |
| `GET /health`                         | check the server is up                             |

| WebSocket, at `/ws`       |                                                                          |
| ------------------------- | ------------------------------------------------------------------------ |
| client: `subscribe`       | follow a conversation, leaving the one before; answered with `history`   |
| client: `send`            | send a message to a conversation's agent                                 |
| client: `stop`            | stop the agent's turn and its background commands                        |
| server: `connected`       | the connection is ready                                                  |
| server: `history`         | the conversation so far, and whether its agent is working                |
| server: `message`         | one new entry: from the user, a tool call, or the first words of a reply |
| server: `text_delta`      | the next piece of the reply being written                                |
| server: `message_updated` | an entry as it now is: a finished reply, or a tool call that ended       |
| server: `result`          | the agent finished its turn, with the reason if it failed                |
| server: `error`           | a request was refused                                                    |

The schemas are in [packages/shared/src](packages/shared/src).

## Commands

| Command                                    |                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `pnpm dev`                                 | run the server and the client, reloading on change                                          |
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | check every package; needs no API key                                                       |
| `pnpm test:browser`                        | component tests in Chromium; first run `pnpm --filter web exec playwright install chromium` |
| `pnpm format`, `pnpm format:check`         | format, or check the formatting                                                             |

## Limits

- Conversations live in memory and are gone when the server stops. The SDK keeps its own transcripts under `~/.claude/projects/`.
- There are no accounts: whoever uses this machine's browser sees every conversation.
- Each conversation keeps its agent process running until the conversation is deleted or the server stops.
