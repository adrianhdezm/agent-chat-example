# Cortex

Cortex is an agent chat app over the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) and Codex's [app server](https://www.npmjs.com/package/@openai/codex), through [a package of its own](packages/codex-agent) with an API in the shape of the Claude Agent SDK's: a React client, and an Express and WebSocket server that runs one agent per thread, on Claude or on Codex. It does what Anthropic's [simple-chatapp](https://github.com/anthropics/claude-agent-sdk-demos/tree/main/simple-chatapp) demo does, rebuilt as a pnpm monorepo.

> **The agent can run commands on your machine.** It has Bash and file tools that run without asking. Claude and Codex each run commands in a sandbox: they change files only in the thread's own folder and the temporary ones, do not get your API keys, and have no network. They cannot read the login of the GitHub CLI either, in its file or in the keychain of macOS. They can still read most files on the machine, though not `.env`, what the GitHub CLI keeps, the threads, the key that encrypts your saved tokens, or what the other agent keeps. The server only listens on localhost and refuses requests from other websites. Do not expose it to a network.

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

Cortex runs Claude, Codex or both, whichever have a login that works. Without one it starts all the same, and its first page says how to set one up; so does **Agent runners** in the [settings](#settings). Keys go in `.env`, which is read as Cortex starts: start it again after a change. `pnpm dev` does that by itself.

| For                                                     | Set                                                                                                                                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude, through the Anthropic API                       | `ANTHROPIC_API_KEY`, a key from the [Claude Console](https://platform.claude.com/settings/keys)                                                                              |
| Claude, through a gateway or a tool that speaks its API | `ANTHROPIC_BASE_URL`, its address, and `ANTHROPIC_AUTH_TOKEN`, sent as a bearer token                                                                                        |
| Codex, through the OpenAI API                           | `OPENAI_API_KEY` or `CODEX_API_KEY`                                                                                                                                          |
| Codex, through a gateway that speaks the Responses API  | `CODEX_BASE_URL`, its address, `OPENAI_API_KEY` or `CODEX_API_KEY` for it, and optionally `CODEX_GATEWAY_NAME`, what Codex calls it (`OpenAI-compatible gateway` by default) |
| Codex, on a ChatGPT plan                                | nothing: log in once for this app, as below                                                                                                                                  |

With both a key and a token set for Claude, the token is used. An agent that names no model runs on the one picked in the [settings](#settings), or else the one `CLAUDE_MODEL` or `CODEX_MODEL` names in `.env`, which has to be one of those in [model.ts](packages/protocol/src/model.ts), or else on the one in [claude.constants.ts](apps/server/src/harness/adapters/claude/claude.constants.ts) or [codex.constants.ts](apps/server/src/harness/adapters/codex/codex.constants.ts). A gateway has to offer that model.

With `CODEX_BASE_URL` set and no key, Codex is not set up, and the log says so: the login of a ChatGPT plan is never sent to a gateway.

Codex cannot take a thread from OpenAI to a gateway, or back. After `CODEX_BASE_URL` is set or removed, its earlier threads go on without what was said before, and say so.

Claude and Codex each keep their settings and transcripts in a folder of the app's own, `data/claude/` and `data/codex/`, so that the Claude Code and the Codex you have set up, with their settings, MCP servers and skills, stay out of the threads. `CLAUDE_CONFIG_DIR` and `CODEX_HOME` in `.env` name other folders, from the repository root. A thread can only be continued from the folder it was made in.

Codex keeps its login there too. To use a ChatGPT plan, log in from the repository root, after `pnpm install`:

```sh
mkdir -p data/codex
CODEX_HOME="$PWD/data/codex" pnpm --filter @cortex/codex-agent exec codex login
```

Cortex notices the login within a few seconds, and need not be started again.

This runs the `codex` that `pnpm install` brought, the version the app runs, so Codex need not be installed on the machine. With
`CODEX_HOME` set in `.env`, log in to that folder instead.

Each thread works in a folder of its own, `data/workspace/<thread id>/`, so that agents never change each other's files. `WORKSPACE_DIR` in `.env` names another folder for all of them. Claude keeps its memory of a thread by the folder it worked in: with another `WORKSPACE_DIR`, its threads start over.

**Deleting a thread deletes its files**, those you gave it too. To keep one, copy it out of the thread's folder; the agent can say where that is.

**Give the agent files** with the plus at the left of the message box, or paste them, or drop them anywhere on the page of the thread: up to 10 with a message, of at most 25 MB each; what is more than that is left out, and it says so. They are uploaded at once and shown over what you write, in two lines at most that scroll, a picture as a picture; click one to see it large, or another file to download it. The cross takes one out again, before the message is sent. A message can also be files alone. The agent reads them and cannot change them: it copies one into its folder to work on it. They stay with the message in the thread, which says how many it has and shows them once you click that, in a list with the picked one large beside it. Rewinding to that message, or removing it from the queue, deletes them; editing it keeps them.

A new thread is with Claude or Codex, whichever is picked in the [settings](#settings), or else `DEFAULT_HARNESS` names, or else the first of them that is set up. Until its first message, the picker in the message box can put it with another agent, each shown with what it runs on. From then on the thread stays with its agent, and that picker is disabled. The menu beside it has the model and the effort, which can be changed at any time, the model to another of the same harness: the latest of each family with what it is for, and the ones before them under **Earlier versions**. Left and right change the effort from anywhere in that menu. The next message runs with what is picked, and the agent still knows what was said. The thread says where it was switched, and a switch can be taken back until that message is sent. Under each reply, beside what its turn took, is the model that wrote it and the effort it worked with.

What you type and do not send stays: each thread keeps its own draft, also after a reload, until you send it or the thread is deleted. Drafts are kept by the browser you typed them in, and never reach the server, but for the files with them, which are uploaded as you add them. A file that is still on its way when you leave the thread is not kept: add it again. In an empty message box, ↑ brings back the messages you sent in the thread, the last one first, without their files, and ↓ goes the other way.

Under each message of yours, while the pointer is on it, is when you sent it and three buttons. **Rewind to here** takes that message and everything after it out of the thread, once you confirm it: the agent goes on from what was said before, as if the rest never was. **Edit** opens the message in a box; saving sends it as your latest message, in place of the one it was and of what followed. **Copy** copies its text. Rewinding and editing wait until the agent has ended its turn. Neither puts back the files the agent changed since.

When a turn fails, or the server stops during it, the end of the thread offers **Retry**: it sends the message that began the turn again, with its files, in its place, so what the agent wrote in that turn goes. The files it changed stay as they are.

The dot of a thread in the sidebar says what it is at: it blinks while the agent works, and is still once the agent has finished and you have not looked since. A thread you left open in a tab that is out of sight counts as not looked at. The title of the tab says how many there are, as **(2) Cortex**, and [notifications](#settings) can tell you as it happens.

### Projects

A project groups threads that belong together. **Projects** in the sidebar shows them all, each with its threads under it, and the plus beside it makes a new one, with a name no other project has. The plus on a project's row starts a thread in it; **New** at the top starts one outside any, listed under **Threads**. A thread stays where it was started. A click on a project folds its threads away or shows them again. While they are folded away, its row says how many there are, with a blinking dot while an agent works in one of them, or a still one once one has finished and you have not looked.

**Search**, or ⌘K (Ctrl+K), goes anywhere from the keyboard: to one of the six newest threads, or, once you type, to any whose title or project has every word of it, with the same dots as in the sidebar. It also starts a thread, in a project too, and leads to the agents, the skills, the MCP servers and the settings.

**Open project**, behind the three dots of a project, shows its page. **General** has its name and its repositories, and deletes it. **Usage** says how many tokens its threads used, how much of what the models read came from the cache, and which threads used the most. It counts the threads there are: a deleted one, or what was rewound, is no longer in it.

**Repositories**, behind the same dots and on that page, connects it to git repositories, one or several. Each is a folder on the computer Cortex runs on:

- **Local folder** connects one you have already, by its path; **Browse…** has you choose it from the folders on that computer.
- **GitHub** clones one, by its `owner/name` or its address, into a folder of its own in the one you choose, or in `data/repositories/<owner>/`, which `REPOSITORIES_DIR` in `.env` changes. It is a clone like any other, for you to work in too. When the folder has a clone of it already, that one is connected.

GitHub is reached with the [GitHub CLI](https://cli.github.com), whose login says which repositories there are for you and whether you may push: install it and run `gh auth login` once. Git has to be 2.31 or newer. A repository with another remote, or with SSH, is fetched as git does it on that computer. Git cannot ask for a password here.

With its first message, a thread of the project gets a [worktree](https://git-scm.com/docs/git-worktree) of each repository in its own folder, on a branch of its own, `cortex/<start of the thread's id>`. It starts from the latest of the default branch, which is fetched then, so not from what you have not pushed; one without a remote starts from the branch that is checked out. When one cannot be had, the thread says why, and your next message tries again: the agent then gets what you wrote before too. In your folder nothing changes but that branch and what git fetched: your files, your branches and what you have not committed stay as they are, and Cortex never deletes a folder of yours. The agent reads the history and changes the files. Its commands cannot commit: git's own files are in your repository, where they cannot write. For the same reason a repository in a temporary folder, where agents can write, is refused. Submodules are not fetched.

A **setup command**, such as `pnpm install`, installs what a repository needs, as agents have no network to do so. It is set as a repository is connected, or in the list of them later, for new threads. It runs in each new worktree before the agent starts, with `sh`, and as in your own terminal: with your network, your files and what is in your environment, but for Cortex's own keys and settings, and with `CI=true`, so that nothing waits for an answer. When it fails, the thread shows the last it wrote, the agent does not start, and your next message tries again in a fresh worktree. **Stop** ends it, and so does half an hour. Only give one for a repository whose scripts you would run yourself. Where a package manager links files to its store, the thread gets copies, so that an agent cannot change what your other projects use.

**What a thread changed** is behind the button at the top of it, such as **3 files +9 −2**, which is there once something is changed. It shows each repository beside the messages, or over the whole screen of a phone, file by file against the commit the worktree began at: what is changed, new, renamed and deleted, also by the setup command, but for what git ignores. It is read again after each turn, and as you open it. A file that is not text, or has more than half a megabyte, is there with its size alone; one with more than 3,000 changed lines with their number, and so are files once 10,000 lines are shown. Of a repository the first 300 files are listed. A git repository the agent made within a worktree is not looked into.

**Comment on what changed** right there: click the number of a line, or the plus beside it, or drag over several, and write what you have to say of them. Your comments are listed under the changes until **Send** gives them to the agent, as one message with the lines they are about. What you write moves along when you click another line. Comments stay when you leave the thread or reload, also one you have not finished, in the browser you wrote them in, as drafts do.

**Ask the agent to commit**, as with "commit it", and Cortex does it for the agent: on the branch of the thread, with your name from git's settings, all that is changed or the files that belong together. The commits are at the top of what the thread changed, with how many files are not committed yet. They are in your repository at once, on that branch, and nothing is pushed by that. Your hooks do not run and the commits are not signed, as nobody is there to unlock a key. Do not stage files in a thread's folder yourself while it works: a commit takes them as they are in the folder. **Deleting the thread deletes its branch**, with the commits that are on no other.

**Create PR**, right of the button for the changes, is there once something is committed in a repository from GitHub. A click pushes the thread's branch, exactly the commits you were shown, and opens a pull request into the default branch with your GitHub CLI login. **Nothing leaves your computer before that.** The pull request says what the commits say. When you ask the agent for a pull request, it writes the title and the description, for the same button; point at the button to see the title.

Then the button says how far the pull request is on GitHub: **Draft**, **Ready**, **Merged** or **Closed**. It opens a list of all the pull requests of the thread, which leads to each and pushes what is committed since; a dot says that there is something to push. A thread has one open pull request for each repository. Once that is merged, what you commit after it makes another one, of the same branch. If you squash as you merge, GitHub lists the earlier commits in the new one too. How far they are is read as you open the thread or the list, after each turn, and as you come back to the page. The agent is not told when you push or merge; it looks before it speaks of that.

A push never overwrites what is on GitHub, and your `pre-push` hook does not run, so files of Git LFS are not uploaded by it. Merging and closing is done on GitHub, where the branch stays when you delete the thread.

A thread keeps the repositories it began with, whatever its project is connected to later. **Deleting a thread deletes its worktrees and their branches.**

**Open in VS Code**, the button with its icon at the top of a thread of a project, opens the folder of the repository the project is connected to, in a window of its own. With several repositories it asks which. That is your own folder, not the worktree the thread changes, so what the agent did is there only once you merge its branch. VS Code has to be on the computer your browser runs on, and so does the folder. Your browser may ask before it opens VS Code, and VS Code before it opens the folder. The button is not on phones and tablets.

**Deleting a project deletes its threads and their files**, once you confirm it: the question says how many there are. The repositories it was connected to stay.

### Agents

An agent is Claude or Codex with a name, a model, an effort, instructions, skills and [MCP servers](#mcp-servers) of its own. **Agents** in the sidebar shows them all and makes new ones; each has a page of its own, where it is changed and deleted. They are kept in the database. Claude and Codex as they are come built in: they cannot be deleted, and only their skills and MCP servers can be changed. The model is one of a fixed list for each, in [model.ts](packages/protocol/src/model.ts): the three latest versions of each family, or fewer when there are no more. A new agent starts on the model its harness runs with, the one picked in the [settings](#settings) or named in `.env`, and keeps it when that changes; the built-in agents follow it. Every agent is shown with the name of its model, as Opus 5.6 for `claude-opus-5-6`. The effort is one of Low, Medium, High, Extra high and Max, in [model.ts](packages/protocol/src/model.ts) too, with the one each model works with unless asked for another; Haiku 4.5 takes none. A thread keeps its agent as it was at the first message: changing the agent later is for new threads only, but for its MCP servers, which every thread of the agent has as they are now. When an agent is deleted, its threads go on with plain Claude or Codex, which does not remember what was said in them before.

### Skills

A skill is instructions an agent reads when a task calls for them, in the [Agent Skills](https://agentskills.io) format: a name, a description of what it does and when to use it, the instructions themselves, and text files beside them, as scripts and references. **Skills** in the sidebar shows them all and makes new ones; each has a page of its own, where it is changed and deleted. They are kept in the database, with every version of each: a save that changes what a skill says adds a version, and renaming it adds none. **Restore** beside an earlier version puts what it said in the form, where saving makes it the latest. The instructions and the files of a skill may have 60,000 characters together.

An agent has the skills that are picked for it on its page, the built-in agents too. It is told what each one is called and what it does, and reads the rest when a task calls for it. A thread takes the skills of its agent as they are at its first message, and keeps them: changing a skill, taking it from the agent or deleting it does not reach a thread that has begun, until that thread takes them again. The end of a thread says when the skills of its agent have changed, and which, with **Update skills** to take them: the agent reads them from its next turn on, and still knows what was said. A thread also takes them when it is switched to another model, and the message box offers those as soon as the other model is picked. Deleting a skill takes it from every agent that has it. The skills of a thread are files in `data/workspace/.skills/<thread id>/`, beside the folder the thread works in, written again from the database each time its agent starts. Claude reads them as a plugin of its own, and names each `cortex:<name>`; Codex is given their folder, and told of them in a note of the app's own, again whenever they change. Neither is told of any other skill, the ones on this machine included.

An agent takes up a skill by itself when a task fits what the skill says it is for. To call one yourself, type `/` in the message box: a menu lists the skills of the thread, narrowed by what you type after it. The arrows mark one, Enter or Tab puts it in the message, and Escape closes the menu. The message is sent as it reads, `/release-notes for v2`, and what follows the name is what the skill is asked. A name typed by hand calls the skill too, anywhere in a message where it is a word of its own; any other word with a `/`, as a path, is left as it is. So is a message that starts with one: `/clear` or `/compact` is read by the agent as any other message, and runs no command of Claude's own. Claude takes up the first skill a message calls, and Codex each of them. Until its first message a thread offers the skills of the agent that is picked.

**Who can start it**, on a skill's page, is you or the agent, as above, unless it says one of the two. With **Only the agent**, the menu leaves the skill out, its name after a slash is ordinary text, and the agent still takes it up when a task fits its description. With **Only you**, the agent is not told of the skill, and has it only once a message calls it: for what is to be done only when you ask, as a deploy. Changing this adds no version.

### MCP servers

An MCP server gives agents tools over the [Model Context Protocol](https://modelcontextprotocol.io), as those of an issue tracker. **MCP servers** in the sidebar shows them all and adds new ones; each has a page of its own, where it is changed and deleted. A server has a name, an address and, when it asks for them, headers. Only servers reached over HTTP can be added, and not those that ask you to sign in with the browser or that run as a command.

The address starts with `https://`, or with `http://` for a server on this computer alone. It is shown as it is, so a key does not belong in it: one with a parameter as `api_key` is refused. For a server that takes its key in the address, write the name of a token in braces in its place, in the path or a parameter: `https://example.com/{search-key}/mcp`. Prefer a header where the server takes one, as many servers log the addresses they are asked for.

A header has a name and says a text, a token, or the one and then the other: `Authorization` with the text `Bearer` and the token `github-work`, or `X-Api-Key` with a token alone. Names and texts are shown as they are. A header whose name says that it is secret, as `Authorization`, `X-Api-Key` or `Cookie`, has to include a token, so that a key is not saved as text by mistake. When a server gets another address, its page says which tokens go there before you save.

An agent has the servers that are picked for it on its page, the built-in agents too. Unlike its skills, they are the same in every thread of the agent, the ones that have begun included:

- **A server you give an agent** is there from the next turn of each of its threads. The agent still knows what was said, but what an earlier turn left running ends. What a thread already holds can then be sent to that server too.
- **A server you take away**, or delete, is out of reach at once, also in the middle of a turn: a call under way is ended, and the agent goes on without it. What the server had already done stays done.
- **A token you replace** is used from the next request on.

**Agents use these tools without asking you**, as nobody could answer them: give each server a token that can do no more than it has to. In a thread, a call reads `server: tool`, with the server's name, and a server that cannot be reached or refuses a request is said there.

Agents never have the tokens. Claude and Codex reach each server through this one, at `/mcp/<id>`, with a pass of their own for as long as the thread's agent runs; Cortex checks each request against what the agent has at that moment, puts the tokens in and sends it on. It follows no redirect, as that would take the tokens along. What a server answers goes to the agent as it is.

### Tokens

A token is a key or a token of yours under a name, for headers and addresses to include. **Tokens**, in the [settings](#settings), shows them all, with the servers that use each; a new one can also be made from a header. Several servers can use the same one, and a token that is replaced is replaced for all of them. Deleting a token deletes the headers that include it; one that is in an address has to be taken out of there first.

A token is saved encrypted, with AES-256-GCM, and is never shown again. The key is in `~/.cortex/secret.key`, made the first time Cortex starts and readable by your account alone, away from the database, so a copy of the database has no token anyone can read. `CORTEX_HOME` in `.env` names another folder, which should have nothing else in it: agents are kept from reading it. Without it the saved tokens cannot be read, and Cortex says which to enter again. None of this keeps a token from other programs you run under your account, which can read both, or have Cortex send it elsewhere by changing the address of a server.

### Settings

**Settings**, at the bottom of the sidebar, says beside it whether the server is reachable, and which of Claude and Codex are set up. It has three parts: **General**, **Agent runners**, and [**Tokens**](#tokens). General has what threads run on unless you pick something else, each saved as you pick it:

- **Agent for new threads**: Claude or Codex, in place of `DEFAULT_HARNESS`.
- **Default Claude model** and **Default Codex model**, in place of `CLAUDE_MODEL` and `CODEX_MODEL`: for the built-in agents and any other without a model of its own. A thread that was not switched to a model goes on with the new one from its next message.

- **Language**: English, Spanish or German, or the one the browser asks for, which it is until you pick another. It is kept in each browser. Agents answer in the language you write to them in, and what the server itself says, as why it refused something, is in English.
- **Notifications**: this browser tells you when an agent finishes while the page is out of sight, as in a tab behind another. A click on one opens the thread. They are off until you turn them on, in each browser, which asks you to allow them first.

What is picked there for agents and models goes before what `.env` says, which holds until then, and again when the agent or the model is no longer there. Keys and folders are set in `.env` alone.

**Agent runners** shows whether Claude and Codex are set up, and how to connect each: with a key, through a gateway or, for Codex, on a ChatGPT plan. Each is one of these:

- **Connected**: the login was tried, and works.
- **Login refused**: there is one, and it is not accepted.
- **Not checked**: there is one, and it could not be tried, as without a network. It can be used, and may work.
- **Not set up**: there is none.

A login is tried as Cortex starts, when one comes or goes, and after a turn that failed. One that did not work is tried again each minute, and all are with **Check again**. That lists the models of a key or reads what is used of a ChatGPT plan, and costs nothing. Until a login works, or could at least not be ruled out, the built-in agent of its harness is not offered, an agent of yours that runs on it cannot be picked, and its threads take no message.

## Layout

```
apps/server           Express REST API, WebSocket server, Claude and Codex agents
apps/web              React, Vite and Tailwind client
packages/protocol     the protocol: zod schemas and types both apps use
packages/codex-agent  Codex through `codex app-server`, in the shape of the Claude Agent SDK's query()
e2e                   end-to-end tests of the whole app
tooling/              the ESLint and TypeScript configs every package extends
data/                 what the app keeps: the threads in SQLite, Claude's and Codex's own folders,
                      workspace/, where the agents work, and repositories/, for clones (git-ignored)
```

The instructions every agent has are in [thread.constants.ts](apps/server/src/thread/thread.constants.ts); Claude's default model and tools in [claude.constants.ts](apps/server/src/harness/adapters/claude/claude.constants.ts) and its sandbox in [claude-options.ts](apps/server/src/harness/adapters/claude/claude-options.ts), Codex's default model and settings in [codex.constants.ts](apps/server/src/harness/adapters/codex/codex.constants.ts), and its sandbox in [permissions.ts](packages/codex-agent/src/permissions.ts). [coding-conventions.md](coding-conventions.md) says how the code is written.

## Protocol

| REST                                                      |                                                                                                                                                                    |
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
| `DELETE /api/threads/:id`                                 | delete a thread and stop its agent                                                                                                                                 |
| `POST /api/threads/:id/files?name=`                       | give a thread a file, which is the body, for a message to go with; answered with its `id`                                                                          |
| `GET /api/threads/:id/files/:fileId`                      | download a file                                                                                                                                                    |
| `DELETE /api/threads/:id/files/:fileId`                   | delete a file that went with no message; refused for one that did                                                                                                  |
| `/mcp/:id`                                                | the MCP server itself, for the agents alone: `POST`, `GET` and `DELETE`, with the pass of a session                                                                |
| `GET /health`                                             | check the server and its database are up                                                                                                                           |

| WebSocket, at `/ws`             |                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| client: `subscribe`             | follow a thread, leaving the one before; answered with `subscribed`. Every command has a `commandId`, which the answers give back                                                                                                                                                                                               |
| client: `look`                  | say that the page went out of sight, or is back, with `isLooking`: what the agent finishes is seen only by a client that looks. A `subscribe` can say so too                                                                                                                                                                    |
| client: `send`                  | send a message to the agent of the thread the client follows; the first can name the agent the thread is with, and any the model of its harness it goes on with, and the effort. With `rewindTo`, in place of an earlier message of the user's, which the thread is rewound to first. `fileIds` names the files that go with it |
| client: `stop`                  | end the turn the agent of the followed thread is on                                                                                                                                                                                                                                                                             |
| client: `update_skills`         | have the followed thread take the skills of its agent again, as they are by now; between turns only                                                                                                                                                                                                                             |
| client: `rewind`                | take a message of the user's and everything after it out of the followed thread, for its agent too; between turns only                                                                                                                                                                                                          |
| client: `send_now`              | have a message that waits, named by the `commandId` of its `send`, go to the agent in the turn under way: as soon as the agent uses a tool, or as the next turn when the turn ends first                                                                                                                                        |
| client: `unqueue`               | take a message that waits, named the same way, out of the queue unsaid, and its files out of the thread; with `keepFiles` those stay, to be sent again                                                                                                                                                                          |
| server: `connected`             | the connection is ready                                                                                                                                                                                                                                                                                                         |
| server: `subscribed`            | what was said so far, the tool calls, what each turn took, whether the agent is working, its reply so far and the messages that wait; again, to everyone on the thread, once it was rewound                                                                                                                                     |
| server: `message_queued`        | a message was sent while the agent works, and waits for its turn                                                                                                                                                                                                                                                                |
| server: `queue_changed`         | the messages that wait, as they are by now: one was taken out, or is to go before the others                                                                                                                                                                                                                                    |
| server: `message_added`         | a message was said, by someone or by the agent, whole                                                                                                                                                                                                                                                                           |
| server: `message_delta`         | a piece of the reply the agent is writing                                                                                                                                                                                                                                                                                       |
| server: `tool_started`          | the agent started using a tool, with its input                                                                                                                                                                                                                                                                                  |
| server: `tool_finished`         | the tool finished, or failed                                                                                                                                                                                                                                                                                                    |
| server: `turn_started`          | the agent started a turn                                                                                                                                                                                                                                                                                                        |
| server: `turn_ended`            | the turn ended, completed, stopped or failed, with how long it took and the tokens it used                                                                                                                                                                                                                                      |
| server: `threads_changed`       | to every client: a thread was created or deleted, or its status changed                                                                                                                                                                                                                                                         |
| server: `agents_changed`        | to every client: an agent was created, changed or deleted                                                                                                                                                                                                                                                                       |
| server: `harnesses_changed`     | to every client: a login came, went, or works or fails by now, or a default was picked                                                                                                                                                                                                                                          |
| server: `skills_changed`        | to every client: a skill was created, changed or deleted                                                                                                                                                                                                                                                                        |
| server: `projects_changed`      | to every client: a project was created, renamed or deleted, or its repositories changed                                                                                                                                                                                                                                         |
| server: `mcp_servers_changed`   | to every client: an MCP server was added, changed or deleted                                                                                                                                                                                                                                                                    |
| server: `access_tokens_changed` | to every client: a token was saved, changed or deleted                                                                                                                                                                                                                                                                          |
| server: `thread_deleted`        | the thread was deleted, here or elsewhere                                                                                                                                                                                                                                                                                       |
| server: `command_rejected`      | a command could not be read, its thread was not found, it named another agent than the thread's, or it would rewind a thread or update its skills while its agent works                                                                                                                                                         |
| server: `agent_trouble`         | something holds the agent up, as a connection it has lost; it goes on once it can                                                                                                                                                                                                                                               |
| server: `mcp_server_failed`     | an MCP server of the agent could not be reached, or refused what it was asked; the agent goes on without it                                                                                                                                                                                                                     |
| server: `agent_failed`          | the agent could not start or stop, or stopped unexpectedly, which also ends its turn as one that failed                                                                                                                                                                                                                         |
| server: `agent_reset`           | the agent could not pick up the thread where it left off, and goes on without what was said                                                                                                                                                                                                                                     |

The schemas are in [packages/protocol/src](packages/protocol/src).

## Commands

| Command                                     |                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                  | run the server and the client, reloading on change                                                                                |
| `pnpm typecheck`, `pnpm lint`, `pnpm test`  | check every package; needs no credentials                                                                                         |
| `pnpm test:browser`                         | component tests in Chromium; first run `pnpm --filter web exec playwright install chromium`                                       |
| `pnpm test:e2e`                             | end-to-end tests of the built app in the same Chromium, with the real agents and stand-ins for their models; needs no credentials |
| `pnpm format`, `pnpm format:check`          | format, or check the formatting                                                                                                   |
| `pnpm --filter server db:generate --name …` | write a migration after changing a table, in a `*.schema.ts` of `apps/server/src`; the server applies it when it starts           |

## Limits

- Threads are kept in SQLite, at `DATABASE_URL`, and a thread's agent picks up where it left off after a restart, from the SDK's own transcripts: Claude's under `data/claude/projects/`, Codex's under `data/codex/sessions/`. A turn under way when the server stops ends as interrupted, and what the agent had written by then is kept. Deleting a thread leaves its transcript there.
- Claude's commands cannot clone or create a git repository, change its settings, or use SSH: its sandbox prevents it. Claude cannot run on a machine without a sandbox; on Linux it needs `bubblewrap` and `socat`.
- Agents' commands have no network, so they cannot install packages or push to a repository. The agents' own web search and page reading work. Nor can commands open a port, so an agent cannot start a dev server: they could reach this app's own server otherwise, which asks for no login.
- A thread's agent is chosen before its first message, and stays: what was said belongs to one agent. Its model can change, among those of the same harness, and the effort asked of it. Changing either closes the agent's session, which the next message continues, so a command an earlier turn left running ends.
- A message that waits can be sent now: the agent then gets it while it uses a tool, and reads it in the turn under way once that tool is done. Codex lets the command it was waiting for run on. While the agent only writes, the message starts the next turn instead, before the others that wait. The turn it joins goes on with the model it started with, also when the message named another.
- A file you added and did not send stays in the thread when the page is closed, unseen, until the thread is deleted. So does one of a message that waited as the server stopped.
- Tool calls are kept with what the agent gave the tool and whether it failed, not with what the tool answered, which the page never shows.
- A message sent while the agent works waits for its turn, at the end of the thread, where it can be sent now, edited or removed. An edited one goes back to the end of the queue. Rewinding a thread to a message that was sent into a turn has the agent start anew, without what was said before: nothing says where its session was by then.
- Rewinding a thread, or editing a message in it, takes messages out for good and leaves the agent's files as they are: what it wrote or ran since is still in its folder. It closes the agent's session, as changing the model does, so a command an earlier turn left running ends. The agent goes on in a copy of its transcript that ends where the thread now does; the transcript it was copied from stays on disk.
- There are no accounts: whoever uses this machine's browser sees every thread.
- Stop ends the turn and the commands it started, also those in the background. What an earlier turn left running goes on.
- A thread's agent process stops after 30 minutes without a turn, and with it whatever it left running in the background, such as a dev server; the next message starts it again where it left off.
