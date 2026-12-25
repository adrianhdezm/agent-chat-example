# Security

Cortex is for one person on their own computer. **Agents run commands without asking you**, inside the limits below.

## Who can reach Cortex

The server listens on localhost only, and refuses requests from other websites. There are no accounts: whoever uses this computer's browser sees every thread. Do not expose Cortex to a network.

## What agents can do

|          | Agents can                                                                                                                     | Agents cannot                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Files    | read most files on the computer, and change those in the thread's own folder; commands can also write in the temporary folders | read `.env`, the login of the GitHub CLI, the database of threads, the key that encrypts your tokens, or what the other agent keeps |
| Network  | search the web and read pages with their own tools, and use the [MCP servers](agents.md#mcp-servers) you give them             | reach the network from a command, or open a port, so they cannot install packages, push, or start a dev server                      |
| Git      | read the history of a thread's repositories, and commit through Cortex when you ask                                            | commit, fetch or change branches with a command, or [push](projects.md#pull-requests)                                               |
| API keys | use what an MCP server offers, without seeing its token                                                                        | see your API keys or saved tokens                                                                                                   |

Commands run in the sandbox of Claude or of Codex. Claude cannot run on a machine without one: on Linux, install `bubblewrap` and `socat`.

**Setup commands are the exception.** The [setup command](projects.md#setup-commands) of a repository runs outside the sandbox, with your network and your files.

## Tokens

A token you save for an [MCP server](agents.md#mcp-servers) is encrypted with AES-256-GCM, and is never shown again. The key is in `~/.cortex/secret.key`, readable by your account alone and away from the database, so a copy of the database has no token anyone can read. If the key is lost, the tokens cannot be read, and Cortex says which to enter again.

This does not protect a token from other programs you run under your account. They can read both the key and the database, or have Cortex send the token elsewhere by changing the address of a server.

Agents reach MCP servers through Cortex, which checks each request against what the agent has at that moment and adds the token. It follows no redirect, as that would take the token along.
