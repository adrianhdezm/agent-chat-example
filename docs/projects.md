# Projects

A project groups threads, and can be connected to one or several git repositories for its threads to work on. A thread stays in the project it was started in.

**Deleting a project deletes its threads and their files.** The repositories it was connected to stay.

A project's **Usage** counts the threads there are: what was deleted or rewound is no longer in it.

## Connecting a repository

- **Local folder** connects one that is on the computer Cortex runs on.
- **GitHub** clones one into the folder you choose, or into `data/repositories/<owner>/`. If that folder has a clone of it already, that one is connected.

You need git 2.31 or newer. GitHub is reached with the [GitHub CLI](https://cli.github.com): install it and run `gh auth login` once. Any other remote, or one over SSH, is fetched as git does it on your computer, but git cannot ask for a password here.

A repository in a temporary folder is refused, as agents can write there. Submodules are not fetched.

## Worktrees

With its first message, a thread gets a [worktree](https://git-scm.com/docs/git-worktree) of each repository, on a branch of its own, `cortex/<start of the thread's id>`.

- The branch starts from the latest default branch of the remote, **so not from what you have not pushed**. Without a remote, it starts from the branch that is checked out.
- Your own folder gets that branch and what git fetched. Your files, your branches and what you have not committed stay as they are.
- A thread keeps the repositories it began with, whatever its project is connected to later.
- **Deleting a thread deletes its worktrees and branches**, with the commits that are on no other branch.

**Open in VS Code** opens your own folder, not the worktree, so what the agent did is there only once you merge its branch.

## Setup commands

Agents have no network, so they cannot install what a repository needs. A setup command, such as `pnpm install`, does that in each new worktree before the agent starts.

- It runs [outside the sandbox](security.md#what-agents-can-do), with your network, your files and your environment, but without Cortex's own keys and settings. **Only give one for a repository whose scripts you would run yourself.**
- It runs with `sh` and `CI=true`, and is ended after half an hour.
- When it fails, the agent does not start. Your next message tries again in a fresh worktree.
- Changing it is for new threads.

## Reviewing changes

A thread shows what it changed against the commit its worktree began at, also what the setup command changed, but not what git ignores. Comments you write on lines go to the agent as one message, once you send them.

Large changes are cut: a file with more than 3,000 changed lines or half a megabyte is listed without its content, and so are files past 10,000 lines in all. At most 300 files are listed for each repository.

## Commits

Ask the agent to commit, and Cortex does it on the thread's branch, with your name from git's settings. The commits are in your repository at once, and nothing is pushed.

- Your hooks do not run, and the commits are not signed.
- Do not stage files in a thread's folder while the agent works: a commit takes them as they are in the folder.

## Pull requests

For a repository on GitHub, you can open a pull request once something is committed. **Nothing leaves your computer until you click the button**, also when you ask the agent for a pull request: it only writes the title and the description.

- The click pushes exactly the commits you were shown, and opens a pull request into the default branch with your GitHub CLI login.
- A push never overwrites what is on GitHub. Your `pre-push` hook does not run, so files of Git LFS are not uploaded.
- A thread has one open pull request for each repository. What you commit after it is merged makes another one, from the same branch. If you squash as you merge, GitHub lists the earlier commits in the new one too.
- You merge and close on GitHub. The branch there stays when you delete the thread.
