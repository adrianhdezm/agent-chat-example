# Cortex

`coding-conventions.md` is the working guide for this repository. Before you change code, read the section for what you are about
to touch, and follow it. A change that breaks one of its rules changes that file in the same commit.

What is most often got wrong:

- **On the server, a file is one concept: one function or one class.** Write a piece where it is used, or give it a file of its
  own. Do not add a private function beside the one you are working on, and do not cut a function up to pass a size limit. Lint
  refuses both.
- **Where a file goes follows from what it is**, not from what is convenient: "The server's folders" in the conventions has the
  domains, the concept folders inside them, and what is in `platform/`.
- **A change is done when the checks pass**: `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm format:check`, and
  `pnpm test:e2e` when it touches what a thread does. Read each command's exit code, not the last line it prints.
