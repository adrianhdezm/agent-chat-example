# The server in the concepts of NestJS

**Status:** built, in four steps.

`server-domains.md` gave the server a folder for each domain. This is the plan for what is in them: the concepts and names of
[NestJS](https://docs.nestjs.com), without the framework. It replaces rule 1 of that document, the `index.ts` of each domain, and
keeps the rest: the four folders, and which may know which.

## Goals

- A file's name says what it is, in words that someone who knows NestJS already has.
- A file's name also says whether another domain may import it. There are no `index.ts` files to keep.
- What comes in takes one way: controller or gateway, then service, then actor or DAO. Today the socket commands go past the service to
  the registry.
- A domain is built by its service. No file is there only to build others.

Not goals: the framework itself, a change to the protocol, the web client, the database or what a machine does, plural names.

### Why not the framework

NestJS finds what to build through decorators. Node runs our TypeScript as it is and does not run decorators, so the server would need a
build step. What it would give back is wiring, which is one short file here.

## The concepts

| NestJS           | Here                                             | Today                               |
| ---------------- | ------------------------------------------------ | ----------------------------------- |
| module           | the folder, and no file                          | `index.ts`, `start-threads.ts`      |
| `main.ts`        | `main.ts`: builds the services and connects them | `server.ts`                         |
| controller       | `<domain>.controller.ts`                         | `<domain>.routes.ts`                |
| gateway          | `thread.gateway.ts`                              | `thread.commands.ts`                |
| service          | `<name>.service.ts`, which builds what it hides  | the same, given what it hides       |
| repository       | `<table>.dao.ts`                                 | the same                            |
| interface        | `<domain>.interface.ts`                          | `harness.ts`, and types in services |
| dynamic module   | `HarnessService.fromSettings(settings)`          | `chooseHarnesses(settings)`         |
| lifecycle hooks  | `start()` and `close()` on a service             | `startThreads` and its `close()`    |
| exception filter | `http-exception.filter.ts`                       | `error.middleware.ts`               |
| DTO              | the zod schemas of `packages/protocol`           | the same                            |

A controller is a class, as a gateway and a service are, with an `addRoutes(app)` in place of the decorators.

What NestJS has no word for stays as it is: `.actor.ts` for a machine, `.schema.ts` for a table and
its types, and `.mapper.ts` for what turns what is saved into what the protocol sends, or the other way.

What it has and we leave out:

- **Modules as a thing in the code.** A folder is enough.
- **`forwardRef`.** The one circle it would be for, `ThreadService` and its registry, is inside the service.
- **Guards.** The one check, that a request comes from this machine, is a middleware for HTTP and `verifyClient` for the socket, which is
  where the NestJS docs put a check on who connects.
- **Pipes.** Each handler validates inline, so that it shows every error it can give.

## The rules

1. **Another domain imports only a `.service.ts` or an `.interface.ts`.** Every other file is private to its folder, one without a suffix
   too.
2. **`main.ts` may also import a controller or a gateway**, and is the only file that builds one or a service.
3. **A service builds what is private to its domain**: its DAOs, its machines, its registry. It is given what is not: the database, other
   services, the clients.
4. **A service is the only way into its domain.** A controller or a gateway holds one, and nothing below it.
5. **A service is imported as a type**, but by `main.ts`. An `.interface.ts` has types, and constants that are part of them.

## The layout

```
src/
  main.ts
  config.ts

  agent/
    agent.controller.ts
    agent.service.ts
    agent.interface.ts           BUILT_IN_AGENT_ID
    emitter.ts
    storage/                     agent.dao.ts, agent.mapper.ts and agent.schema.ts

  harness/
    harness.controller.ts
    harness.service.ts           the harnesses this server can run, the default one, and the machine of a session
    harness.interface.ts         Harness, HarnessSession, HarnessEvent, AgentProfile, SessionStart, HarnessFailure
    harness.actor.ts
    harness-settings.ts          which can run, from their credentials
    command-environment.ts  prompt-queue.ts  token-usage.ts  pending-work.ts
    adapters/                    what fits each SDK to Harness
      claude/                    claude-harness.ts and its readers
      codex/                     codex-harness.ts and its readers

  thread/
    thread.controller.ts
    thread.gateway.ts
    thread.service.ts
    workspace.service.ts
    thread.actor.ts  thread-registry.actor.ts  live-thread.ts
    agent-profile.ts  thread-choice.ts  thread-history.ts  thread-status.ts
    storage/                     a .dao.ts and .schema.ts for each table, and a .mapper.ts for what is sent

  platform/
    http/                        http-exception.filter.ts in place of error.middleware.ts
    socket/  database/  errors/
```

Names that change with it:

- **`HarnessChoice` becomes `HarnessService`.** It is easily taken for `ThreadChoice`, the agent a message picks.
- **`ClaudeHarnessService` and `CodexHarnessService` become `ClaudeHarness` and `CodexHarness`.** Each is a `Harness`, which
  `HarnessService` holds; nobody else calls one.

## How it is built

```ts
const harnessService = HarnessService.fromSettings(settings);
const agentService = new AgentService(db, {
  beforeDelete: (agentId) => {
    threadService.moveToBuiltIn(agentId);
  }
});
const threadService = new ThreadService({ db, agentService, harnessService, workspaceService, connections });

const threadController = new ThreadController(threadService);
const threadGateway = new ThreadGateway(threadService);
```

`threadService.start()` ends the turns that were under way when the server last stopped, before the server listens.
`threadService.close()` keeps what was said and waits for the agents' processes to end.

### ThreadService

It builds the five DAOs, the machines and the registry, and gains what the gateway needs: `subscribe`, `unsubscribe`, `send` and `stop`,
besides `start`, `close` and
`onThreadsChange`, which passes on the registry's `threads_changed`. Each of the first four checks what can be refused and then sends the registry its event. The
thread machines still read and save through the service.

- **The registry is no longer passed around.** `() => registry`, and the order it asks for, go.
- **The gateway keeps which thread each client follows**, and refuses a command for another. The service knows nothing of that.
- **The service stays one class.** If it passes the limit of 400 lines, what it does with live threads moves to a private file it calls,
  and not to a second service.

### HarnessService

It holds the harnesses with credentials and the default one, and gives a thread the machine to start a session with. Tests build it from
their fake harnesses with `new HarnessService(…)`; `fromSettings` is what reads credentials.

### The built-in agents

The `threads` table takes `BUILT_IN_AGENT_ID` as a default, from a schema that is private under rule 1. The constant moves to
`agent.interface.ts`, and the database stays as it is.

**The default must not be dropped with a generated migration.** SQLite changes a column by building the table again, and Drizzle runs that in
a transaction, where `PRAGMA foreign_keys=OFF` does nothing. Dropping the old `threads` table then deletes what refers to it. Tried on a
database in memory, the thread was kept and its message was gone.

The same holds for any later migration that builds `threads` again, so `coding-conventions.md` gets a rule for it.

## What lint holds

- From another domain, only `*.service.ts` and `*.interface.ts`. This replaces the rule about `index.ts`.
- `agent/`, `harness/` and `platform/` import no other domain, as now.
- A controller or a gateway imports no DAO, no schema and no actor.
- A service only as a type, but in `main.ts`.
- The SDKs only in their harness's folder, and Drizzle only in the DAOs, the schemas and `platform/database/`, as now.

## The steps

Each is one pull request that passes every check and updates `coding-conventions.md`.

### 1. `refactor(server): name the files after what they are in NestJS`

- Routes become controllers, `ThreadCommands` becomes `ThreadGateway`, `error.middleware.ts` becomes `http-exception.filter.ts`,
  `harness.ts` becomes `harness.interface.ts`, the two harness classes lose `Service`, and `server.ts` becomes `main.ts`.
- `package.json` and `e2e/tests/utils/running-app.ts` start `src/main.ts`.

No logic changes. Done when no `.routes.ts` or `.commands.ts` is left.

### 2. `refactor(server): agents and harnesses build what is theirs`

- `AgentService` takes the database. `HarnessService` takes the place of `HarnessChoice`, `chooseHarnesses` and `createHarnessRunner`.
- `BUILT_IN_AGENT_ID` moves.

Done when `create-agent-service.ts` and `harness-runner.ts` are gone, and `db:generate` finds nothing to change.

### 3. `refactor(server): the thread service owns the live threads`

- `ThreadService` builds its DAOs, machines and registry, and the gateway goes through it.
- `tests/utils/thread-services.ts` drives a thread through the service. Some tests look into the registry, to count the live threads or to
  send it one event alone: those start a registry of their own.

This is the step with logic in it. It is guarded by the API and end-to-end tests, whose assertions do not change.

Done when nothing outside `thread/` imports the registry, and `start-threads.ts` is gone.

### 4. `refactor(server): the file name is the door`

- The `index.ts` files go, and lint takes the rules above.

Done when lint refuses an import of `agent.dao.ts` from `thread/`.

## Open decision

- **Whether the web client takes any of this.** It is still by role, and it is suggested to leave it.

## References

- The NestJS documentation: [modules](https://docs.nestjs.com/modules), [providers](https://docs.nestjs.com/providers),
  [gateways](https://docs.nestjs.com/websockets/gateways) and [lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events).
