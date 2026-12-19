# Cortex

Cortex is an agent chat app over the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) and Codex's [app server](https://www.npmjs.com/package/@openai/codex), through [a package of its own](packages/codex-agent) with an API in the shape of the Claude Agent SDK's: a React client, and an Express and WebSocket server that runs one agent per thread, on Claude or on Codex. It does what Anthropic's [simple-chatapp](https://github.com/anthropics/claude-agent-sdk-demos/tree/main/simple-chatapp) demo does, rebuilt as a pnpm monorepo.

> **The agent can run commands on your machine.** It has Bash and file tools that run without asking. Claude and Codex each run commands in a sandbox: they change files only in the thread's [environment](#environments) and the temporary folders, and do not get your API keys. They have no network but the websites the environment allows. They can still read most files on the machine, though not `.env`, the threads, or what the other agent keeps. The server only listens on localhost and refuses requests from other websites. Do not expose it to a network.

## Getting started

You need Node 24 or newer, pnpm, and [credentials](#credentials) for Claude, Codex, or both.

```sh
pnpm install
cp .env.example .env   # then set your credentials
pnpm dev
```

Open http://localhost:5173. The server runs on port 3001, and Vite proxies `/api` and `/ws` to it.

To run the built app from the server alone, use `pnpm build`, then `pnpm start`, and open http://localhost:3001.

### Credentials

The server runs each agent it has credentials for, and needs at least one. Set them in `.env`.

| For                                                     | Set                                                                                                                                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude, through the Anthropic API                       | `ANTHROPIC_API_KEY`, a key from the [Claude Console](https://platform.claude.com/settings/keys)                                                                              |
| Claude, through a gateway or a tool that speaks its API | `ANTHROPIC_BASE_URL`, its address, and `ANTHROPIC_AUTH_TOKEN`, sent as a bearer token                                                                                        |
| Codex, through the OpenAI API                           | `OPENAI_API_KEY` or `CODEX_API_KEY`                                                                                                                                          |
| Codex, through a gateway that speaks the Responses API  | `CODEX_BASE_URL`, its address, `OPENAI_API_KEY` or `CODEX_API_KEY` for it, and optionally `CODEX_GATEWAY_NAME`, what Codex calls it (`OpenAI-compatible gateway` by default) |
| Codex, on a ChatGPT plan                                | nothing: log in once for this app, as below                                                                                                                                  |

With both a key and a token set for Claude, the token is used. An agent that names no model runs on the one `CLAUDE_MODEL` or `CODEX_MODEL` names in `.env`, or else on the one in [claude-options.helper.ts](apps/server/src/helpers/claude-options.helper.ts) or [codex-agent.service.ts](apps/server/src/services/codex-agent.service.ts). A gateway has to offer that model.

With `CODEX_BASE_URL` set and no key, the server leaves Codex out, and says so in its log: the login of a ChatGPT plan is never sent to a gateway.

Codex cannot take a thread from OpenAI to a gateway, or back. After `CODEX_BASE_URL` is set or removed, its earlier threads go on without what was said before, and say so.

Claude and Codex each keep their settings and transcripts in a folder of the app's own, `data/claude/` and `data/codex/`, so that the Claude Code and the Codex you have set up, with their settings, MCP servers and skills, stay out of the threads. `CLAUDE_CONFIG_DIR` and `CODEX_HOME` in `.env` name other folders, from the repository root. A thread can only be continued from the folder it was made in.

Codex keeps its login there too. To use a ChatGPT plan, log in from the repository root, after `pnpm install`:

```sh
mkdir -p data/codex
CODEX_HOME="$PWD/data/codex" pnpm --filter @cortex/codex-agent exec codex login
```

This runs the `codex` that `pnpm install` brought, the version the app runs, so Codex need not be installed on the machine. With
`CODEX_HOME` set in `.env`, log in to that folder instead.

The agents work in their [environment](#environments)'s folder, in `data/workspace/`. `WORKSPACE_DIR` in `.env` names another folder for all environments. It used to be able to name a project of yours, for agents to work in: new threads now work in a folder of their environment inside it instead, and only threads from before go on in the project itself. Claude keeps its memory of a thread by the folder it worked in: with another `WORKSPACE_DIR`, its threads start over.

A new thread is with Claude or Codex, whichever `DEFAULT_HARNESS` names, or else the first of them with credentials. Until its first message, the picker beside the message box can put it with another agent.

### Agents

An agent is Claude or Codex with a name, a model and instructions of its own. **Agents** in the sidebar shows them all and makes new ones; each has a page of its own, where it is changed and deleted. They are kept in the database. Claude and Codex as they are come built in, and cannot be changed. A thread keeps its agent as it was at the first message: changing the agent later is for new threads only. When an agent is deleted, its threads go on with plain Claude or Codex, which does not remember what was said in them before.

## Layout

```
apps/server           Express REST API, WebSocket server, Claude and Codex agents
apps/web              React, Vite and Tailwind client
packages/protocol     the protocol: zod schemas and types both apps use
packages/codex-agent  Codex through `codex app-server`, in the shape of the Claude Agent SDK's query()
e2e                   end-to-end tests of the whole app
tooling/              the ESLint and TypeScript configs every package extends
data/                 what the app keeps: the threads in SQLite, Claude's and Codex's own folders,
                      git/, the clones the threads' copies are made from,
                      and workspace/, where the agents work (git-ignored)
```

The instructions every agent has are in [instructions.model.ts](apps/server/src/models/instructions.model.ts); Claude's model and tools in [claude-agent.service.ts](apps/server/src/services/claude-agent.service.ts), and Codex's sandbox in [codex-agent.service.ts](apps/server/src/services/codex-agent.service.ts). [coding-conventions.md](coding-conventions.md) says how the code is written.

## Environments

Environments, with their GitHub repositories, are being removed: they came before the idea behind them was ready. The client no longer shows them, and every new thread is in the built-in one, "Default". The server still has them, so the API below does too, until they are removed there.

Each thread has a folder of its own, `data/workspace/default/copies/<id>/`, so that agents never change each other's files. Agents' commands have no network, unless websites were allowed for "Default"; their own web search and page reading work without.

**Deleting a thread deletes its files.** To keep one, copy it out of the thread's folder; the agent can say where that is.

Threads from before each had a folder go on where they were: in `data/workspace/default/shared/`, which they share, or in `data/workspace/` itself.

## Protocol

| REST                                               |                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/harnesses`                               | the harnesses an agent can run on, which this server can run, and the default                                                        |
| `GET /api/agents`                                  | list the agents a thread can be with, the built-in ones first                                                                        |
| `POST /api/agents`                                 | create an agent, with a `name`, `harness`, `model` and `instructions`                                                                |
| `PATCH /api/agents/:id`                            | change some of these, for new threads                                                                                                |
| `DELETE /api/agents/:id`                           | delete an agent; its threads go on with the built-in one                                                                             |
| `GET /api/environments`                            | list the environments a thread can be in, the default one first                                                                      |
| `POST /api/environments`                           | create an environment, with a `name`, and a `description`, `variables`, `repositories`, `allowedWebsites` and a `setupScript` if any |
| `PATCH /api/environments/:id`                      | change some of these, for new threads, or archive it with `isArchived`                                                               |
| `POST /api/environments/:id/setup`                 | clone its repositories and try its setup script out, again                                                                           |
| `GET /api/environments/:id/branches`               | the branches its repositories have on GitHub, besides the main ones                                                                  |
| `GET /api/github/status?host=…`                    | whether `gh` is there and logged in, and as whom                                                                                     |
| `GET /api/github/repositories/:owner/:name?host=…` | a repository the login can read, and whether it can push                                                                             |
| `GET /api/threads`                                 | list threads, the most recently active first, with the status of each                                                                |
| `POST /api/threads`                                | create a thread, with an optional `title`                                                                                            |
| `GET /api/threads/:id`                             | read a thread                                                                                                                        |
| `DELETE /api/threads/:id`                          | delete a thread and stop its agent                                                                                                   |
| `GET /api/threads/:id/messages`                    | read what was said in it                                                                                                             |
| `GET /api/threads/:id/unsaved-work`                | what deleting it would lose: files not committed, commits not pushed                                                                 |
| `GET /health`                                      | check the server and its database are up                                                                                             |

| WebSocket, at `/ws`            |                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| client: `subscribe`            | follow a thread, leaving the one before; answered with `subscribed`                                                                  |
| client: `send`                 | send a message to a thread's agent; the first can name the agent the thread is with, its environment, and the branch to start on     |
| client: `stop`                 | end the turn the agent is on                                                                                                         |
| server: `connected`            | the connection is ready                                                                                                              |
| server: `subscribed`           | what was said so far, the tool calls, what each turn took, whether the agent is working, its reply so far and the messages that wait |
| server: `message_queued`       | a message was sent while the agent works, and waits for its turn                                                                     |
| server: `message_added`        | a message was said, by someone or by the agent, whole                                                                                |
| server: `message_delta`        | a piece of the reply the agent is writing                                                                                            |
| server: `tool_started`         | the agent started using a tool, with its input                                                                                       |
| server: `tool_finished`        | the tool finished, or failed                                                                                                         |
| server: `preparing_started`    | the thread's copy of the repositories is being made, before its agent starts                                                         |
| server: `preparing_ended`      | it is there, and the agent starts                                                                                                    |
| server: `turn_started`         | the agent started a turn                                                                                                             |
| server: `turn_ended`           | the turn ended, completed, stopped or failed, with how long it took and the tokens it used                                           |
| server: `threads_changed`      | to every client: a thread was created or deleted, or its status changed                                                              |
| server: `agents_changed`       | to every client: an agent was created, changed or deleted                                                                            |
| server: `environments_changed` | to every client: an environment was created or changed                                                                               |
| server: `thread_deleted`       | the thread was deleted, here or elsewhere                                                                                            |
| server: `command_rejected`     | a command could not be read, its thread was not found, or it named another agent than the thread's                                   |
| server: `agent_trouble`        | something holds the agent up, as a connection it has lost; it goes on once it can                                                    |
| server: `agent_failed`         | the agent could not start or stop, or stopped unexpectedly                                                                           |
| server: `agent_reset`          | the agent could not pick up the thread where it left off, and goes on without what was said                                          |

The schemas are in [packages/protocol/src](packages/protocol/src).

## Commands

| Command                                     |                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                  | run the server and the client, reloading on change                                                                                |
| `pnpm typecheck`, `pnpm lint`, `pnpm test`  | check every package; needs no credentials                                                                                         |
| `pnpm test:browser`                         | component tests in Chromium; first run `pnpm --filter web exec playwright install chromium`                                       |
| `pnpm test:e2e`                             | end-to-end tests of the built app in the same Chromium, with the real agents and stand-ins for their models; needs no credentials |
| `pnpm format`, `pnpm format:check`          | format, or check the formatting                                                                                                   |
| `pnpm --filter server db:generate --name …` | write a migration after changing a table in `apps/server/src/db/schemas`; the server applies it when it starts                    |

## Limits

- Threads are kept in SQLite, at `DATABASE_URL`, and a thread's agent picks up where it left off after a restart, from the SDK's own transcripts: Claude's under `data/claude/projects/`, Codex's under `data/codex/sessions/`. A turn under way when the server stops ends as interrupted, and what the agent had written by then is kept. Deleting a thread leaves its transcript there.
- Claude's commands can commit in a repository, and cannot clone or create one, change its git settings, or use SSH: its sandbox prevents it. The server clones the repositories of an environment; they are not set to follow a branch on GitHub, so agents push with `git push origin HEAD`. Claude cannot run on a machine without a sandbox; on Linux it needs `bubblewrap` and `socat`.
- Where GitHub is allowed, agents' commands can do what the login of `gh` can, in any of its repositories. A login for only the repositories you use is safer.
- Agents' commands cannot open a port, so an agent cannot start a dev server. They could reach this app's own server otherwise, and through it run a setup script in no sandbox.
- Codex's commands cannot reach a website on a private address, also when it is listed: its sandbox prevents it. On a GitHub Enterprise server behind a VPN, Codex can commit, and only Claude can push. Both refuse a name that leads to this machine.
- Repositories come from github.com and GitHub Enterprise servers, over HTTPS, without submodules. What git ignores, such as `.env`, is not in a copy: the setup script has to make it.
- Commits are not signed, as nobody could type the passphrase of a key.
- A thread's agent is chosen before its first message, and stays: what was said belongs to one agent.
- Codex takes no message during a turn: one sent then waits for it to end, as with Claude.
- Tool calls are kept with what the agent gave the tool and whether it failed, not with what the tool answered, which the page never shows.
- A message sent while the agent works waits for its turn, and cannot be taken back.
- There are no accounts: whoever uses this machine's browser sees every thread.
- A thread's agent process stops after 30 minutes without a turn, and with it whatever it left running in the background, such as a dev server; the next message starts it again where it left off.
