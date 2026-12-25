# Coding Conventions

How Cortex is built and how to change it: an Agent Development Environment (React, Express, WebSocket, Claude Agent SDK) monorepo project, following the
`consult-stack-knowledge` docs it was built from. It is the working guide for everyone who changes the code, people and agents
alike. The code follows every rule here; a change that breaks one changes this file in the same commit.

## Contents

- [Code style](#code-style)
- [pnpm](#pnpm)
- [TypeScript](#typescript)
- [REST API](#rest-api)
- [UI components](#ui-components)
- [Testing](#testing)
- [Node](#node)
- [Node + TypeScript](#node--typescript)
- [Express](#express)
- [Tailwind](#tailwind)
- [shadcn](#shadcn)
- [Pino](#pino)
- [Express + Pino](#express--pino)
- [ESLint](#eslint)
- [TypeScript + ESLint](#typescript--eslint)
- [Prettier](#prettier)
- [ESLint + Prettier](#eslint--prettier)
- [Vitest](#vitest)
- [Vite](#vite)
- [This project](#this-project)

## Code style

- **Comments explain why, and only where the code cannot**; doc comments on exports say what the thing is or does; never
  restate the code.
- **Named exports only**, except where a tool requires a default export (a file a tool loads by convention, as its
  technology doc says).
- **A size limit that fires is answered with a concern that gets a file of its own**, never with a piece moved aside in
  the same file. A limit that does not fit a kind of file is changed for that kind, with the reason.
- **Every suppression says why**, next to where it applies, as narrowly as possible.
- **Handle absence; never assert it away.**
- **Narrow with checks instead of casting**; tests may assert.
- **Closed sets are literal values**, never a separate runtime construct.
- **An intentionally unused name starts with `_`.**
- **`Promise.all` for independent async work**; `for … of` with `await` only where order matters.

## pnpm

- **pnpm only**: `pnpm add`, `pnpm exec`, `pnpm dlx`; never npm, npx or yarn. The version is the root
  `packageManager` field.
- **Approve install scripts in `pnpm-workspace.yaml`'s `allowBuilds`** when a new dependency asks: `true` if it must be
  built, `false` if it may be skipped.
- **In a workspace, the catalog holds only what two or more packages share at the same range**; everything else is a
  direct dependency of the package that uses it.
- **Held-back versions stay held until their reason goes**, each where its own doc says why.
- **Script names are the same everywhere**: `dev`, `build`, `typecheck`, `lint`, `test`, `format`, `format:check`.
  Never name a script after a pnpm command (`up`, `update`, `add`, `install`, `deploy`).

## TypeScript

- **`pnpm typecheck` is the type check**: `tsc -b` over every project, after generating the types the code imports.
- **TypeScript is pinned exactly** on 6.0.x; move it only when every tool that reads it accepts the new version.
- **Each runtime is its own project.** A new config file goes into `tsconfig.node.json`'s `include`; a new folder of
  sources goes into the project of the runtime that runs it.
- **`array[0]` is `T | undefined`**; handle it, and never silence it with a non-null assertion (`!`).
- **Type guards over type assertions** (`as`) in sources; tests may assert.
- **`import type` for types**, so nothing type-only reaches the output.
- **No `enum`, `namespace`, parameter properties or `import x = require()`**: use `as const` objects and unions.
- **Never write a type that mirrors a generated file**: infer it.

## REST API

- **Resources are plural nouns and methods carry the verb**: `GET` list and read, `POST` create (201), `PATCH` partial
  update, `DELETE` (204, no body).
- **Every error answers `{ status: 'error', message }`** from one error handler; a client error's message is shown, an
  unexpected one's hidden and logged.
- **Every input is validated at the edge against a strict schema**; anything unknown is a 400.
- **Handlers validate, call the data layer and shape the answer**; a missing resource is a 404.
- **Every list speaks one format**: `?filter=<json>&sortField=…&sortDirection=ASC|DESC&page=…&pageSize=…` in,
  `{ items, total, page, pageSize, totalPages }` out.
- **Dates travel as ISO-8601 strings, ids are UUIDs, absence is `null`.**
- **A change to the API's types changes its clients' types in the same commit.**
- **A new route gets a handler test and a case in its resource's API test.**

## UI components

- **Two tiers**: design-system primitives in `components/ui/`, generic and free of app wording; app components in
  `components/`, in the app's words. A piece named for a resource or a flow is an app component.
- **A new need is a new app component over the same primitive**, never a new input on the primitive.
- **Pages use primitives for generic controls and app components for app pieces**, and repeat no primitive's markup.
- **Imports go one way**: router → layouts and pages → app components → primitives.
- **Add a primitive when the app first needs it**; a native element that needs only styling stays native.
- **Styles come from the theme's tokens**, never raw values; no per-component stylesheets.
- **Every screen has its empty, loading and error states.**
- **Every input, select and textarea has a `name` and a label**; free-text inputs that are not personal data set
  `autocomplete="off"`; a custom control is labelled through `aria-labelledby`.
- **Accessible names are a test contract**; renaming one changes its tests.
- **Each behaviour is tested where it lives**: primitive, app component or page.

## Testing

- **Test a behaviour once, at the cheapest tier that can see it**; a higher tier covers only what the lower one cannot
  see.
- **No test for wiring without logic, or for what the compiler enforces**; a caller tests its own branches, not its
  callee's rules.
- **One top-level group per file, named for the module; each case a present-tense behaviour sentence; one behaviour per
  case**, cases that differ only in data table-driven.
- **Arrange, act, assert**, marked once a phase has more than one line.
- **Fakes are small and hand-written; shared ones live in the test utilities.**
- **Each test owns its data**: cleared before each test, seeded with fixed timestamps; end to end on its own database
  and ports, through the real API, with unique names.
- **Integration tests run on the production engine.**
- **UI tests query by role and accessible name.**
- **`test` runs the fast tier only**; run the slower tier that covers a change before merging it.

## Node

- **Node 24 or newer.** ([Node.js release schedule](https://github.com/nodejs/release#release-schedule))
- **The environment comes from the root `.env`** (git-ignored; `.env.example` is committed and lists every variable).
  A missing `.env` or a missing required variable fails at start; there are no fallback values for configuration.
- **The entry point is the only file with side effects**; everything else exports, and is tested through its exports.

## Node + TypeScript

- **Code Node runs as TypeScript imports with the `.ts` extension**, keeps type imports in their own `import type`
  statement, and avoids syntax Node cannot strip.
- **Code compiled by `tsc` for Node imports with the `.js` extension.**

## Express

### Architecture

```
request ─► request log ─► LocalOnlyGuard ─► express.json() ─► route ─► handler ─► entity service
errors:  thrown, or no route took the request ─► httpExceptionFilter ─► { status: 'error', message }
```

- **`main.ts` is the composition root**: it builds each domain and connects them, starts the listener and shuts down cleanly: `ThreadService`
  closes every live thread, keeping what was said, and the server waits for each agent's process to end before it closes the
  database. `config.ts` reads the
  environment, once, into a typed `Config`; nothing else reads it but the logger, which is made before `main.ts` runs and reads its own level.
- **`app.factory.ts` is a pure factory**: `createApp` is given the controllers, which add the routes; handlers mount directly on the app
  (no routers), and nothing in it reads the environment.

### Building blocks

| Block      | Lives in                                               | Is                                                     | Must not                                                |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------- |
| controller | `<domain>/<domain>.controller.ts`                      | a class with a handler per route, and `addRoutes(app)` | reach a dependency except through its constructor       |
| gateway    | `thread/thread.gateway.ts`                             | a class with a method per command type of the socket   | reach a dependency except through its constructor       |
| guard      | `platform/transport/guards/<name>.guard.ts`            | whether a request may come in, for HTTP and the socket | call a DAO                                              |
| filter     | `platform/transport/<name>/<name>-exception.filter.ts` | what is thrown, as an answer, for HTTP or the socket   | call a DAO                                              |
| service    | `<domain>/<name>.service.ts`                           | built once, as the server starts                       | be built anywhere else                                  |
| actor      | `<domain>/actors/<entity>.actor.ts`                    | the running state of one entity                        | import an SDK, the database, or a service but as a type |

### Controllers and errors

- **A controller is a class with an `addRoutes(app)`**, and every handler of it has one shape: `readonly #<name>: RequestHandler = async (req, res)` that parses, calls an entity service and answers. Express 5
  passes what an async handler throws to `httpExceptionFilter`, so a handler has no `try`.
- **Every input is validated inline with `safeParse`**; a failure throws `createError(400, …, { expose: true, cause })`.
  There are no shared validation helpers, so each handler shows every error it can produce.
- **What fails below a handler throws**: an entity service throws `NotFoundError` or `ConflictError`, and never says so in what
  it returns; what has the relay below refuse throws `ForbiddenError` or `UnreachableError`. All are an `AppError`, in `platform/errors/`: it says what kind of refusal it is, in words no transport owns, and what the
  client may be told. Anything else that is thrown is a fault, and tells a client nothing.
- **Each transport has one filter, and nothing else answers an error.** `httpExceptionFilter` answers an `AppError` with the status of
  its kind, from `STATUS_OF_ERROR`, a 404, a 409, a 403 and a 502, and writes `{ status: 'error', message }`, the message only when the error is
  exposed. `socketExceptionFilter` answers one with a `command_rejected` that says why, and anything else with a reason that says
  nothing. A filter knows `AppError` and no class of it: a new kind does not compile until `STATUS_OF_ERROR` has its status.
- **Code that only HTTP runs throws `http-errors`**, which carry their status: a controller its 400, the guard its 403, the health probe
  its 503, and `app.factory.ts` a 404 for what no route took. The filter answers those as they are.
- **There are no middleware files.** What Express calls a middleware is here a guard, a filter, or a line in `app.factory.ts`, which
  mounts the request log and the body parser. A controller that takes a body as it comes is one of the `rawControllers`, which are mounted
  after the guard and before the parser.
- **Controllers and gateways reach only the entity services**: they import no DAO and no actor, which lint holds. The health probe is no exception: `platform/transport/http/` has its controller and
  `HealthIndicator`, which says whether something the server stands on answers, and `platform/database/database.health.ts` is the one for
  the database. `createApp` always mounts the probe, with the indicators `main.ts` gives it: no app is without one.
- **Naming**: handlers are verb + resource (`listEntities`, `getEntity`), in an `EntityController`; a guard ends in
  `Guard` and a filter in `Filter`. Files are named for the domain, with the role as suffix (`thread/thread.controller.ts`).

### Testing the API

- **Unit tests call handlers and middlewares as functions**, made with a stub of what they use, with a mock request, a spy response and a spy next from the test utilities. They assert the response or the
  error passed to `next`, and what the DAO received; every 400 also asserts the DAO was never called. No app, no
  server.
- **API tests serve the real app on an ephemeral port**, on the real DAO and a real database, and drive it over
  `fetch`: every route's happy path, the errors only the real stack produces, and what `app.factory.ts` adds
  (malformed JSON → 400, over 400 kB → 413, an unmatched path → 404 in the standard shape).

## Tailwind

- **Tailwind utilities only**: no per-component `.css` or `.scss` files; the global stylesheet is the only one.
- **The theme's tokens are CSS variables in the global stylesheet**; utilities read them, components never set raw
  colours.

## shadcn

- **Primitives from a registry come through `pnpm dlx shadcn@4 add`**, never copied by hand, `npx` or a local binary.
- **The root `tsconfig.json` keeps the `paths` the CLI reads.**
- **After every `add`, the files are under `components/ui/`**; a stray `~` or `@` folder is a bug.
- **Whether an added primitive may be edited is the registry's integration's call.**

## Pino

- **One logger in `src/platform/logger.ts`**, writing JSON to stdout; nothing else creates one.
- **The level comes from `LOG_LEVEL`**: `debug` by default, `info` in production, `silent` in tests.
- **Errors are logged as `{ err }`** with a short message.
- **What can hold a secret does not get to the log**: `createApp` puts an error of its own in place of the JSON parser's, which has the
  body, and `logger.ts` redacts what a request logs in with: `pino-http` logs all the headers of each.
- **Pretty output is a pipe in the `dev` script only**, never an import or a transport.

## Express + Pino

- **Every request is logged by `pino-http`**, the first middleware, on the one logger.
- **Errors are logged once, by `httpExceptionFilter`, through `req.log`**: 5xx at `error`, 4xx at `warn`.

## ESLint

- **`pnpm lint` reports code problems**; formatting is not its job.
- **Always braces** (`curly`), even around a one-line body.
- **Size guardrails warn** (complexity 10, depth 4, 75 lines per function, 20 statements, 4 parameters, 400 lines per
  file, 3 nested callbacks): a unit past one is split by meaning, into a unit with a file of its own, never by a private
  function beside it; a limit that does not fit a kind of file is overridden for that file pattern, with the reason.
- **An override is per folder or file pattern, with a comment saying why**, never a blanket `eslint-disable` at the top
  of a file. A single-line disable names the rule and carries its reason.
- **Generated and vendored code is ignored**, never patched with overrides.
- **A deprecated import is forbidden with `no-restricted-imports`**, its `message` naming the replacement.

## TypeScript + ESLint

- **Lint runs with type information.** A new file must belong to a TypeScript project, or ESLint reports it.
- **TypeScript moves only when typescript-eslint's peer range accepts the new version.**
- **No non-null assertions, type-only imports marked `type`, unused names prefixed `_`**: the shared typed rules enforce
  them.

## Prettier

- **Prettier formats everything**: run `pnpm format` before committing; `pnpm format:check` fails on anything it would
  change. Single quotes, 140 columns, no trailing commas.
- **Never format by hand** or reformat a file you are not changing.
- **Generated and vendored files are ignored**, never reformatted.

## ESLint + Prettier

- **Formatting problems never reach `pnpm lint`**: `eslint-config-prettier` sits between the presets and the shared
  rules.

## Vitest

### Writing a test

- **One top-level `describe` per file, named for the module under test** (`describe('entity.controller')`,
  `describe('cn')`); nested `describe`s group functions or behaviours, and hooks sit inside the top-level one.
- **`it` takes the behaviour sentence**: `it('forwards a 400 for an unknown param without reaching the DAO')`.
- **`// Arrange`, `// Act`, `// Assert` comments** once a phase has more than one line.
- **Import from `vitest`** (`describe`, `it`, `expect`, `vi`); no globals.
- **`vi.fn()` only where a call or its arguments matter**; cases that differ only in data are one `it.each`.

## Vite

- **One `vite.config.ts` for the app**; tools with their own config never load it as it is.
- **Aliases live in the `tsconfig` `paths`** and reach Vite through `resolve.tsconfigPaths`.
- **Plugin order is deliberate**: the runtime's first, the framework's last.

## This project

Written by hand, for what no house doc covers; keep it when the rest is assembled again.

### Layout

| Package                 | Is                                                                 | May import                             |
| ----------------------- | ------------------------------------------------------------------ | -------------------------------------- |
| `apps/server`           | the REST API, the WebSocket server and the agents                  | `protocol`, `codex-agent`, `tooling/*` |
| `apps/web`              | the React client                                                   | `protocol`, `tooling/*`                |
| `packages/protocol`     | the thread protocol: zod schemas and the types inferred from them  | `tooling/*`                            |
| `packages/codex-agent`  | Codex through its app server, in the shape of the Claude Agent SDK | `tooling/*`                            |
| `tooling/eslint-config` | the ESLint configs the others extend                               | `tooling/tsconfig`                     |
| `tooling/tsconfig`      | the compiler options the others extend                             | nothing here                           |
| `e2e`                   | the end-to-end tests of the built app                              | `tooling/*`                            |

- **A change to what travels between client and server starts in `packages/protocol`**; neither app declares its own copy.
  So does what both show the same way, such as `HARNESS_NAME`.
- **Both sides parse what they receive** with its schemas, over HTTP and over the WebSocket.
- **Every WebSocket command has a `commandId` the client makes**, which the server gives back with what answers it: the
  `command_rejected`, and for a `send` the `message_queued` and the `message_added` of its message, which keeps it. A client knows
  its own messages by it, never by what they say: two can say the same.
- **Only `subscribe` follows a thread**, and a client follows one at a time. Any other command for a thread it does not follow is
  refused: it was not sent what the thread has, so it could not follow what the command does.
- **A file goes with a message by its id**: it is uploaded first, over HTTP, and the `send` names it in `fileIds`. The WebSocket carries
  no file. A message with files may say nothing. How many go with one, and how large each is, are in `thread-file.ts` for both sides.
- **A message that waits is named by the `commandId` of its `send`**, as `sendId` in a `send_now` and an `unqueue`: it has no other
  id until it is saved.

### The Codex package

- **`packages/codex-agent` knows nothing of the chat**: it imports nothing of the repo but `tooling/`, and yields the app server's
  notifications as they are. Reading them into `HarnessEvent`s is the server's `codex-reader.ts`.
- **Its API follows the Claude Agent SDK's**: `query({ prompt, options })` is an async generator with control methods on it. What
  Codex can do and Claude's SDK has no word for keeps Codex's own name.
- **The app server's types are generated, never written**: `pnpm generate` runs `codex app-server generate-ts` with the installed
  `@openai/codex` into the git-ignored `src/generated/`. `pnpm install` and `pnpm typecheck` run it, so an upgrade of
  `@openai/codex` is how they change, and the type check says what it broke.
  The types include the experimental API, which the client asks for: Codex ends the commands of a stopped turn only through it.
- **Every request of the app server gets an answer**: one the package does not handle is refused, or the turn would wait for good.
- **The app server reads no key from its environment**: `apiKey` logs in with it, for the process alone (`ephemeral`), so a login
  saved in `CODEX_HOME` is neither used nor changed.
- **What Codex says in words is read in the package, and kept true by the real Codex**: a reason a thread cannot be resumed is a
  `ResumeFailure`, from `resume-failure.ts`, and `tests/real-codex.test.ts` runs the installed Codex, with no key and no network, so
  that an upgrade that changes the words fails there, not in a thread.
- **A thread is started and resumed with its provider named**, which the package does itself: unnamed, Codex resumes a thread on the provider it was made
  with, whatever the configuration names now.
- **A thread goes on from an earlier turn in a fork of it**, `resumeSessionAt` with the turn's id, as the Claude Agent SDK's with
  `forkSession`: through `thread/fork`, which gives the fork an id of its own, the ids of its turns, and the tokens the thread had by
  that turn. A turn Codex has not is a `ResumeFailure` too, `turnNotFound`.
- **A thread can be told something as its developer once it is open**, `developerNotes`, one text for a thread that is started and
  one for a thread that is resumed, through `thread/inject_items`. Codex keeps the developer instructions a thread started with, and
  takes no others when it resumes one, as its requests showed. `tests/real-codex.test.ts` holds that it takes the item.
- **A message that comes during a turn is given to that turn**, as the Claude Agent SDK does with one: through `turn/steer`, with the
  id of the turn the package saw start. One Codex does not take, as the turn ended meanwhile, starts a turn of its own. Codex reads
  it at once, unlike Claude: it leaves the reply it is writing, and lets the command it waits for run on. When to give one is the
  server's to say.
- **What is true for any app on Codex is the package's, what is this app's choice is the server's**: the package knows how a gateway,
  a login and a sandbox are set up, and the server says which, and which files are private.
- **A query ends once its process has, and so does `close()`**: until then Codex can still write to its home and the folder it works
  in. One that does not end when asked to is killed.

### End-to-end tests

- **`e2e/` runs everything but the models**: the built client, its server, the Claude Agent SDK and Codex are the real ones, and only
  Anthropic's and OpenAI's APIs are stood in for, by `tests/utils/fake-models.ts`. What they answer follows from the message, as
  `model-script.ts` says. An MCP server is stood in for too, by `fake-mcp-server.ts`, which keeps what it was asked.
- **A test goes there only when it takes the whole app to see it**: a reply as it streams, a command that has to end, two tabs, a
  server that starts again. What the client does on its own is a component test in `apps/web`.
- **Each worker has an app of its own**, with its port and its data in a temporary folder, and the server gets none of the
  environment's keys. The tests of a worker share it, so what they look up by name is `unique`.
- **The test runner is `playwright/test`**, from the package the component tests run in, and not `@playwright/test`: one version,
  and one Chromium to download.

### Tooling

- **Tooling is packages under `tooling/`**, one per tool, each in the folder its package is named for; `packages/` holds only
  code the apps run.
- **The ESLint config is code like any other**: TypeScript that Node runs as it is, type-checked, and linted by its own
  rules. So is every `eslint.config.js`, through its package's `tsconfig.node.json`.
- **A rule for every package goes in `tooling/eslint-config`, a compiler option in `tooling/tsconfig`**; one that only a
  single package needs stays in that package's own `eslint.config.js` or tsconfig.
- **Pick the variant by where the code runs**: `base` (no runtime), `node` or `react`, as
  `@cortex/eslint-config/<variant>` and `@cortex/tsconfig/<variant>.json`.
- **ESLint plugins are dependencies of `tooling/eslint-config` only.** A package lists the two tooling packages, `eslint` and
  `typescript`.
- **Paths stay in the package**: `include` and `tsBuildInfoFile` in a shared tsconfig would point into `tooling/tsconfig`.

Rules beyond the house ones, for every package:

- **A warning fails `pnpm lint`** (`--max-warnings 0`): fix it, or silence that line with the reason.
- **No `as` in sources**, except `as const`: narrow with a check, or parse with a schema. Tests may assert.
- **One class per file.**
- **Await into a named const, then pass the const**, and name what a `for … of` iterates when a call with arguments builds
  it, so each step can be seen and debugged. Tests are exempt.

Boundaries, enforced in the package's `eslint.config.js`:

- **In `apps/server`, only `harness/adapters/claude/` and `harness/adapters/codex/` import that harness's SDK**: the Claude Agent SDK, `@cortex/codex-agent`.
  An actor imports a service only as a type, and so does everything else but `main.ts`, which builds them all. Only the DAOs, the schemas and
  `platform/database/` import Drizzle and SQLite, and they import nothing of actors, services or harnesses.
- **In `apps/web`, nothing uses `dangerouslySetInnerHTML`** (`react/no-danger`): the agent's text is untrusted. It is shown only
  through `components/markdown.tsx`, which builds React elements: HTML in it stays text, so never add `rehype-raw`, and an image
  becomes a link, so that no address the agent wrote is fetched unasked.

### The web client

- **`src/` has a folder for each role**, with the router at its root: `router.tsx` the routes, `paths.ts` their paths, `layouts/` what is around the pages, `pages/` the
  pages, `components/` the pieces they are built from, `state/` the state they share, `services/` the requests to the server, `hooks/` the hooks, `i18n/` the texts and their languages, `helpers/` and `lib/` the plain functions. Layouts and pages
  sit side by side in their folders, as `layouts/<name>.layout.tsx` and `pages/<name>.page.tsx`, with no folder each.
- **Only the router imports layouts and pages, and it imports nothing else of the app**: `router.tsx` reaches `layouts/`, `pages/` and
  `paths.ts` alone. No page draws its own layout, and nothing in `state/` imports a component. `eslint.config.js` holds each of these.
- **No `useState`: state is a `useReducer`**, with a context when several components need it. Each change is then a named
  action, and the reducer is a plain function with a unit test. Lint refuses `useState`, except in the files from shadcn.
- **Shared state lives in `state/`, a folder for each slice**, as a store without Redux would have it, with no package for it:
  `<slice>.reducer.ts` has the state, its actions and the reducer; `<slice>.selectors.ts` the plain functions that derive from it;
  `<slice>.context.ts` the contexts and the hooks that read them; `<slice>.provider.tsx` the `useReducer`, the effects and the requests.
  A hook the provider is built from is part of its slice and named for what it does in it, as `open-thread.routing.ts`.
  `AppStateProvider` holds every slice, in the order they depend on each other. Beside the slices
  there is only what they are built with, `create-state-context.ts`, `use-list-refresh.ts` and `refresh-lists.ts`: a plain function goes in `helpers/` or `lib/`, also when only state uses it.
- **A slice gives what it holds and what changes it in two contexts**, `useThreadList()` and `useThreadListActions()`, so that a
  component that only acts is not drawn again when the state changes. The actions are kept with `useCallback` and `useMemo`, and
  change only with what they depend on. What changes often, as the open thread does with each piece of a reply, also gives the
  little that others need in a context of its own: the sidebar reads `useOpenThreadSummary()`. Components read what they need
  through the hooks instead of having it passed down.
- **Requests go through `services/`, a file for each resource**, named for the resource: `services/thread.service.ts` holds
  the one class `ThreadService`, as on the server, with a method for each thing that can be asked about threads, which gives the
  answer with its type. It takes the HTTP client in its constructor, `lib/http-client.ts`'s unless a test gives another, and the
  provider that uses it builds it once, beside the provider. A service holds no state and shows
  nothing: the provider or hook that asks says what went wrong. No component, page or layout asks itself: it uses one of those. They ask through `lib/http-client.ts`, the only
  file that calls `fetch`, which knows nothing of the app. It checks each answer with the schema it is given, the protocol's, and fails with an `HttpError` that
  says why the server refused. `eslint.config.js` holds this. The WebSocket is not a service: it is `hooks/use-server-socket.ts`.
- **`helpers/` is for what knows the app, `lib/` for what does not.** A helper is a plain function about a thread, an agent or another
  thing of the protocol: what a form reads, what an address stands for, how a tool call is put in words. It is named as the server's,
  `<name>.helper.ts`, and knows no React, state or server, but may ask for a text. What is in `lib/` could be taken to another app as it is, such as the HTTP
  client. The types of the app are in `packages/protocol`, and one that only the client has stays beside the functions that make
  it: there is no `models/`.
- **What people read is in `i18n/messages/`, in English, Spanish and German**, and is asked for by its key, as `t('threads.empty')`, with
  i18next. English is the source, and the types follow it: a text that Spanish or German lacks, a key there is not and a value a text
  is not given are all type errors, and a unit test compares what is put in each. A new text goes into all three in the same commit, in the
  part of the app it is about, or in `common` when several say the same. Only `components/ui/` uses the part `ui`, and lint finds what is
  written in a component instead. The names of products, models and tools, and what goes to the console, are in no language.
- **A text is a whole sentence, never put together from parts**, as the words go in another order elsewhere. What it is about goes in as
  a value, a number as `count` picks the form for one or for more, and a link or code within it is a tag that `Trans` fills. What the user wrote goes
  into `Trans` as a component, and never as a value, which would be read for tags. Numbers, dates and lists of names go through `i18n/format.ts`.
- **`t` is called as something is drawn, and never as a module loads**, when it would keep the language of that moment: a constant holds the
  key, and lint refuses the rest. No hook is needed, as `components/language-root.tsx` draws the whole app anew when the language changes.
- **Spanish says *tú* and German *du***, both in short plain sentences as the English. What the server says, as why it refused something, is in English.
- **What depends on the state when an answer arrives is decided in the reducer**: a component only knows the state from before its
  request. `status` tells loading from empty, and a late answer to an older request is dropped.
- **State one component uses stays in it**, in a `useReducer` of its own, or in the hook it uses, with the reducer in the same file
  as in `hooks/use-form.ts`. The message draft does: in a context, each
  keystroke would render the messages again.
- **What the browser keeps from one visit to the next goes through `lib/browser-store.ts`**, under a key that starts with `cortex.` and that one
  helper owns: what is written in a thread and not sent, in `helpers/thread-store.helper.ts`, whether to notify, in `helpers/notification.helper.ts`, and the language, in `i18n/language.ts`. A browser can refuse to keep anything, so nothing may depend on
  it, and what belongs to a thread goes when a list of the threads comes without that one. What the server should know is not kept there.
- **The messages only scroll through their `MessageScroller`**, or it puts the last question back at the top: use
  `hooks/use-reveal.ts`, not `scrollIntoView`. Its `autoScroll` follows a reply to the end until the reader scrolls up; what
  opens within the messages calls `hold` first, or the line that was clicked moves away, as a tool call does and the box a message of
  the user's is edited in. Its rows are only ever added to the end, or taken from it when the thread is rewound, so a passing state such as
  "Thinking..." goes inside the last row, and so do the messages that wait; a row that is replaced sends the reader to an older question.
- **What can be done with a message of the user's is under it**, in `components/user-message-actions.tsx`: rewind the thread to it,
  edit it, copy it, beside when it was said. They show while the pointer or the focus is on the message, and always on a touch screen,
  in the space between two rows, which they take none of. Only a message the server has said it has shows them: the server knows it by
  its id. Rewinding and editing are offered between turns only, and say why when they are not, as the server refuses both while the
  agent works. An edit is sent as a `send` that names the message it takes the place of, so the server rewinds and sends in one
  step, or does neither; nothing changes on the screen until the server says what the thread holds by then.
- **A turn that did not get done is tried again with the same `send`**, `components/retry-turn.tsx` in the last row: `retryOf` says what to send in
  place of which message, with what was given to the agent during the turn, as that goes with it. Not one the user stopped. It does not ask
  first, as it says beside the button what goes.
- **What can be done with a thread or a project is behind the three dots at the end of its row**, in `components/row-menu.tsx`: rename it, or
  delete it; and for a project, open its page, or start a thread in it, which a button beside the dots does too. They show while the pointer or the focus is on the row, and always on a narrow screen. Each is renamed in its row,
  in `components/row-name-input.tsx`, with no button: Enter saves, and so does leaving the field, while Escape leaves the name as it was.
  What an item of a menu opens is not in the menu, which is gone by then: it takes the focus as it appears, and says where the
  focus goes after it, as `ConfirmDestructive` does when it has no button of its own.
- **The sidebar has the projects, each with its threads under it, then the threads outside any**: `components/project-list.tsx` and
  `components/thread-list.tsx`. A thread whose project the client does not have yet, or no longer, is shown in neither: the lists are read apart,
  and it would jump from one place to the other. Only when the projects could not be loaded are all threads under Threads. Which
  projects are folded is in the `project-list` slice, as a phone unmounts the sidebar each time it closes, and is forgotten with the
  page. The row of a folded one says for its threads what their own would: `statusOfHidden`, where work goes before what has finished, and nothing
  is said of threads that only wait. The search is a dialog of its own,
  `components/search-dialog.tsx`, and changes nothing in the sidebar. A page that is added to the sidebar is added there too.
- **What the open thread changed is the `thread-changes` slice**, read as a thread of a project is opened, after each `turn_ended` and as it is
  shown. `components/changes-panel.tsx` shows it beside the messages, or in a `Sheet` where there is no room. The lines are drawn by
  [`@pierre/diffs`](https://diffs.com), at an exact version, in `components/file-diff.tsx` alone, which is imported lazily, as it is big. It
  is given the hunks with a made-up name, and the real one apart: an agent names the files.
- **The pull requests of the open thread are the `thread-pull-requests` slice**, read at the same times, as their list is opened and as the user comes
  back to the page, as they may have merged one. It is apart from the changes, which do not wait for GitHub. `components/pull-requests-button.tsx` is
  all there is of them: one button, which opens the first with a click and then has the list.
- **Comments on what changed are the `line-comments` slice** until they are sent, all as one message like any other: `toMessage` in `helpers/line-comment.helper.ts`
  puts them in words, with the lines they are of, so neither the server nor the agent knows of comments. One is shown under its lines
  only while the diff still has them as they were, and always in `components/line-comments-bar.tsx`: the diff is read again after each turn.
  So the one being written is in the slice too, and not in its form, which goes to the bar when its lines are gone. The tabs of a
  browser share the comments, and each has its own that is being written.
- **The messages that wait are at the end of the thread**, in `components/queued-messages.tsx`: each in a bubble like the one it will
  be said in, with a dashed border, and under it whether it only waits or goes next and what can be done with it. Send now, Edit and
  Remove each ask the server, and nothing changes on the screen until it says what waits by then, with a `queue_changed` or the
  message's `message_added`: its turn may have started meanwhile. Edit takes the message out of the queue first, so that it cannot be
  said while it is edited, with `keepFiles`, and the reducer hands it to the message box once the server says it is out. The box has it to itself: what
  was being written is set aside in `hooks/use-draft.ts`, and comes back once the message is sent again, changed or, with Cancel
  edit, as it was. One is edited at a time.
- **What is in the message box is `hooks/use-message-draft.ts`'s**: the text and the files, `use-draft.ts`, and their way to the server,
  `use-file-uploads.ts`. A file is uploaded as soon as it is picked, pasted or dropped anywhere on the page, each on its own, and is shown
  over the text meanwhile, in two lines at most that scroll. One that is on its way or failed holds the message back, so that none goes without a file it was to have. A file that is dropped
  on a page without the box does nothing, `use-stray-file-drop.ts` in the layout: the browser would open it in place of the app. What is taken out
  of the box is deleted on the server too. What is left in it stays there, and the browser keeps which it is with the text of the draft. Only what is taken out of an edited message waits
  for that to be sent: Cancel edit says it again with all its files.
- **A file in the thread is a `FileTile`**: a tile in the message box, and a chip where it is alone on a message. A message with more, said or in the
  queue, has the one button of `MessageFiles`, which says how many. What opens is always `FileViewer`, a dialog with the list of them and the one
  that is picked large. `hooks/use-picture.ts` says what can be shown, and any other file is downloaded.
- **Pages are React Router routes**, in `router.tsx`, the children of a route without a path whose `element` is
  `MainLayout`. The layout is then mounted once and draws each page in its `Outlet`; as its element is made once, React Router hands
  the same one back on every navigation, and only the `Outlet` is drawn again. The layout has the state, the sidebar and the
  `SidebarInset` a page is drawn in, so a page is only its own content, and its tests put it in `tests/utils/page-frame.tsx`. Pages
  are in the URL's hash, so the server has one page to serve. A path is a constant in `paths.ts`, which the route and the
  links to it share. A page about something that is deleted while it is open leads away with `replace`; a URL that never had anything shows a
  `NoticePage` and stays as it is. Its picture is one of `components/pictures.tsx`, in the theme's `brain`, `signal` and `spark`: shades of one blue, with grey for what is missing. The app's icon, `public/icon.svg`,
  has the same brain; the tab and the sidebar both use that file.
- **What deletes or archives goes through `ConfirmDestructive`**, which asks first, behind a red button, wherever that is. Rewinding
  a thread does: it takes messages out for good. Saving an edited message does not ask again: the box it is edited in says what
  saving does, beside the button. Nor does removing a message that waits: it was never said.
- **What the agent finishes is seen by a page that is in sight**, `hooks/use-page-in-sight.ts`: the client says as it follows a thread whether it is, and with a
  `look` when that changes, so that the server marks a thread in a tab in the background as `finished`. `components/thread-alerts.tsx` tells of those
  outside the page: how many in the title of the tab, and each as it finishes, with a notification, while the page is out of sight. Whether to notify is up to each browser, as its permission is, in
  `helpers/notification.helper.ts`.
- **The settings are pages in a layout of their own**, `layouts/settings.layout.tsx`, a route within `MainLayout`'s with the links between
  them: `pages/general-settings.page.tsx`, and one for each other part. A new part is a page, a path below `SETTINGS_PATH` and a link in the
  layout. A setting is a `SettingRow`, saved as it is picked, with no button.
- **The licenses of what Cortex uses are read, never written down**: `vite/licenses-plugin.ts` asks pnpm which packages the two apps run and
  puts their texts in `/licenses.json`, beside the built client, which `pages/about.page.tsx` shows. So a new dependency is in it by itself. What is
  not a dependency but has code in the client, as the components of shadcn, is named in `COPIED_FROM` in `vite/read-licenses.ts`. A package
  published without the text of its license has it in `vite/licenses/`, named in `MISSING_TEXTS`: a unit test fails for one that has neither.
- **A project has a page of its own, in parts**, `layouts/project.layout.tsx`, which finds the project and gives it to each part as the context
  of its `Outlet`: `pages/project.page.tsx` with what is general, and `pages/project-usage.page.tsx`. A new part is a page, a path below
  `PROJECT_PATH` and a tab in the layout. **Open project**, in the menu of its row, leads there, as a click on the row folds it.
- **What a project used is added up by the client**, `usageOf` in `helpers/project-usage.helper.ts`, from the `usage` of each thread in the
  list: so it follows the threads as they work, and there is no route for it. What a thread no longer has is not in it: a deleted
  thread, and the turns a rewind took out.
- **The parts of a chart have the colours `--chart-1` to `--chart-4`, in that order**, in which those side by side are told apart
  without red or green too, on light and dark, also when one is left out. Each part is also named beside its number, as some are too pale on white to go by the colour alone.
- **Only the lists of the sidebar scroll**: what is above them and the settings below stay. Whether the server is reachable is said beside
  the link to the settings, by `components/connection-status.tsx`, and which harnesses have a login; the message box says it too, for
  when the sidebar is closed.
- **A harness that is not set up is said once and explained in one place**: `components/harness-list.tsx`, which the agent runners in the settings
  and the first page share. Everywhere else a link leads there. On the screen a harness is an "agent runner", or its own name. `harness.status` in the messages has the words for each status, and
  `agent-list.selectors.ts` says what follows from it: `lacksSetup` for what cannot run, `isAvailable` for what can be picked, and
  `shownAgents`, which leaves out the built-in agent of a harness that needs a login and keeps the ones somebody made.
- **A form keeps what was changed, not a copy of what it changes**, with `hooks/use-form.ts`: the rest follows what the server
  says, and `UnsavedChangesGuard` knows when leaving would lose something.
- **The URL says which thread is open**, as `#/threads/<id>`, and only `state/open-thread/use-routed-thread.ts` reads or changes it. Opening a
  thread adds to the history; closing one that was deleted replaces its entry, so Back does not return to it.
- **Only `hooks/use-server-socket.ts` opens the WebSocket**: it connects, reconnects, and reads and sends what the protocol allows.
  The `server-connection` slice holds it, outside every other, and each slice listens with `useServerEvent` for the events that
  matter to it, and says what to ask for after a reconnect. No slice reacts to the events of another.
- **Every action of a slice says how it ended**, as an `ActionResult` from `lib/action-result.ts`: with what it gives, or with why
  it failed. The provider shows a toast when it fails, unless what failed is said in place: a list that cannot be read says so where
  it would be, and a form says why it was refused. Lists that could not be read again share the one toast of `state/refresh-lists.ts`.
- **The lists read themselves alike**, with `use-list-refresh.ts`: the latest answer wins, and one read while this client changed
  the list is read again. `agent-list` also holds the harnesses, as an agent is shown and made with what it can run on.
- **Component tests stub the contexts** with `tests/utils/stub-contexts.tsx`, so they need no server; a list provider's own test
  puts it in `OfflineConnection`. One about the URL renders with
  `render-routes.tsx`, in a router like the app's. A provider's own tests fake
  what it talks to: `stub-api.ts` for the requests, `fake-socket.ts` for the WebSocket.
- **`components/ui/` comes from the shadcn CLI**, in the `base-nova` style, and is the project's code once added. So do
  `hooks/use-mobile.ts`, `hooks/use-highlighted-code.ts` and `lib/highlighter.tsx`; `eslint.config.js` names them, and another
  one is added there. What one of them says itself, as Close, is asked for with `t` once it is
  added.
- **A select whose items depend on something else has that as its `key`**, as the model select of a form has its harness. Base UI clears the
  value of a select when its items change under it, once they were shown, and calls `onValueChange` with none or with the value
  it began with: the form would lose the model it was just given.
- **`src/typeset.css` is [shadcn/typeset](https://ui.shadcn.com/docs/typeset)**, the styles for rendered markdown, imported by
  `app.css`. It is kept as published: `.typeset-chat` in `app.css` is what fits it to a thread.
- **Icons come from `lucide-react`**; one that stands alone in a control needs an accessible name on that control. The marks of the
  agents' makers are in `components/harness-icon.tsx`, and that of VS Code in `components/vs-code-icon.tsx`, from
  [Simple Icons](https://simpleicons.org).
- **VS Code is opened by a link, not by the server**: `components/open-in-vs-code-button.tsx` has a `vscode://` address, so no request
  can have the server start a program. It names the folder the user connected, not the thread's worktree.
- **Colours are the tokens in `src/app.css`**, and dark mode follows the system, with no theme class or provider.
- **Imports use `~/`**, without extensions. The root `tsconfig.json` repeats `paths` for the shadcn CLI.

### The server's folders

- **`src/` has a folder for each domain**, which holds all of its parts, whatever their role: `agent/` is who a thread can be with,
  `skill/` what an agent can be taught, `project/` a group of threads and the repositories it is connected to, `mcp-server/` the servers that can give it tools,
  `access-token/` the secrets their headers can include, `harness/` what runs an agent, `thread/` a thread, saved and live, and its folder on disk.
  `main.ts` builds them all, with what `config.ts` read from the environment.
- **What the domains share is in `platform/`, a folder for each thing**, and none of it knows a domain:

  | In           | Is                                                                                                          | Imports of the others              |
  | ------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------- |
  | `transport/` | how requests come in: `http/`, with the health probe, `socket/`, and `guards/` for the check that both make | `errors/`, `logger.ts`             |
  | `database/`  | the connection, the migrations, the `Dao` contract, and whether it answers                                  | `HealthIndicator`, of `transport/` |
  | `errors/`    | what a service or a DAO throws to refuse                                                                    | nothing                            |
  | `logger.ts`  | the one logger                                                                                              | nothing                            |
  | `lib/`       | what knows nothing of this project, as `AsyncQueue`, `sendRequest`, `PendingWork` and `SecretBox`           | nothing                            |

  `transport/` knows nothing of the database: how requests come in and how rows are kept change apart. Of each other they import
  only an `.interface.ts`, and `errors/` and the logger, which import nothing, are for everyone. Lint holds all of it.

- **A contract is beside what calls it**, and what implements it imports it as a type: `Controller` and `HealthIndicator` beside
  `createApp`, `Gateway` beside the socket server, `Dao` in `platform/database/`.
- **Below its ways in, a domain knows nothing of how requests come in.** Only a `.controller.ts`, a `.gateway.ts` and `main.ts` import
  `platform/transport/`, which lint holds. What a service needs of it is an argument, which `main.ts` connects, as the `notify` that
  `ThreadService` is given for telling a client.
- **The root of a domain is its door, and the rest is in a folder for its concept**, the same in every domain. The root has the
  `.controller`, `.gateway`, `.service`, `.interface`, `.constants` and `.config` files. A domain has only the folders it has something
  for, and one is there also when it holds a single file:

  | Folder      | Holds                                 | Files                                                           | Must not                                                |
  | ----------- | ------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- |
  | `storage/`  | what is saved                         | `<entity>.schema.ts`, `<entity>.dao.ts`, `<entity>.mapper.ts`   | know an actor, a service or a harness                   |
  | `actors/`   | what is running                       | `<actor>.actor.ts`, `<actor>.context.ts`, `<actor>.utils.ts`    | import an SDK, the database, or a service but as a type |
  | `helpers/`  | pure functions over the domain's data | `<name>.helper.ts`                                              | import XState, Express, a Node module or the logger     |
  | `adapters/` | what fits each SDK to `Harness`       | a folder for each harness, and `harness.factory.ts` beside them | import an SDK outside the folder of its harness         |

- **A file's name says whether another domain may import it**: only a `.service.ts`, as a type, an `.interface.ts`, a `.constants.ts` or
  a `.config.ts`. Every other file is private to its domain, and there is no `index.ts`. `main.ts` may also import a controller or
  a gateway, as it builds them. `thread/` may import `agent/`, `harness/`, `mcp-server/`, `project/` and `skill/`, which import no other domain, and neither do
  `access-token/` and what they share, whose files anyone may import. Where one that may not know another needs something of it, `main.ts` passes it in, as `beforeDelete` to the agents. Tests
  import any file.
- **A file is named for what it does, with a suffix for its role**: `.controller`, `.gateway`, `.service`, `.interface`, `.constants`,
  `.config`, `.actor`, `.context`, `.utils`, `.helper`, `.dao`, `.mapper`, `.schema`, `.factory`, `.guard`, `.filter`, `.health`, `.error`. The names are
  those of NestJS where it has one. A file without a suffix is in `platform/`, or a part of one adapter.
- **`platform/lib/` is what knows nothing of this project**: a small general class or function, in a file named for it. It imports no
  domain, nothing else of `platform/` and no package of the app, which lint holds, so a file there could be copied to another project as
  it is. What knows the project and no domain is in the rest of `platform/`, and what knows a domain is in that domain, also when a
  second one uses it through its door.
- **A file is one concept: one function or one class.** A piece of it is written where it is used. In this order: what is used once
  is inline; what is a concept of its own has a file of its own, or is a private method when its owner is a class; what one owner uses
  several times is in its `.utils.ts`. Only a `.utils.ts`, a `.helper.ts` and a `.mapper.ts` hold several functions, as that is what
  they are, and `main.ts` is the script that starts the server. Values and types beside the one function are fine. Lint refuses a
  private function at the top of a file, and a second exported function or class.
- **An actor is three files**, which import one way: the context, then the utils, then the actor. `<actor>.context.ts` has the types of
  its input, its context and its events. `<actor>.actor.ts` is the one function that makes the machine, written as XState's own docs
  write one: `setup({ types, actors, guards, delays, actions }).createMachine({ … })`, with every action and every state inline. A
  statechart is one declaration, read from top to bottom, so the limits on the length of a function and of a file are off for these files.
  Every machine has an `id`, named for its actor, as `harness`, and every transition is written out, with no key or target built as
  the code runs: a tool that reads the file, as XState's visualiser, then shows the machine by name and every way into a state.
  The `<Actor>MachineOptions` interface, what the machine is given when it is made, is in the same file, above the function.
  `<actor>.utils.ts` has only what the machine uses from outside its declaration: an actor it invokes, as `sessionFor` in
  `harness.utils.ts`, and a function used by more than one action, as `notifySubscribers`.
  What only a running machine knows is read by the service that owns it, as `ThreadService` reads whether a thread is on a turn.
- **A helper is pure**: it works out its answer from what it is given, as `threadStatus` and `tokensSince`, and may ask a service it is
  handed, as `chooseFor`. It runs no machine, answers no request, reads no file and writes no log, which lint holds.
- **Every constant of a concept is in its one `.constants.ts`**: `agent.constants.ts`, `harness.constants.ts`, `thread.constants.ts`,
  `platform/transport/transport.constants.ts`, `platform/database/database.constants.ts`, and one in the folder of each adapter, as its SDK types some of them. That is a time, a limit, a
  default, an id, a list, or a text with a name; a text said once, where it is said, stays inline. A zod schema is not one, and stays in the file that
  parses with it. The two patterns of `shell-command.ts` stay there too: one keeps its place between calls, so it is not for sharing.
- **A domain says what it takes of the settings in its `.config.ts`**, a type and nothing that reads: `HarnessConfig` in
  `harness/harness.config.ts`, which `Config` extends. Reading stays in `config.ts`.
- **A service is a class, named for its file**, in both apps: `<name>.service.ts` holds the one class `<Name>Service`, as
  `thread.service.ts` holds `ThreadService`, and nothing else is exported from it but its types.
- **A service is a long-lived object that is built once**, as the server starts, and holds no state of one entity: a method names the entity it
  is about. Each has one job, of two kinds:
  - **An outbound service** connects the server to something outside it, as `claude-harness.ts` does to Claude; the rest
    sees it through its interface, as `Harness` in `harness/harness.interface.ts`.
  - **An entity service** keeps an entity's rules and records, and is the only way to read or change it: `AgentService`,
    `ProjectService`, `RepositoryService`, `SkillService`, `McpServerService`, `AccessTokenService` and `ThreadService`. A method does its work and returns or throws, as a machine cannot answer. `AgentService` says
    what changed with `onAgentsChange`, and `ProjectService`, `SkillService`, `McpServerService` and `AccessTokenService` each with one of its own; `ThreadService` tells its registry what it did, `thread_created` and the like, the registry says the list
    changed, and `onThreadsChange` passes that on. The thread machine reads and writes through `ThreadService` too, and there each write gives back the
    event that says what was saved, so that the machine tells nothing that is not saved.
- **A service imports another only as a type**: it takes it in its constructor. Services depend on
  each other one way: `ThreadService` on `AgentService`, which knows nothing of threads: `main.ts` gives it a `beforeDelete` that
  moves the threads of an agent to the built-in one. `ProjectService` is given one the same way, which deletes the threads of a project.
- **A service builds what is its own**, its DAOs, machines and registry, from the database and the other services it is given. `ThreadService`
  gives itself to its machines, which call it only once `start` has started the registry.
- **What announces a change does it one way**: a service with an `Emitter` behind an `on<Thing>(listener)` method, a machine with
  XState's `emit`, which a listener hears with `actor.on`.
- **An actor holds the running state of one entity**, as an XState machine: `<entity>.actor.ts` exports the function that
  makes its machine: `createRegistryMachine` in `thread/actors/thread-registry.actor.ts`, `createThreadMachine` in `thread.actor.ts` beside it and
  `createHarnessMachine` in `harness/actors/harness.actor.ts`, each made once: the first two by `ThreadService`, the last by `HarnessService`. A machine is
  given what it uses when it is made, and imports no SDK, no database driver, and services only as types. It handles one event at a
  time, which is why the DAOs are synchronous, and it reads and writes only through its service. Where it is is its state, never a
  set of flags. `docs/design/statecharts-and-actors.md` draws the machines and lists their events.
- **The thread registry is the one way to a live thread, and only `ThreadService` has it.** The service sends it what the clients ask and
  the facts of what it did. A test of the registry itself starts its own. It
  starts a thread actor with the first command for a thread, forwards each event to the thread it names, and forgets the actor once
  it ends itself, which a thread does once it has no harness, nobody follows it and no message waits. A thread knows a client by
  the id of its connection, and tells it with the `notify` that `ThreadService` is given. `main.ts` connects that to
  `platform/transport/socket/connections.ts`, which the socket server fills.
- **What can be refused is refused before an event is sent**, by an ordinary throw: a thread that is gone, one the client does not
  follow, an agent the thread cannot change to. `ThreadGateway` knows which thread a client follows, and `ThreadService` the rest. So a command that reaches a machine is acted on or ignored, never refused.
- **A machine's context is plain data, and its services are not in it.** `types` comes from `machineTypes<…>()` in
  `platform/lib/machine-types.ts`, the one place XState's `{} as` is written. Its actions are written inside its `setup`, with
  XState's `assign`, `enqueueActions`, `raise` and `sendTo` or as plain functions, so each takes its types from the setup around it.
  An action or a guard that needs something of an event takes it as `params`, typed for what it needs, and the transition gives it,
  as `{ type: 'saveReply', params: ({ event }) => event }`: so `pnpm typecheck` refuses an action on an event that has not what it
  needs. It reads `event` itself only to pass the same event on. A machine tells its parent through a reference it is started
  with, `parent` in its input and its context, typed for what that parent takes, and with `sendTo`, never `sendParent`, which sends
  anything. What is asked of a running machine from outside is a tag, as `hasTag('working')`, typed in its `.context.ts`, and not
  the name of a state.
- **What XState does that one would not guess**, checked on the exact version `apps/server` pins, so an upgrade checks it again
  (`docs/design/statecharts-and-actors.md` lists it all): a parent sends to a child
  through its reference in context, never by its id, which stops the sender when there is no such child, and from
  `enqueueActions` after a check, as `sendTo` takes no target that may be undefined. A child that ends stays until its parent
  removes it, with `stopChild` and an `assign` together. A parent handles `xstate.error.actor.*`, or its child's error stops it
  too: a parent of many children writes that key as it is, and has XState's `DoneActorEvent` and `ErrorActorEvent` among its events.
  An action that throws stops its actor. The name of an event in `on` is not checked when another name beside it is right, so a
  test sends each event a machine takes.
- **A type is in the file that defines what it is about**, as `Workspace` in `workspace.service.ts`, and an error class in an `.error.ts` of its
  own in `platform/errors/`. What a domain or another folder implements is an `.interface.ts` beside what asks for it: `Controller` and `HealthIndicator` in
  `platform/transport/http/`, `Gateway` in `platform/transport/socket/` and `Dao` in `platform/database/`.
  What others may know of a domain is in its `.interface.ts`, and what a machine holds and hears in its `.context.ts`.
- **What keeps state for one session or one request is a class**, as a harness's session and its reader; a plain function keeps none,
  and none takes an Express `Request`.
- **The server's tests are in three folders**: `tests/unit/` for one file of `src/` at a time, in the same folders as there, as
  `tests/unit/thread/actors/`; `tests/api/` for the routes and the socket of the whole server; and `tests/utils/` for what they share.
  A unit test may still use the real database in memory, or a real SDK. One concern of a service whose tests outgrow a file has a
  file of its own beside it, with both in its name and in its top-level `describe`, as `thread.service.skills.test.ts`.
- **`app.factory.ts` builds the HTTP side and `socket-server.factory.ts` the WebSocket side, alike**; `main.ts` starts both,
  gives them what they need of the domains, and closes them with `closeServer` and `closeSocketServer`. A controller adds its routes to
  the app; `socket-server.factory.ts` parses each command, hands it to `ThreadGateway` with the id of the client's connection, and has
  `socketExceptionFilter` turn what it throws into a `command_rejected`.
- **Both transports have the same parts by the same names**: a factory, an exception filter and a function that closes it, each in
  its own folder of `platform/transport/`, and one guard for both, in its `guards/`.
- **The DAOs and schemas are what is saved, the actors what is running**: a live thread has the agent and the clients that follow
  it, and saves what is said through `ThreadService`. The saved side knows nothing of actors, services or agents.
- **Create, change and delete an agent through `AgentService`**, for the same reason as a thread through `ThreadService`, below. It
  also keeps the rules: the built-in ones stay as they are, and no two share a name.
- **Create, rename and delete a thread through `ThreadService`**, never through its DAO alone: the other clients would not hear of it,
  and the agent of a deleted one would go on running.
- **Create, change and delete a skill through `SkillService`**, which also says when a change is a new version, below.
- **Create, rename and delete a project through `ProjectService`**. No two share a name.
- **A thread is in the project it was started in, or in none, for good**: `threads.project_id`, which `POST /api/threads` can name and
  nothing changes later. `thread/` keeps it, and `project/` knows nothing of threads. Deleting a project deletes its threads as deleting
  each would, with their files and their agents stopped, which the client says, with how many they are, before it asks for it.

- **Connect a project to a repository and let go of one through `RepositoryService`**, in `project/`. A repository is a folder of the
  user's, a clone from GitHub too: Cortex never deletes one, and changes no file, no branch of the user's and no `FETCH_HEAD` in it.
  They are sent with their project, and `projects_changed` is told for them too.
- **Only `GitService` runs `git`, and only `GithubService` runs `gh`**, both in `project/` and both through `platform/lib/run-command.ts`.
  Git takes the repositories of the user's alone, never one it finds in a thread's folder: an agent can put another `.git` there, whose settings
  name programs to run. So a repository in a folder agents can write in is refused, `agentFolders` in `main.ts`. Neither has anyone to
  answer a question, and the user's hooks do not run.
- **What a thread changed is read with what the user's repository knows of the worktree**, `GitService.changesIn`: `--git-dir` is
  `.git/worktrees/<name>` there, and the thread's folder only the `--work-tree`. Files git does not know yet are put in a copy of the index, which is
  gone after, so nothing is written that stays. Neither `git add .` nor a diff of submodules is used, as both read the settings of a repository
  within the folder. A `.gitattributes` of the agent's can still have a filter run that the user has set up, as Git LFS. How a diff is written is set in full, `DIFF_COMMAND`,
  as the user's settings change it, and how much is sent has limits, in `project.constants.ts`. It is compared with
  `thread_worktrees.start_commit`, so with commits made since too.
- **An agent commits through `GitService.commit`, and never by itself**: it asks with the `commit` tool of `GIT_TOOLS`, an MCP server that is Cortex's
  own, `GitToolsController`, in each thread that has a worktree. The pass of the session says which thread, so an agent names only the repository.
  The commit is made with the plumbing, `update-index`, `write-tree`, `commit-tree` and `update-ref`, by the same rules as `changesIn`:
  `git add` and `git commit` would look into a repository within the folder. It is made in `index.lock`, which keeps any other git out, and that
  becomes the index at the end, so one that fails changes nothing. The copy is as old as the index, `copy-with-times.ts`, as git tells by that which files it has
  to read. It is refused on any branch but the thread's. No hook runs and nothing is signed.
- **Only a request of the user's pushes or opens a pull request**, `PullRequestService`. An agent can propose what it says: the tool of `GIT_TOOLS` saves
  that and changes nothing outside this computer. Without a proposal it says what the commits do, `pullRequestText`. The click names the pull request, or none,
  and the last commit that was shown, and is refused when either is not the latest by now, so nothing leaves that the user has not seen. A push is of that commit to the thread's branch,
  never forced. Before one is opened GitHub is asked for an open one of the branch, for a server that stopped in between.
- **How far a pull request is only GitHub says**, so `GET /api/threads/:id/pull-requests` asks it each time for all that are not merged, and
  saves the answer in `thread_pull_requests.state`, which is what is shown when it cannot be asked. Of a worktree at most one is proposed or open. The commits after
  the last one that is open or merged can be pushed, `getPushedCommit`; those of a closed one can go in another.
  An agent is never told of a push or a merge, so it is to look with the `pull_requests` tool before it speaks of one, and what a tool answers says only what that call did.
- **A fetch takes nothing from the user's settings that would have it write more**, as `remote.origin.fetch` can: with `--refmap=` only the
  branch it names is written, and no submodule is fetched.
- **A thread has begun once an agent has started in it**, `threads.has_begun`, and not once it has messages: a first message whose repositories
  could not be had reaches no agent, so the first agent is told every message so far. From then on the thread gets no more repositories.
- **The setup command of a repository runs in `SetupService`, outside any sandbox, so only while no agent has had the worktree**: what an agent
  wrote there would run with the user's rights. One that fails or is cut short has the worktree taken away, and is run in a new one. Files
  that a package manager linked to its store become copies, `detach-hard-links.ts`: a sandbox lets an agent write through such a link.
- **`gh` has the login of GitHub, and Cortex keeps none**: git asks it, with the `credential` settings `GitService` runs with. What it says
  of the login's permission is saved as a repository is connected, to be shown; what needs it asks again.
- **A thread's worktrees are `WorktreeService`'s**, in `thread/`: `thread_worktrees` has each before git makes it, and until git has
  forgotten it, so that none is left in a repository of the user's when the server is stopped in between. One is also kept while its repository is not there, as on a disk that is not mounted. The row has no foreign key: it outlives its
  thread. What git keeps of a worktree is in the user's repository, so the agent can read the history, and its commands cannot commit.

### The database

- **Drizzle on SQLite, through `better-sqlite3`.** Each entity that is saved has up to three files, in the `storage/` of its domain. `<entity>.schema.ts` has its table,
  its `drizzle-zod` schemas and the types inferred from them, `<Entity>Model` for one as it is saved and one for each input; `drizzle-kit` finds it by its
  suffix. `<entity>.dao.ts` is one class, with queries only. `<entity>.mapper.ts` has functions named `to<Shape>` that turn what is saved into what the protocol
  sends, as `toThread`, or into what is saved, as `toThreadAgentInput`; one that is never sent, as a session, has no mapper.
- **DAOs are synchronous**, unlike the Drizzle doc's contract: better-sqlite3 is, and a live thread relies on each write being done
  before it handles the agent's next event. A DAO that misses a row throws `NotFoundError`.
- **Migrations only**: `pnpm --filter server db:generate --name <name>` writes one from the schema files, and it is committed.
  The server applies what the database lacks when it starts; `db:migrate` does the same without starting it. There is no
  `db:push`, and a merged migration is never edited. **Read what was generated before you commit it**: one that builds `threads` again, as
  changing a column of it does, deletes every message, turn, tool call and session. It drops the old table in a transaction, where
  its own `PRAGMA foreign_keys=OFF` does nothing. The app is experimental, so old data need not go on working: the migrations can
  be replaced by a single new one instead, and a database from before is then deleted by hand.
- **`DATABASE_URL` is the file's path from the repository root**, as every folder in `.env` is; `data/`, where all of them are by
  default, is git-ignored.
- **What is kept of a thread shares one order**: a message, the end of a turn and a tool call each take a `seq` from the thread's
  `last_seq`, in the transaction that keeps them, through `ThreadDao.takeSeq`. It orders them among each other, as two can
  share a millisecond, and the client puts a thread back together by it alone.
- **A rewind takes everything from a `seq` on out of a thread**, in one transaction, `ThreadDao.rewind`: the messages, the ends of
  turns and the tool calls, and the tokens of those turns from the thread's own, which stay the sum of its turns. `last_seq` stays,
  so no `seq` is given twice.
- **`input_tokens` is all a model read, and two parts of it are counted besides**: `cached_input_tokens`, read from the cache, and
  `cache_write_input_tokens`, written to it. What is left is new to the model and in no cache. A turn from before the writes were counted has none.
- **A turn under way is marked on its thread**, `active_turn_started_at`, until it ends. At start, before it listens, the server
  ends each marked turn as `interrupted`: no agent runs it any longer. A thread is `finished` while its `last_finished_at` is
  after its `last_seen_at`. It is seen by a client that follows it and looks, one of the `watchers` of its machine: a page that is out of sight
  follows it and sees nothing.

### The agent

- **`harness/adapters/` is what fits each SDK to `Harness`**, a folder for each. What only one needs is in its folder, and
  what both need is in `harness/`: a constant in `harness.constants.ts`, a pure function in `helpers/`, as `tokensSince`. Only
  `adapters/harness.factory.ts` builds one, from the settings: every harness, also one without a login, as one can come while the server runs.
- **Each harness is six files, laid out alike**, each one class or one function: `harness/adapters/<harness>/<harness>-harness.ts` has the
  `<Harness>Harness` class that starts a session, and `<harness>-session.ts` the `<Harness>Session` that turns a query of its SDK into a
  `HarnessSession`. `<harness>-options.ts` says what a session runs with, `<harness>-prompt.ts` how a message is given to its SDK,
  `<harness>-reader.ts` has the `<Harness>EventReader` that reads what
  the SDK says into `HarnessEvent`s, and `<harness>.constants.ts` has its model, its tools and its settings. What only one needs is beside
  them, as Codex's `codex-item-reader.ts`. Only these import its SDK. Everything else sees
  `Harness` and `HarnessSession`, so tests drive a `fakeHarness` and need no credentials. The Codex harness is tested through its
  package against its fake `codex app-server`, `@cortex/codex-agent/fake-codex`, which answers as the real one does: check the real one
  before changing it.
- **The machine's own agent settings stay out of the threads**: each harness has a home of the app's own, `data/claude/` and
  `data/codex/` unless `.env` names another. Claude loads no setting sources and no connectors, and Codex has connectors and plugins
  off. Of skills an agent has those it was given and no other, the SDK's own and the machine's included: see Skills, below.
- **Commands run in a sandbox, without the keys.** Codex's is set in `permissions.ts` of `@cortex/codex-agent`, which a test tries with
  the real Codex: after an update it can ignore a setting without a word. Claude's is set in `harness/adapters/claude/claude-options.ts`, with a
  rule for its file tools, which the sandbox does not cover. What every command needs to work in one is in `SANDBOX_VARIABLES`, in `harness/harness.constants.ts`. A login the server gets in a new variable goes in
  `CREDENTIAL_VARIABLES`, and a file an agent must not read in the `appFiles` that `main.ts` gives
  `HarnessService.fromSettings`, or in `privatePaths` in `harness/adapters/harness.factory.ts` when it is a harness's own. `config.ts` reads the variable too, into
  `HarnessConfig`.
- **Commands have no network**, and cannot open a port or reach this machine's: the server asks for no login. The agents' own web
  tools are not commands, and work.
- **What both sandboxes were found to do**, on macOS, for when commands are to reach more:
  - Claude's never lets a command write a git repository's settings and hooks, so it can commit and cannot clone or create one.
  - Codex's lets nothing write in the `.git` of the folder it starts in, nor commit in a git worktree: start it one folder above, in a clone.
  - Git over SSH works in neither once the network is limited, and Codex's list of websites is an experimental feature.
  - `gh`, and other programs written in Go, need `com.apple.trustd.agent` in Claude's `allowMachLookup` to check certificates.
  - In a git worktree whose repository is elsewhere, on Linux: `git log`, `status`, `diff` and `blame` work, and what writes to the
    repository is refused, as `add`, `commit` and `branch`. `e2e/tests/repositories.spec.ts` holds that.
  - The server must not run `git` with the `.git` of a folder an agent can write in: its settings and hooks name programs to run.
- **An agent is a harness with a model, instructions, skills and MCP servers of its own**, a row in `agents`. Each harness has a built-in one, which the
  migration added with the ids in `BUILT_IN_AGENT_ID`, in `agent/agent.constants.ts`. Of a built-in agent only the skills and the
  MCP servers can change.
- **Every model is one of a closed set for its harness**, `MODELS` in the protocol's `model.ts`: the three latest versions of each family,
  or fewer when no more are offered. What a client sends, `CLAUDE_MODEL` and `CODEX_MODEL` are held to it. A new version goes in there
  and the oldest of its family out, once the installed SDK knows it: `codex debug models --bundled` lists Codex's. A saved agent or
  thread whose model was taken out needs no migration: `toAgent` and `toAgentProfile` read it as the harness's default.
- **What is picked in the settings goes before `.env`**: `HarnessService` keeps it in `harness_settings`, and gives the harness of new threads and
  the model of each harness from there, or as `.env` has them when nothing is picked or what was is no longer there. So neither is fixed while the
  server runs: ask the service each time. A harness is always told its model by name, `AgentProfile.model`, and has no default of its own.
- **A model is shown by its name, never as "the default".** `GET /api/harnesses` gives the model each harness runs an agent on that
  names none, also for a harness that is not set up, and the client shows that one for such an agent, as the built-in ones. The agent
  form starts on it and saves it, so an agent made there names its model.
- **People read a model and an effort by name, and only the code uses their ids**: `MODEL_NAME`, in `model.ts` too, and `run.effort` in the
  client's messages. Whatever goes into `MODELS` gets its name there, and a new family also goes into `FAMILIES` in the client's
  `helpers/model.helper.ts`, with what it is for as `run.familyPurpose`. That file's `offeredModels` takes the first of each family in `MODELS` as its latest, so the newest goes first.
- **A model works with an effort, one of `EFFORTS`, or takes none**: `MODEL_EFFORT`, beside `MODELS`, has the one each model works
  with unless it is asked for another, read from the installed SDK as a model goes in. `codex debug models --bundled` says Codex's;
  Claude's is what the Agent SDK sends for the model when it is given none. An agent and a thread ask for an effort, or for none,
  which is the model's own, and `effortOn` says what a model then works with: both apps show and use what it says, so the effort is
  shown by its name too. A harness gives its SDK that effort each time, and none for a model that takes none. The levels a harness has
  besides, as Codex's `ultra`, are other ways to work and not offered.
- **Each thread works in a folder of its own**, named for its id, in `data/workspace/`. `Workspace` in `thread/workspace.service.ts` is the only way to
  it: it is made when the thread's first session starts, and removed with the thread. In a project with repositories it has a worktree of each, made before that session starts. It never changes, as Claude finds what was said
  by where it worked.
- **What the user gives a thread is `ThreadFileService`'s**, in `thread/`: the bytes are in `<workspace>/.files/<thread id>/<uuid>/<name>`, and
  `thread_files` has the rest, with that place as its `key`, which the server makes and a client never gets. Nothing else touches either. A file is
  written before its row, and taken away again when the row cannot be saved; it is removed after its row. So a row always has its
  file. It goes with the message whose `commandId` it has, a draft's with none yet, and leaves the thread with it: by a rewind, by an
  `unqueue` without `keepFiles`, or with the thread. A draft that is never sent stays until then. What a killed
  server left behind goes as the next one starts, by `removeLeftOvers`.
- **An agent is told where the files of a message are**, after what the message says, by `toPrompt`, and reads them with its own tools, as
  it does its skills: they are beside its folder and not in it, so it cannot change what the user sees, and copies what it is to work on. No bytes
  go through a harness, so both take any kind of file.
- **A file is served as what it says it is, and never as a page of the app**: as an attachment, with `nosniff` and a `sandbox` policy, as it can
  be an SVG or an HTML with a script. The client shows only pictures, in an `img`, where a script does not run.
- **A thread copies its agent into its own row** with its first message, which can name one, and runs on the copy: an agent that is
  changed changes no thread. It copies the agent's skills then too, into `thread_skills`; its MCP servers it does not, and has as they are. A harness gets the copy as an `AgentProfile`. The threads of one that is deleted go on with the
  built-in agent of the harness they run on, in a new session: the old one would stay the agent it began with.
- **A thread's model can change, among those of its harness, and so can the effort asked of it**, with any message: `send` names
  them, as the first names the agent, and the thread's row keeps them. A session runs on the model and with the effort it was started
  with, so the thread machine closes one that runs otherwise as the message's turn starts, and the new one continues it: the agent
  knows what was said. An effort that was asked for stays when the model changes, and one that never was follows each model's own. What an earlier turn left running ends with
  the session. A `Thread` says the model its next turn runs on by name, its harness's when its row has none.
- **A message of the user's is saved with the model its turn runs on and the effort that model works with**, as that turn starts,
  and one no turn answers with none. The client says "Switched to" above the first message that runs with another model or effort
  than the one before it, from the messages alone, so it is the same after a reload. The footer of a turn names the model that ran it
  and its effort the same way: those of the last such message before the turn's end, which started the turn or the session the agent
  began it in. What is picked and not sent yet is said at the end of the thread, with an Undo: that one is the client's own, and
  gone once a message takes it to the server. `helpers/run.helper.ts` has what a turn runs with and how two differ.
- **Which harnesses can run changes while the server runs**: ask `HarnessService.has` each time. It has a `HarnessStatus` for each, from
  `Harness.hasCredentials`, which only looks, and `Harness.checkLogin`, which asks who made the login and costs nothing. Only a clear no
  is `refused`; what could not be asked is `unverified`, and runs. A session that fails has its login tried again, by `sessionFor`, and
  every change is told with `harnesses_changed`.
- **Nothing outside `harness/` holds a `Harness`**: `HarnessService` has the machine of a session. Everything an agent is told,
  its instructions or the default ones and what its commands cannot reach, is put together in `thread/helpers/agent-profile.helper.ts`, from the
  texts in `thread/thread.constants.ts`.
- **A thread's session is continued, not replayed**: the harness gives a `ResumeState` as soon as it knows one, the thread machine
  saves it in `thread_sessions` at once, and the next session starts from it. The state is opaque outside its harness and never
  goes to a client. A harness that cannot continue it says `session_reset`, and the thread goes on without what was said.
- **A thread can be rewound to a message of the user's**, which takes that message and everything after it out of the thread, for the
  agent too. Only between turns: `ThreadService` refuses while the agent works. The state a turn ends with also says where the
  session is by then, Claude's last message and Codex's last turn, and a message of the user's is saved with the state as its turn
  starts, `session_before`. A rewind puts that in `thread_sessions.rewind_to`, beside the state the session has now, and ends the
  session; the next one is started with both, `resumeFrom` and `rewindTo`, and goes on from where the first was then. Both harnesses do
  it in a fork, which keeps the ids of its messages or turns, so a thread can be rewound again, to before. Their tokens differ:
  Claude's SDK goes on counting from the session as it is now, Codex from the turn the fork ends with. The state the fork gives
  takes the place of both. A message with no state before it, the first or one whose session was forgotten since, has the session
  forgotten: the agent starts anew, and the thread says so when messages remain. The same goes for a place the harness no longer has.
- **A rewind leaves the files alone.** What the agent changed in its folder since stays as it is, which the client says before it
  rewinds. The thread's title goes with its first message when that message gave it, and the next first one gives another. A title
  the thread was given, as it was made or with `PATCH /api/threads/:id`, is its own: no message changes it, and a rewind keeps it.
- **An edited message is a `send` with `rewindTo`**, the message it takes the place of. `ThreadService` checks all that can refuse,
  the rewind and what the message chooses, before it changes anything: a thread is not rewound for a message it then does not take.
- **A session idle for `IDLE_SESSION_MS` is closed**, and the next message continues it. The harness machine closes it itself,
  from `ready`, and its thread forgets it; closing on purpose is not a failure, so its end says nothing to the clients.
- **The database keeps what was said, the tools the agent used and what each turn took**, with the thread's tokens as their sum. A tool
  call is saved as it starts and again as it finishes, with its input but not its output. One that was cut short stays `running`.
- **A harness can use a tool call's id again in a later turn**, as Codex does: an id means the last call that has it.
- **A message sent while the agent works waits in the thread machine**; nothing refuses it. The client shows it at the end of the thread.
  It is saved and given to the agent, as a `message_added`, only once its turn starts, so each reply is saved after the
  message it answers; until then it is a `message_queued`. Given sooner, the SDK would answer it within the turn it is on. An
  `unqueue` takes it out, unsaid.
- **A `send_now` has a message that waits go to the agent in the turn under way, while a tool call is under way**: at once when one
  is, and else with the next one that starts. The message goes before the others meanwhile, `isNext`, and starts the next turn when
  the turn ends first. That is when both harnesses read one within the turn, as the real ones showed against the stand-in models:
  Claude reads it once the tool calls it is on have ended, and keeps one that comes while it only writes for a turn after, which
  would start with no message saved; Codex takes one at any time, and leaves a reply it is writing unfinished. The SDK's `priority`
  of `now` ends the turn for the message, which Stop does already. A thread that was asked to stop gives none: the message starts
  the next turn.
- **A message given to the turn under way starts no turn, and is saved as one that does not**: as it is given, with no model, no
  effort and no session before it. The turn goes on with what it started with, also when the message named another model, which the
  thread's next turn then runs on. A rewind to such a message forgets the session, as to any with no state before it: nothing says
  where the session was in the middle of a turn.
- **Stopping is not closing**: `interrupt` ends the turn and what it runs, and the agent goes on with the next message. Codex leaves
  the commands of an interrupted turn running, so `@cortex/codex-agent` ends each of them; one that an earlier turn left running stays.
  Neither SDK stops a turn that has not begun: Codex refuses before its `turn/started`, and Claude's drops it before its `init`. So
  a session's `interrupt` is only for a turn under way, and the harness machine keeps a stop asked for in `starting` until the turn
  begins, for both alike. `tests/unit/harness/actors/harness.actor.test.ts` holds that to the real Claude Agent SDK and to Codex.
  An agent that has not ended its turn `INTERRUPT_TIMEOUT_MS` after a stop may never: the thread ends its harness, keeps what it
  wrote, and says so; the next message starts it again.
- **A command can outlive its turn**, and Codex says when it ends. That belongs to no turn: the reader leaves it out, and a
  `tool_finished` never makes a thread `working`, as no `turn_ended` would follow.
- **A new tool goes in `TOOLS`**, in `claude.constants.ts`, with the input that sums it up in the client's `helpers/tool-call.helper.ts` and its icon in
  `components/tool-uses.tsx`. `TOOLS` is both what the agent has and what runs without asking. `SKILL_TOOL` is beside it: only an
  agent with skills has that one. Nobody can answer a
  permission prompt, so anything else is refused (`dontAsk`).
- **Tools go by their common name** (`CommonToolName` in the protocol) wherever one fits, those of an MCP server by `server: tool`, and by the harness's own otherwise; each
  harness's reader names both, and the client keys its summaries, icons and labels by the name it gets. A tool's input keeps its
  harness's own shape; only the shell that Codex wraps its commands in is taken off. A new common name goes in the protocol, then in each harness's reader and in the client.
- **Requests are checked by `LocalOnlyGuard`**, in `platform/transport/guards/local-only.guard.ts`, HTTP and WebSocket alike. The agent has Bash, so a website that could
  open the socket could run commands. Never add `cors()` or listen on another address without adding authentication.

### Skills

- **A skill is an [Agent Skill](https://agentskills.io/specification), kept in the database instead of a folder**: a name by the
  specification's rules, and what it says, which is a description, the instructions, the body of its `SKILL.md`, and the text files
  beside it, each by its path in the skill's folder. The protocol's `skill.ts` has the rules and the limits. A skill's
  instructions and files may have `MAX_SKILL_LENGTH` characters together, and one that has fits in a request in any language:
  `MAX_BODY_BYTES` has room for six bytes a character. A longer limit for a text raises that one too.
- **What a skill says is in its versions, and a version never changes.** `skills` has the name and the number of the latest
  version, `skill_versions` what the skill said at each. A change to what it says adds a version, which `SkillVersionDao.create`
  numbers in its transaction with `SkillDao.takeVersion`, as a thread's `seq`. One that says the same as the latest adds none, and
  neither does another name, which is the skill's and not a version's. A skill is made with its first version, both or neither.
- **An earlier version comes back as a new one**: nothing takes a version out but deleting the skill. The client puts what the
  version said in the skill's form, and saving it is a change like any other.
- **The client holds every skill with what its latest version says**, in the `skill-list` slice, as it does the agents. The
  versions of one are read by its page alone, with `hooks/use-skill-versions.ts`, again whenever the skill has a new one.
- **An agent has its skills by their ids**, in `agents.skill_ids`, and `agent/` knows nothing else of them. `main.ts` connects the two
  services: `AgentService` asks `hasSkill` before it gives an agent one, and `SkillService` calls `beforeDelete`, which has
  `AgentService.forgetSkill` take the skill from every agent that has it.
- **A thread takes the skills of its agent with its first message**, each as its latest version says by then, and keeps them in
  `thread_skills`: `ThreadService` copies them where it copies the agent, and again when the thread is put with the built-in agent.
  A skill that is changed, taken from the agent or deleted later changes no thread, until the thread takes them again: with a
  message that switches it to another model, whose turn a new session runs anyway, or with an `update_skills`. Naming the model it is
  on, or another effort, takes nothing.
- **An `update_skills` has a thread take its agent's skills between turns**, which `ThreadService` refuses while the agent works,
  and before the first message, which takes them anyway. The skills are part of what a session runs as, `runsAs`, by all that is
  told of each, so also by a name or an `invocableBy`, which add no version: so the next turn closes the session that has the ones
  before, and a new one continues it, as with another model. What an earlier turn left running ends with it. A `Thread` says the
  id and the version of each skill it took, and the client compares them with what the agent has: `components/skills-update.tsx`
  says what differs, at the end of the thread.
- **A thread's skills are written to disk each time a session of it starts**, by `WorkspaceService.putSkills`, in place of what was
  there: the database has them, and the files are only how an agent reads them. They are in
  `<workspace>/.skills/<thread id>/cortex/skills/<name>/`, a `SKILL.md` with the name and the description at its top and the skill's
  own files beside it, as an Agent Skill is laid out and both harnesses read one. That is beside the folders the threads work in
  and in none of them, so a thread's commands read its skills and, held to their own folder by the sandbox, do not write them. The
  folder goes with the thread.
- **A harness is given the folder and has its SDK read it**: `skillsFolder` of `Harness.start`, with the names and descriptions in
  `AgentProfile.skills`. Each tells its model of the skills as its SDK does, which was tried on the real ones:
  - Claude takes the folder as a local plugin, which needs no manifest and is named for the folder: a skill is
    `cortex:release-notes` to it, `SKILLS_FOLDER` in `thread.constants.ts`. `skills` names those of the agent, so that the SDK's own
    are neither listed nor taken up, and `tools` has `Skill` besides: without it the SDK tells the model of no skill at all. The
    tool runs unasked under `dontAsk`. `skills` is said for an agent without any too, as none: a session that continues one with
    skills has the tool again whatever `tools` says. The SDK tells a continued session of the skills it has by now, and what the
    thread was told before stays above that, so a skill it has no more can still be asked for, and is refused.
  - Codex is told of the folder with `skillRoots` of `@cortex/codex-agent`, the app server's `skills/extraRoots/set`. Its own list
    of skills for the model stays off, `skills.include_instructions`: it would have the machine's from `~/.agents/skills` and its
    bundled ones with the agent's, and it names no description. The session tells its thread of the agent's skills instead, as
    its developer: `codex-skills-note.ts` writes a name, the description and the file of each after `SKILLS_TEXT`, each skill on
    one line: the line breaks of a description would have it read as more than one. That is not in
    the developer instructions, which a thread keeps from when it starts: Codex takes no others when it resumes one. It is a
    message the session adds as it opens the thread, `developerNotes` of `@cortex/codex-agent`, the app server's
    `thread/inject_items`: to a thread that starts, and to one that is continued only when the skills are not what it was told
    last, which is `skillsNote` in what continues the session. The note has each skill's version, so that a thread is told also when
    only the instructions of one changed. A thread whose agent has none any more is told `NO_SKILLS_TEXT`.
  - Claude's SDK tells the model by itself, of the skills that are new to the session and of those whose name or description changed. It
    says nothing when only the instructions of one did: the model reads the new ones when it next takes the skill up.
- **A message calls a skill of its thread with `/name`**, as a word of its own: `harness/helpers/skill-call.helper.ts` finds the
  calls, and a word with a `/` that names no skill of the agent, as a path, is what it was typed as. The message is saved and shown
  as it was typed. Each harness writes the call as its SDK takes one, in its `<harness>-prompt.ts`, as its session gives the message
  on, which was tried on the real ones:
  - Claude takes up one skill a message, and only for a `/cortex:name` that starts the last piece of its text, with what follows as
    what the skill is asked. So a call at the start has its name written that way, and one further in is given after the message,
    in a piece of its own. A bare `/name` at the start the SDK answers itself, as a command it has not, with no word to the model.
  - Codex is given the message as it was typed, with each skill it calls beside it, as an input of its own that names the skill
    and its file, and gives its model what the skill says with the message. It would also take a `$name` in the text for one,
    and not before a colon, which is how it tells a plugin from its skill: so nothing is written into the text for it to read.
  - A mark that ends a clause right after the name, as in `/release-notes: for v2`, is no part of the call: `skillCalls` says
    where what follows begins. Claude reads a name up to the next space, so its call is written without the mark.
- **A skill says who can start it**, `invocableBy`: `anyone`, the `user` alone or the `agent` alone. That is the skill's own as its name
  is: changing it adds no version, and a thread takes it with the skill. Claude reads the last two as fields of the `SKILL.md`, which
  are no part of the specification, so each is written for such a skill alone. Codex has no word for either.
  - One that is the agent's alone it takes up when a task fits its description. It is left out of the menu, and `skillCalls` is given
    the names of the others only. Its `SKILL.md` says `user-invocable: false`: Claude then tells its model of the skill and refuses a
    `/cortex:name` for it. Codex reads the name as any other text.
  - One that is the user's alone the agent is not told of, until a message calls it. Its `SKILL.md` says
    `disable-model-invocation: true`: Claude then leaves it out of what it tells its model, and takes a `/cortex:name` for it.
    `codex-skills-note.ts` leaves it out of the note, and Codex gives its model what the skill says when a message calls it. Its file
    is still one the agent could read: this keeps a skill from being started unasked, and hides nothing.
- **A message that starts with a `/` and calls no skill is given to Claude as it is written**, with `client_composed`, in
  `claude-prompt.ts`. The SDK has commands of its own and would run one for it, as tried on the real one: `/clear` and `/compact`
  it answers itself, with no word to the model, `/model` changes what the session runs on, the bare name of a skill no message
  can call is refused the same way, and a path loses the model what it is told of its skills for that turn. Codex has no such
  commands. `e2e/tests/slash.spec.ts` holds both to it.
- **The message box offers the skills a message can call**, in a menu over it that a `/` at the start of a word opens:
  `components/skill-menu.tsx`, with `hooks/use-skill-menu.ts`. A `Thread` names its skills from its first message on; until then
  `hooks/use-thread-skills.ts` has those of the agent that is picked, which the thread will take, and again those of its agent
  while another model is picked that no message has taken to the server yet. The box keeps the focus and the
  keys while the menu is open, and says which skill is marked with `aria-activedescendant`: the arrows mark one, Enter and Tab put
  it in the text, and Escape closes the menu, which then does not stop the agent. The menu only writes the name: a name typed by
  hand calls the skill all the same.
- **`e2e/tests/skills.spec.ts` holds that a skill reaches both models**: the stand-ins answer `which skills` with the names their
  request tells them of, by the last list in it, and `which call` with the names of the skills it gives them to follow since the
  last reply. A thread that continues has what it was told and what it called before in every request.

### MCP servers

- **An MCP server is a name, an address and its headers**, a row in `mcp_servers`. The protocol's `mcp-server.ts`
  has the rules: the name is one both harnesses take in the name of a tool, and the address is over HTTPS, or over HTTP to this
  computer, written one way however it was typed. What belongs to a request itself, or to the protocol, is no header to set.
- **A header says its text, then its token**, either of which it can be without. All of it is shown but the value of the token, which it
  names by its id. `isSecretHeader` tells by a header's name that what it says is a secret: that one needs a token, so that no key is
  saved as text. An address with a parameter of such a name is refused, unless a token is its value.
- **A token can be part of an address**, by its id in braces, in its path or parameters: never before those, so that no token says which
  computer is asked. The client shows the name in place of the id. `fillRequest` encodes the value as a part of an
  address, and the whole is in no log, error or answer.
- **No server is sent a token there is not**: `McpServerService` asks `hasToken` for each of `tokenIdsOf`, and `main.ts` has `forgetToken` take
  the headers out before a token is deleted. It refuses that for a token in an address, which is none without it.
- **A token goes to another address only when that is asked for.** A change of the `url` alone takes out the headers that include one.
  The form sends the headers with it, and says before that which tokens go there.
- **An agent has its servers by their ids**, in `agents.mcp_server_ids`, as it has its skills: `main.ts` gives `AgentService` a `hasMcpServer`,
  and `McpServerService` a `beforeDelete` that has `forgetMcpServer` take the server from every agent. **A thread has those its agent has
  now**, and keeps none of its own: `ThreadService` reads them from the agent each time.
- **An agent never reaches a server itself, and never has a token.** `McpRelayService` is the one way there, and the one that asks for
  the value of a token. A session opens access as it starts, with `openMcpAccess`, and gets a pass and an address of this server for
  each of its servers; the pass counts for its thread, until the session ends. `McpRelayController` takes what the agent's client says,
  and the relay checks it, fills in the tokens and sends it on.
- **`GIT_TOOLS` is reached with the same pass, and is not relayed**: it is at an address of the relay's, so its controller comes first. Its name
  has an underscore, which no server of the user's can have.
- **What an agent may reach is asked with each request**, of the agent as it is by then, and never kept: so a server that is taken away
  is refused at once, and a token that is replaced is used at once, in a session that goes on. `main.ts` calls `recheck` when an agent or
  a server changes, which ends each request under way that would not be let through now, or would go elsewhere.
- **Only a server that is added or renamed needs a new session**, as a client asks for the tools when it starts. The servers are part of what
  a session runs as, `runsAs`, by id and name: so the next turn closes the session that has others, and a new one continues it.
- **The relay passes on what the protocol has, and no more**: `passedOn` names the headers that go each way, so no cookie and no pass
  gets to a server, and nothing of its login to the agent. No redirect is followed, as it would take the tokens along. An answer that
  is no success is read whole and has the tokens taken out, as a server can say which address it was asked for. The body of one that
  is a success goes on as it comes, for as long as it takes: only being reached has a time limit, in `sendRequest`.
- **A server that fails is said in the thread**, with an `mcp_server_failed`, in words of `relayFailure` that name the server and say what to
  do. It ends no turn: the agent is told too, and goes on. Only what an agent asked for is said, by a `POST`: a client also listens,
  and says when it leaves, which a server need not take. A 400 is the protocol's own no, and is said only when it is about the login, as
  GitHub's server answers a token it cannot read.
- **The pass is only in the environment of the agent**, `MCP_PASS_VARIABLE`, which is one of the `CREDENTIAL_VARIABLES`, so that no command gets
  it. Each harness is told to read it from there, as what it is configured with is on a command line or in a file:
  - Claude takes `${CORTEX_MCP_PASS}` in a header. `allowedTools` has `mcp__<server>`, for all the tools of one, as `dontAsk` refuses the rest, and
    `alwaysLoad` gives the model the tools from the start. A session that continues another goes on defining the tools it had: the SDK
    tells the model which are gone, and refuses them.
  - Codex takes `bearer_token_env_var`, and tells its model of the servers there are, and of those that came or went.
- **`e2e/tests/mcp.spec.ts` holds all of it to both real agents**: that an old thread gets a server, that a call under way is ended, that a token
  is in no command line, environment, file or log, and that no command has the pass.

### Access tokens

- **A token is a name and a secret value**, a row in `access_tokens`, on its own so that several headers can include it and it is
  replaced in one place. It knows nothing of what includes it.
- **A value comes in, and goes out to the MCP server it is for alone.** `newAccessTokenSchema` has it and `accessTokenSchema` does not.
  `valueOf` is for `McpRelayService` only. It is in no answer, event, error or log, which `e2e/tests/mcp-servers.spec.ts` holds with one it then looks for in all the app keeps and says.
- **A value is saved encrypted or not at all.** `AccessTokenService` seals it with `SecretBox`, AES-256-GCM, before anything is saved, and
  refuses the whole change when it has no key. It is sealed for the id of its token, so one that is put with another in the database
  does not open. Nor does any once the key is lost: `isReadable` says so, and the client asks for it again.
- **The key is a file of 32 bytes, `secret.key` in `CORTEX_HOME`**, `~/.cortex` unless `.env` names another: away from `data/`, so that who
  copies the one has not the other. `loadKey` makes it as the server starts, before an agent runs, for this account alone, and
  never writes over what is there. Its folder is among the `appFiles`, which no agent may read, and is for nothing else. A server that cannot have it starts all the
  same, and says so in its log.
- **The client keeps a value only while it is typed**: its form is gone once it is saved. The field is a password with
  `autoComplete="new-password"`, as a browser fills one that says `off` with what it keeps for the page.

### Departures from the sections above

- **The server runs as TypeScript, not compiled**: it ships no image, and Node can then import `packages/protocol` as it is.
  Imports end in `.ts`.
- **`GET /api/threads`, `GET /api/agents`, `GET /api/projects`, `GET /api/skills`, `GET /api/skills/:id/versions`, `GET /api/mcp-servers` and `GET /api/access-tokens` answer plain arrays**, without the
  list params and envelope: the client shows everything, and paging waits until there are too many threads to load at once.
- **Files are on the disk and not in an object store, and their rows are read through a DAO**, unlike the house guide on file storage: an agent
  reads them by path, and here only the DAOs import Drizzle. The rest of that guide holds, with `ThreadFileService` as its files service.
- **A thread is read over the WebSocket only**: its `subscribed` has what was said, the turns and the tool calls, and what follows
  adds to it. It comes again, to everyone who follows the thread, when the thread is rewound: nothing else takes anything away. There
  is no route that reads one thread, so the two never disagree on what a thread holds.
- **Controllers, gateways, guards and filters have no unit tests with a mock request and response**: the API tests run them for real, as fast.
  So a new route gets its happy path and each error it can answer in its resource's API test. Unit tests are for what has logic
  of its own, such as the thread machines and `ThreadService`; their tests drive a thread as `ThreadGateway` does, through
  `tests/utils/thread-services.ts`. Each DAO has a suite beside its domain's other tests, and the API and live-thread
  tests use the same: SQLite in memory, migrated as the server's is, by `tests/utils/test-db.ts`.
- **`import type { … }` when a module gives only types, `import { type …, value }` when it gives both**: one import per module,
  and Node strips either form.
- **One `.prettierrc` at the root** formats the whole repo.
- **Complexity warns at 15, not 10**: ESLint counts every case, `??` and `?.`, so a flat `switch` passes 10 while it is the
  easiest form to read. Split a function by meaning, never only to bring the count down.
- **On the server, lint holds what Code style above only asks for**: a file is one function or one class there, so a private
  function beside the one that grew is refused. The limits on the length of a function and of a file are off for the machines'
  files, as a statechart is one declaration and its file is that one function.
- **ESLint stays on major 9** until `eslint-plugin-react` and `eslint-plugin-jsx-a11y` accept 10.
