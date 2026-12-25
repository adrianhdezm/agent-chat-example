# Protocol

The web app and the server talk over REST, and over a WebSocket at `/ws` for what happens in a thread. The schemas of both are in [packages/protocol/src](../packages/protocol/src).

## WebSocket

The client sends commands and the server sends events. Their comments say what each means and in which order they come:

- [commands.ts](../packages/protocol/src/commands.ts): what a client can ask for.
- [events.ts](../packages/protocol/src/events.ts): what the server sends.

[Threads as statecharts and actors](design/statecharts-and-actors.md) says how the server handles them.

## REST

| Route                                                     |                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/harnesses`                                      | the harnesses an agent can run on, how the login of each stands, its model and its folder, and the default                                                         |
| `POST /api/harnesses/check`                               | try every login again; answered with all of them once each was                                                                                                     |
| `PATCH /api/harnesses/:id`                                | pick its `defaultModel`, or with `isDefault` that new threads are with it; answered with all of them                                                               |
| `GET /api/agents`                                         | list the agents a thread can be with, the built-in ones first                                                                                                      |
| `POST /api/agents`                                        | create an agent, with a `name`, `harness`, `model`, `effort`, `instructions`, `skillIds` and `mcpServerIds`                                                        |
| `PATCH /api/agents/:id`                                   | change some of these, for new threads, and `mcpServerIds` for all; of a built-in agent, only the last two                                                          |
| `DELETE /api/agents/:id`                                  | delete an agent; its threads go on with the built-in one                                                                                                           |
| `GET /api/skills`                                         | list the skills, by name, each with what its latest version says                                                                                                   |
| `POST /api/skills`                                        | create a skill, with a `name`, `description`, `instructions`, `files` and `invocableBy`                                                                            |
| `PATCH /api/skills/:id`                                   | change some of these; a change to what the skill says adds a version                                                                                               |
| `DELETE /api/skills/:id`                                  | delete a skill, with every version of it; the agents that have it lose it                                                                                          |
| `GET /api/skills/:id/versions`                            | list what a skill said at each version, the latest first                                                                                                           |
| `GET /api/projects`                                       | list the projects, by name                                                                                                                                         |
| `POST /api/projects`                                      | create a project, with a `name`                                                                                                                                    |
| `PATCH /api/projects/:id`                                 | rename a project                                                                                                                                                   |
| `DELETE /api/projects/:id`                                | delete a project, with its threads                                                                                                                                 |
| `POST /api/projects/:id/repositories`                     | connect a project to a repository: `from` `folder` with its `folder`, or `github` with its `name` and `parentFolder`, and a `setupCommand`; the projects list them |
| `POST /api/projects/:id/repositories/:repositoryId/retry` | clone a repository again that could not be                                                                                                                         |
| `PATCH /api/projects/:id/repositories/:repositoryId`      | change its `setupCommand`, for new threads                                                                                                                         |
| `DELETE /api/projects/:id/repositories/:repositoryId`     | let go of a repository; its folder stays                                                                                                                           |
| `GET /api/folders`                                        | list the folders in the `folder` of the query, or in the home folder, on the computer the server runs on                                                           |
| `GET /api/access-tokens`                                  | list the tokens, by name, each with whether it can still be read, and never its value                                                                              |
| `POST /api/access-tokens`                                 | save a token, with a `name` and a `value`                                                                                                                          |
| `PATCH /api/access-tokens/:id`                            | change either                                                                                                                                                      |
| `DELETE /api/access-tokens/:id`                           | delete a token, with the headers that include it; refused for one in an address                                                                                    |
| `GET /api/mcp-servers`                                    | list the MCP servers, by name, each with its headers; its tokens are there by id                                                                                   |
| `POST /api/mcp-servers`                                   | add an MCP server, with a `name`, a `url` and `headers`, each a `name`, a `text` and a `tokenId`                                                                   |
| `PATCH /api/mcp-servers/:id`                              | change some of these; another `url` without `headers` takes out those with a token                                                                                 |
| `DELETE /api/mcp-servers/:id`                             | delete an MCP server, with its headers; the agents that have it lose it                                                                                            |
| `GET /api/threads`                                        | list threads, the most recently active first, with the status of each                                                                                              |
| `GET /api/threads/:id/diff`                               | list what the thread changed in each of its repositories, by name, with the lines or why it could not be read                                                      |
| `GET /api/threads/:id/pull-requests`                      | list the pull requests of the thread, each with how far it is on GitHub by now, and what could be pushed                                                           |
| `POST /api/threads/:id/pull-requests`                     | push what is committed in a `repository`, up to the `commit` that was shown, for the `pullRequestId`, or `null` for a new one, and open it when it is not open yet |
| `POST /api/threads`                                       | create a thread, with an optional `title`, in a project when `projectId` names one                                                                                 |
| `PATCH /api/threads/:id`                                  | rename a thread, with a `title`                                                                                                                                    |
| `DELETE /api/threads/:id`                                 | delete a thread and stop its agent                                                                                                                                 |
| `POST /api/threads/:id/files?name=`                       | give a thread a file, which is the body, for a message to go with; answered with its `id`                                                                          |
| `GET /api/threads/:id/files/:fileId`                      | download a file                                                                                                                                                    |
| `DELETE /api/threads/:id/files/:fileId`                   | delete a file that went with no message; refused for one that did                                                                                                  |
| `/mcp/:id`                                                | the MCP server itself, for the agents alone: `POST`, `GET` and `DELETE`, with the pass of a session                                                                |
| `GET /health`                                             | check the server and its database are up                                                                                                                           |
