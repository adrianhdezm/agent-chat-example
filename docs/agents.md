# Agents, skills and MCP servers

## Agents

An agent is Claude or Codex with a name, a model, an effort, instructions, skills and MCP servers of its own. Claude and Codex as they are come built in: of those, only the skills and MCP servers can be changed.

What a change to an agent reaches:

| Change                                    | Threads that have begun                                                                  |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| name, model, effort or instructions       | keep what they began with                                                                |
| which skills it has, or what a skill says | keep what they began with, until you pick **Update skills** or switch the thread's model |
| which MCP servers it has                  | have it too                                                                              |
| the agent is deleted                      | go on with plain Claude or Codex, which does not remember what was said before           |

## Skills

A skill is instructions an agent reads when a task calls for them, in the [Agent Skills](https://agentskills.io) format, with text files beside them if it needs any. The instructions and the files may have 60,000 characters together.

An agent has only the skills picked for it, and never those of the Claude Code or the Codex on your computer. Each save that changes what a skill says keeps the version before it, which can be restored.

An agent takes up a skill when a task fits its description. To call one yourself, write its name after a slash, as in `/release-notes for v2`, anywhere in a message. Claude takes up the first skill a message calls, and Codex each of them. Claude's own commands, such as `/clear` and `/compact`, do nothing here.

**Who can start it** limits that:

- **Only the agent**: its name after a slash is ordinary text.
- **Only you**: the agent does not know of it until a message calls it. Use this for what is to be done only when you ask, such as a deploy.

## MCP servers

An MCP server gives agents tools over the [Model Context Protocol](https://modelcontextprotocol.io). Cortex takes servers reached over HTTP, and not those that run as a command or ask you to sign in with the browser. The address starts with `https://`, or with `http://` for a server on this computer.

**Agents use these tools without asking you.** Give each server a token that can do no more than it has to.

### Keys

Save a key as a token, and include it by name in a header or in the address. Everything else in them is shown as it is.

- **In a header**: `Authorization` with the text `Bearer` and the token `github-work`, or `X-Api-Key` with a token alone.
- **In the address**, for a server that takes it only there: `https://example.com/{search-key}/mcp`. Prefer a header, as many servers log the addresses they are asked for.

Several servers can use the same token, and replacing it replaces it for all of them. Deleting a token deletes the headers that include it. [Security](security.md#tokens) says how tokens are kept.

### When a change takes effect

- **A server you give an agent** is there from the next turn of each of its threads. What a thread already holds can then be sent to that server too.
- **A server you take away** or delete is out of reach at once, also in the middle of a turn. What it had already done stays done.
- **A token you replace** is used from the next request on.
