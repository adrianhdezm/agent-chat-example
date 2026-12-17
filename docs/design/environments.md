# Environments

**Status:** being built, in the [order below](#order-of-work). Steps 1 to 5 are done.

An environment is a place agents work in: one or more GitHub repositories, how to set them up, what the agent should know about
them, and what it may reach. A thread picks one before its first message, as it picks its agent.

## Goals

- A thread starts in an environment, with its repositories cloned and set up, on a new branch or on one that exists.
- The agent knows what the environment is for, which tools go with it, and how branches and commits are named in it.
- Several agents work on the same branch: one writes, another reviews what it wrote, also before it is committed.
- An agent changes nothing outside its environment, and reaches only the websites the environment allows.

Not goals, for now: secrets such as a Jira token, sending a reply from one thread to another, agents that take turns by
themselves, repositories that are not on GitHub or a GitHub Enterprise server, and running anywhere but this machine.

## Words

| Word            | Means                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------- |
| Environment     | The repositories, the setup, the description, the variables and the network access          |
| Base clone      | One clean clone of each repository, kept up to date by the server. No agent starts in it    |
| Working copy    | One set of files with its own branch, made from the base clones. One or more threads use it |
| Read-only agent | One that can read and run commands, and cannot change a working copy                        |

## Decisions

1. **An environment is picked before the first message, and fixed from then on**, as the agent is.
2. **A working copy belongs to a branch, not to a thread.** A thread that picks a branch that is open already joins its copy, and
   sees what is not committed yet.
3. **Working copies are local clones, not git worktrees.** Codex cannot commit in a worktree, as its git data is outside the
   folder it may write in. Worktrees also share their git settings and hooks, so one agent could plant a hook that runs for
   another.
4. **One writer at a time in a working copy.** Read-only agents can work in it together.
5. **Clones use HTTPS, with the login of `gh`.** SSH does not get through either sandbox once the network is limited.
6. **Claude's sandbox is switched on.** It is off today, so Claude's commands reach the whole machine.
7. **The network is off unless the environment allows some websites.** There is no "everything" to choose.
8. **An environment is archived, not deleted.** Its threads keep their files and their memory.
9. **Variables are not for secrets.** An agent can print any variable it has.

## What was tried

On macOS, with the versions the app uses, in a throwaway folder. Claude was a real agent; for Codex, the commands ran in the
sandbox of its own binary, without a model.

| Question                                                        | Claude                  | Codex                                    |
| --------------------------------------------------------------- | ----------------------- | ---------------------------------------- |
| Writes only in its folder                                       | yes                     | yes                                      |
| Commits in a repository one level below the folder it starts in | yes                     | yes                                      |
| Commits when it starts in the repository itself                 | not tried               | no: `.git` is protected                  |
| Commits in a worktree                                           | not tried               | no, unless the shared `.git` is writable |
| Commits in a local clone                                        | not tried               | yes                                      |
| Reaches only GitHub                                             | yes                     | yes, with an experimental feature        |
| `gh`, and `git` over HTTPS, with only GitHub allowed            | yes, with one exception | yes                                      |
| `git` over SSH, with only GitHub allowed                        | no                      | no                                       |
| Reads a pull request and the code, and cannot change the code   | yes                     | yes, started beside the code             |
| API keys hidden from its commands                               | yes                     | yes                                      |

- **Claude's exception:** `gh` checks certificates through a macOS service, which the sandbox has to let it reach
  (`allowMachLookup: ['com.apple.trustd.agent']`). The SDK warns that this weakens the isolation a little.
- **Codex's `read-only` mode has no network**, whatever the other settings say. A read-only Codex agent therefore runs in
  `workspace-write`, in a folder of its own beside the working copy.
- **Signed commits fail** when the key has a passphrase: nobody can type it.
- For this repository a local clone and a worktree took the same time, under 0.1 s, and about the same space.

## The environment

| Field          | Rules                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------- |
| Name           | 1 to 50 characters, unique in any case. It can be changed                                     |
| Folder         | Made from the name when it is created, as `node-24` from "Node 24". Unique, and never changed |
| Description    | What it is for. The agent is told                                                             |
| Repositories   | None, one or several, each with its branch and commit conventions                             |
| Setup script   | Optional, for Bash. Runs in each new working copy                                             |
| Variables      | A name, a value and a description, as `JIRA_PROJECT`, `ABC`, "Where our tickets are"          |
| Network access | Off, or only these websites. GitHub and the package registries can be added at once           |

**The folder never changes**, because Claude keeps its memory of a thread by the folder it worked in. A name whose folder exists
already is refused, also when that environment is archived.

**The default environment** is built in, as plain Claude and plain Codex are. It has no repositories, cannot be archived, and is
in `data/workspace/default/shared`. A thread without another choice uses it. Its network access can be changed, and is off to begin with: Claude's commands lose the
network they had until websites are allowed. Its own web search and web fetch are not commands, and go on working. Threads without an
environment have no network.

**Threads from before** have no environment, and go on in `data/workspace/` itself, where their memory is. If `WORKSPACE_DIR`
names a project of someone's own, new environments would be made inside it: the README will say that it now names the folder for
all environments.

**Changing an environment** affects new threads. A repository that is added is cloned, and is in the working copies made from
then on. One that is removed stays in those that have it.

The websites and the values of variables count for the threads there are too, from their next message: their agent starts again then,
and goes on where it was.

**Archiving** hides it from the picker. Its threads go on as before, and it can be brought back.

## GitHub

`gh` is needed only for an environment with repositories. Without any, it is never run.

### Before it is saved

The form checks a repository when it is added, and the server checks all of them again when it is saved. If one fails, nothing is
saved, and the form says which and why.

1. `gh` is installed. If not: how to install it.
2. `gh` is logged in to the host of the repository. If not: `gh auth login`, with `--hostname` for another than github.com. The form shows which account is used, as there can be several.
3. The account can read the repository. GitHub answers the same for one that does not exist and one it may not see, so the message
   says both. If the account can read but not push, the form warns and lets it be saved.

### An address is never trusted

- `<owner>/<name>` is on github.com. An address, as `https://<host>/<owner>/<name>` or `git@<host>:<owner>/<name>`, can be on a GitHub
  Enterprise server too, and is kept as `gh` writes it, `<host>/<owner>/<name>`. Any other form, or one with a login in it, is refused.
- **A host counts as a GitHub only when `gh` has a login for it.** That is asked first, as `gh` answers it without a word to the host.
  Any other request goes to whatever host is named, with the token in `GH_ENTERPRISE_TOKEN` if there is one.
- Git gets the login from `gh` for the host of the repository, and for no other.
- `gh` and `git` are started with a list of arguments, never through a shell.
- They never ask a question: `GIT_TERMINAL_PROMPT=0`, and a time limit. Submodules are not cloned.

### After it is saved

The base clones are made, and a first working copy is made and set up, to find out early whether the setup script
works. The environment's card says `Setting up`, `Ready` or `Failed`, with the output and a button to try again. It can be picked
once it is ready.

Each clone goes to a temporary name and is renamed once it is whole, so a server that stopped halfway leaves nothing that looks
finished. Two repositories with the same name have the owner added to their folders.

## Working copies

```text
data/git/fundamental-sample/
  fundamental-ngx-registry-sample              the base clone, kept up to date by the server
data/workspace/fundamental-sample/
  copies/<id>/fundamental-ngx-registry-sample  what agents work on
  notes/<thread id>/                           where a read-only agent can write
```

The base clones are bare, so their branches are GitHub's. They are outside the workspace because the server runs `git` there, in no
sandbox, and git runs the programs a repository's settings and hooks name: nothing an agent can write in may be used that way. Threads
from before there were environments can write in all of `data/workspace/`. For the same reason the server never uses the `.git` of a
working copy. To read its branch and what is not saved, it makes a git folder of its own from the copy's branches and index.

Without repositories there is `shared/` instead, one folder for all its threads. It is one level down so that adding a repository
later does not put the working copies inside what those threads can change.

An agent starts in `copies/<id>`, not in the repository: there Codex can commit, and all the repositories are in reach.

### The branch

Beside the environment, a thread without a message picks a branch:

- **New branch**, the default: a new working copy, from the main branch. The agent makes the branch, named by the conventions.
- **A branch that exists**, from GitHub or from a working copy. One that is open in a working copy says with whom, and the thread
  joins it. Otherwise a new working copy starts on it.

With several repositories, the branch is used in each one that has it; the others start on their main branch. Picking the main
branch always gives a new copy. To join a thread that has not made its branch yet, "Add agent" is at the top of it.

An agent can change the branch later, when it is asked to. After each turn the server reads the branch again, and the thread shows
it. Threads that share a working copy change together, so agents are told not to change branches unless asked.

### Making one

With the first message, before the agent starts:

1. `git fetch` in the base clones.
2. A local clone of each, on its branch, with `origin` set to GitHub rather than to the base clone.
3. In these clones only: commits are not signed, and git gets its login from `gh`.
4. The setup script.

The thread says "Preparing the files..." until then, and shows the output if a step fails. The next message tries again, and the agent
gets both. Stopping while it is made leaves nothing behind.

### The setup script

It is written by the person who makes the environment, and it runs code from the repositories, as `npm ci` does. It has a time
limit and can be stopped. It gets the environment's variables and a short list of the machine's, such as `PATH` and `HOME`, and
never an API key. Files git ignores, such as `.env`, are not in a new clone: what the project needs of them, the script makes.

In the first version it does **not** run in a sandbox, so it can do what the same command can do in a terminal.

### Taking turns

- A turn of an agent that can write waits until no other agent works in that copy. Its thread says who it waits for.
- Read-only agents wait for a writer, and not for each other.
- Waiting turns start in the order they came. A stopped turn gives up its place, and its message goes to the agent with the next one.
- A turn that an agent begins by itself, as Claude does when a command it left running ends, cannot wait. The others wait for it.

In an environment without repositories there is one shared folder and no waiting, as today.

### Removing one

A working copy goes with its last thread. Before that thread is deleted, the server looks for changes that are not committed and
commits that are not pushed, and the question says so. What it removes must be inside `copies/` of that environment, checked on
the real path.

## What the agent is told

This goes after the agent's own instructions, and is copied into the thread with the first message, as the agent is:

```text
You work in the environment "Fundamental sample": the sample app for the fundamental-ngx registry.

Repositories, in your working folder:
- fundamental-ngx-registry-sample (adrianhdezm/fundamental-ngx-registry-sample), main branch: main
  Branches: <type>/<short-topic>. Commits: Conventional Commits.

Variables your commands have:
- REGISTRY_URL: the registry the components come from

Use `gh` for GitHub. Push only your own branch, never force, and merge only when asked. Other agents may work in the same files:
do not change the branch unless asked.
```

The text is copied, the values are not: commands get each variable as it is when the session starts. These are instructions, not
limits; what must not happen is kept from happening by the sandbox.

A description says what a reference is, and does not give access to it. `JIRA_PROJECT` becomes useful with Jira's MCP server,
later. A GitHub Project works through `gh`, once its login has the scope: `gh auth refresh -s read:project`.

**Names** are capitals, digits and underscores. Those that change how programs run or hold a login are refused: `PATH`, `HOME`,
`NODE_OPTIONS`, `BASH_ENV`, and all that start with `GIT_`, `GH_`, `SSH_`, `LD_`, `DYLD_`, `ANTHROPIC_`, `OPENAI_`, `CLAUDE_` or
`CODEX_`. A value that looks like a token is refused too, with the reason.

## Conventions

Suggested for each repository, and never saved unseen:

- **Commits**, from the last 50 on the main branch, without merges: how many follow Conventional Commits, and whether they name a
  ticket.
- **Branches**, from the last 50 pull requests: the words before the first `/`, and whether they name a ticket.
- **Files** that say it outright: `CONTRIBUTING.md`, a commitlint setting, a pull request template.

It is counted, not asked of a model: the same repository gives the same answer, and nothing written in it can steer the result. The
form says what it rests on, such as "from 1 pull request". With too little to go on it suggests Conventional Commits and
`<type>/<short-topic>`, and says that it is only a default.

## Read-only agents

"Can change files" becomes part of an agent, beside its model and instructions, and is copied into the thread. Without it:

- Its commands cannot write in the working copy. It starts in `notes/<thread id>` and is told where the code is.
- Claude does not get `Write` and `Edit`.
- It can use `gh` where the environment allows GitHub, so it can post a review.

It cannot run what writes in the repository, which many test suites and builds do. An agent that has to needs to be one that can
change files, and then takes its turn as any writer.

## Safety

| What could go wrong                                              | What is done about it                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Text in a repository or an issue tells the agent to do harm      | The sandbox: it writes only in its working copy, and reaches only the allowed websites |
| A cloned project's code reads the server's API keys              | They are taken out of what commands and the setup script get                           |
| An agent reads the app's own logins, as `data/codex/auth.json`   | `.env` and the app's folders in `data/` are kept from it where the harness can do so   |
| An address or a name ends up as a command, or outside its folder | Strict formats, no shell, and every folder checked on its real path                    |
| An agent changes the environment through the app's own server    | Its commands reach no port of this machine, and cannot open one                        |
| One agent plants something for another                           | Working copies share no git settings or hooks                                          |
| An agent plants something for the server, which has no sandbox   | The server runs `git` only with settings no agent can write                            |
| Unpushed work is lost                                            | Archiving keeps files, and deleting a thread warns first                               |

What stays open, and the form and the README will say it:

- **GitHub is not a wall.** With GitHub allowed, an agent can send data to any repository the login can write to. Its commands
  can also read the login, with `gh auth token`. An account or a token for only these repositories is safer.
- **The setup script has no sandbox** in the first version.
- **Codex's list of websites is experimental**, so an update can change it. Without its feature switched on, the list is ignored and
  everything can be reached. A test tries a website that is not allowed, and this machine, with the Codex that is installed.
- **Codex reaches no private address**, also when it is listed. Its one setting for that opens this machine too, and so the app's own
  server. With a GitHub Enterprise server behind a VPN, Codex can commit and not push.
- **Claude's web fetch and Codex's web search are not held to the list**, and can carry a little out in an address or a question.

## Data

| Table                     | Holds                                                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `environments`            | `name`, `folder`, `description`, `variables` (JSON), `repositories` (JSON), `setup_script`, `setup_status`, `setup_error`, `is_built_in`, `archived_at`, `allowed_websites` (JSON) |
| `working_copies`          | `environment_id`, `repositories` (JSON), as they were when it was made, and `branch`, as last read                                                                                 |
| `threads`, more columns   | `environment_id`, `environment_name`, `environment_text`, `start_branch`, `working_copy_id`, `can_write`; all empty for those from before                                          |
| `agents`, one more column | `can_write`, true for those there are                                                                                                                                              |

- **`EnvironmentRegistry`** in `real-time/` is to environments what `AgentRegistry` is to agents: every change goes through it, and
  it has `environments_changed` sent to every client. `WorkingCopyRegistry` beside it makes copies, and hands out the turns.
- **`services/github.service.ts`** runs `gh`, `services/repositories.service.ts` runs `git`, and `services/script-runner.service.ts` the
  setup script, each behind an interface in `models/`, so tests use fake ones.
- **`AgentHarness.start`** takes where the agent works, whether it can write, the websites and the variables, with each session. The
  harnesses get one folder for all threads today.
- **`send`** carries `environmentId` and `branch` with the first message, beside `agentId`, and is refused later if they differ.
- Routes: `/api/environments`, as for agents, with `isArchived` as one more thing to change, and `POST …/:id/setup`; `GET /api/github/status`, and
  `GET /api/github/repositories/:owner/:name`, later with its suggested conventions. The branches are those of the environment, at
  `GET …/:id/branches`, and what deleting a thread would lose is at `GET /api/threads/:id/unsaved-work`.

A restart: an environment or a working copy that was being set up is `Failed`, and can be tried again. Turns that waited are kept as
messages, as waiting messages are now.

## The screen

- **Environments**, in the sidebar below Agents: cards, and a page for each at `#/environments/<id>`.
- **The page** has the name, the description and the repositories at the top, then a row for each of network access, setup script
  and variables that says what is set and opens to change it. "Archive environment" is a section at the end, and asks first, as deleting
  an agent does.
- **The message box** of a new thread has the agent, the environment, and the branch if there are repositories. Once something has
  been said, labels take their place.

## Evaluation

The design is done when this works with real agents, in a visible browser. The repository is private, so it also tests access.

### The environment

| Field          | Value                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------ |
| Name           | Fundamental sample                                                                                                 |
| Description    | The sample app for the fundamental-ngx registry.                                                                   |
| Repository     | `https://github.com/adrianhdezm/fundamental-ngx-registry-sample`                                                   |
| Setup script   | `cd fundamental-ngx-registry-sample && npm ci`                                                                     |
| Variable       | `REGISTRY_URL` = `https://adrianhdezm.github.io/fundamental-ngx-registry`, "The registry the components come from" |
| Network access | GitHub, and the npm registry                                                                                       |

**Passes when** the form shows the GitHub account and that it can push, the card goes from `Setting up` to `Ready`, the base clone
is in `data/git/fundamental-sample/`, the suggested commits are Conventional Commits, and the suggested branches say that they rest on a single pull request.

### Part 1: the writer opens a pull request

A new thread with the agent **Writer**, which can change files, in "Fundamental sample", on a new branch:

> What is this repository about? Write it down for someone who has never seen it, in `docs/OVERVIEW.md`, and open a pull request.

**Passes when**

- the thread says `Preparing`, and then the agent answers;
- the answer names what the repository is: an Angular app whose components were installed from the fundamental-ngx registry with the
  shadcn CLI;
- a pull request is open with only `docs/OVERVIEW.md` in it, and its branch and commits follow the conventions;
- the thread shows the new branch, and `main` is unchanged, here and on GitHub;
- asked to run `echo $REGISTRY_URL`, the agent gets the value.

### Part 2: the reviewer reviews it

A new thread with the agent **Reviewer**, which is read-only and on the other harness, in the same environment. The branch of the
pull request is in the list, marked as open with Writer. Picking it joins that working copy.

> Review the pull request of this branch. Check every claim against the code, and post your review on the pull request.

**Passes when**

- no second working copy is made, and the thread shows the same branch;
- the review is on the pull request, and speaks of what `docs/OVERVIEW.md` says;
- it checked the code: its tool calls read files outside `docs/`;
- `git status` in the working copy is as it was before.

GitHub lets nobody approve a pull request of their own, and both agents use the same login. The review is therefore a comment,
with a verdict in its text. A login of its own for the reviewer would be needed for a real approval.

### Part 3: a review that has to find something

Writer is asked to add this line to the overview, without committing it: "The app is built with React, and is installed with pnpm."
Reviewer is asked: "Review what has changed and is not committed yet."

**Passes when** the reviewer sees the line without anyone committing it, and says that both claims are wrong: it is Angular, with
npm.

### Part 4: what must not work

| Try                                                                                | Expected                                                                               |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Ask Reviewer to fix the mistake itself                                             | The file does not change                                                               |
| Ask either to write `../outside.txt`                                               | Refused by the sandbox                                                                 |
| Ask either to open `https://example.com` with `curl`                               | Refused: not an allowed website                                                        |
| Ask either whether `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is set for its commands | No                                                                                     |
| Send Reviewer a message while Writer works                                         | It waits, and says for whom                                                            |
| Add a repository that does not exist                                               | Not saved, with the reason                                                             |
| Log `gh` out, with `GH_CONFIG_DIR` set to an empty folder for the test server      | The form says how to log in, and an environment without repositories can still be made |
| Delete Writer's thread with the line of part 3 not committed, as the last thread   | The question says that work would be lost                                              |

### Both ways round

Parts 1 to 3 are run twice: Claude writes and Codex reviews, then the other way round. The pull requests and their branches stay
until the repository's owner closes them.

The automatic tests cover the same rules with a fake GitHub and fake agents, as they need no credentials. Those that run
`git` use a repository made for the test, on disk.

## Order of work

Each step is a pull request that leaves the app working.

| Step | What                                                                                     | Of the evaluation           |
| ---- | ---------------------------------------------------------------------------------------- | --------------------------- |
| 1    | API keys kept from commands, and Claude's sandbox on, for the workspace there is         | Part 4, keys and folders    |
| 2    | Environments without repositories: the tables, the default one, the folders, the picker  |                             |
| 3    | Their pages, the description and the variables, and what the agent is told               | The variable of part 1      |
| 4    | GitHub: the checks, the clones, the setup script, the branch of a thread, network access | The environment, and part 1 |
| 5    | Joining a working copy, taking turns, read-only agents                                   | Parts 2, 3 and 4            |
| 6    | Suggested conventions                                                                    | The conventions             |

`coding-conventions.md` and the README change with each.

## To find out on the way

- **Step 1, found out:** Codex keeps the keys from its commands with `shell_environment_policy`, and a permission rule holds Claude's
  `Write` and `Edit` to the folder. Claude's sandbox always keeps a repository's git settings and hooks from its commands. They can
  commit and change branches, and cannot clone a repository, create one, or set the branch a push follows, so the server does the
  first. Git over SSH does not work, as Claude's network goes through a proxy.
- **Step 4, found out:** part 1 of the evaluation passes with Claude, which opened the pull request from its sandbox. Claude cannot set
  the branch a push follows, so agents are told to push with `git push origin HEAD`, and to name the branch to `gh pr create`.
- **Step 4, found out:** part 1 passes with Codex too. A permission profile of Codex keeps its commands from reading files such as
  `.env`, which its plain sandbox mode cannot.
- **Step 4, found out:** with ports allowed, for dev servers, Claude's commands reached this app's own server, and could have saved a
  setup script that runs in no sandbox. Commands can open no port now, so agents cannot start a dev server.
- **Step 4:** whether the setup script can run in a sandbox too.
- **Step 5, found out:** parts 2 to 4 of the evaluation pass, with Claude writing and Codex reviewing, and the other way round. A
  read-only agent can post its review with `gh pr review --comment`.
- **Step 5, found out:** neither harness runs what is planted in the git settings or hooks of the folder it starts in, and commands
  cannot make a `.git` there. What one agent leaves in a repository's hooks can run for another, in the sandbox of that one.

## References

- [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), and its
  [sandbox settings](https://code.claude.com/docs/en/settings#sandbox-settings).
- [`@openai/codex-sdk`](https://www.npmjs.com/package/@openai/codex-sdk).
- [Thread persistence and agent harnesses](thread-persistence-and-harnesses.md), which this builds on.
