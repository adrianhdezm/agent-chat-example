# Threads as statecharts and actors

**Status:** built, in pull requests #79 to #83. #84 then merged `LiveThreadService` into `ThreadService` and pinned `xstate`
exactly, in place of the tests of its behaviour.

The live part of the server, which is the thread while an agent works in it and the agent's process under it, written as
XState machines. This is the plan to get there from the code as it is, in steps that each leave the app working.

## Goals

- Every state a live thread can be in has a name, and a combination that has no name cannot happen.
- Stopping a turn that has not begun is solved once, for Claude and Codex alike. It is solved twice today, and the same
  case was fixed in #74 and again in #76.
- The agent's process cannot outlive, or be read after, the thing that owns it. Today five `#isLeft` checks guard that.

Not goals: a change to the protocol or the web client, saving a machine across a restart, a machine for anything that only
reads and writes rows, a connection actor.

## The design in short

| Piece             | Kind        | Is for                                           | Holds                                   |
| ----------------- | ----------- | ------------------------------------------------ | --------------------------------------- |
| `ThreadService`   | plain class | the record: list, get, create, delete            | nothing live                            |
| `RegistryMachine` | machine     | everything live                                  | a reference to each live thread         |
| `ThreadMachine`   | machine     | one thread while someone has it open or it works | its queue, its subscribers, its harness |
| `HarnessMachine`  | machine     | one agent process, Claude or Codex               | what it was started with                |

A machine is told things and is not asked for answers: sending it an event returns nothing. So a REST call stays an ordinary
method on `ThreadService`. It does its work, tells the registry what happened, and returns. The socket server sends its
commands to the registry as events.

### The thread

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: send
  state running {
    [*] --> answering
    answering --> interrupting: stop
  }
  running --> idle: turn_ended
  running --> idle: harness_failed
  running --> idle: no answer to a stop in 30 s
  idle --> done: no harness, no subscribers, nothing waits
  idle --> closed: thread_deleted, close
  running --> closed: thread_deleted, close
  done --> [*]
  closed --> [*]
```

In `running`, a `send` joins the queue and gets a turn of its own later. `done` means the actor has nothing left that only it
knows: the registry forgets it and the row stays.

### The harness

```mermaid
stateDiagram-v2
  [*] --> ready
  ready --> starting: prompt
  starting --> starting: interrupt, which is kept
  starting --> running: turn_started
  starting --> interrupting: turn_started, with an interrupt kept
  running --> interrupting: interrupt
  running --> ready: turn_ended
  interrupting --> ready: turn_ended
  ready --> stopped: 30 minutes with no turn
  stopped --> [*]
```

Both SDKs refuse an interrupt that comes before a turn has begun, which is why `starting` keeps one. This machine replaces
`TurnStopper` and the stop logic in `CodexQuery`.

### Events

Lower snake case, as the protocol and `HarnessEvent` already are. A command is a verb and may be ignored in a state that has
no transition for it. A fact says what happened and cannot be refused.

| From            | To        | Event                                | Kind    | Carries                                   |
| --------------- | --------- | ------------------------------------ | ------- | ----------------------------------------- |
| `ThreadService` | registry  | `thread_created`, `thread_updated`   | fact    | `threadId`                                |
| `ThreadService` | registry  | `thread_deleted`                     | fact    | `threadId`                                |
| `ThreadService` | registry  | `agent_replaced`                     | fact    | `threadIds`, all the threads of the agent |
| socket server   | registry  | `subscribe`, `unsubscribe`           | command | `threadId`, `connectionId`                |
| socket server   | registry  | `send`                               | command | `threadId`, `content`, `commandId`        |
| socket server   | registry  | `stop`                               | command | `threadId`                                |
| registry        | thread    | each of the above, forwarded         |         | as it came                                |
| thread          | registry  | `status_changed`                     | fact    | `threadId`                                |
| thread          | harness   | `prompt`                             | command | `content`                                 |
| thread          | harness   | `interrupt`                          | command | nothing                                   |
| harness         | thread    | every `HarnessEvent`                 | fact    | as today                                  |
| harness         | thread    | `harness_failed`, `interrupt_failed` | fact    | nothing                                   |
| registry        | listeners | `threads_changed`                    | fact    | nothing                                   |

A thread actor reaches a browser through a dependency, `tell(connectionId, event)`, with the `ServerEvent` the protocol
already has. What can be refused is refused before an event is sent, by a throw the socket server turns into
`command_rejected`: a thread that is gone, one the client does not follow, and an agent the thread cannot change to.

### Four rules for the machines

- **Context is plain data.** It can be written as JSON. A reference to a child actor is the one exception, and XState writes
  it as an id.
- **Services are dependencies, not context.** A machine is made once, in `server.ts`, by a function that is given what it
  needs.
- **What can be worked out is not stored.** Whether a thread is running is a function over the registry's snapshot.
- **Subscribers are connection ids.** The socket server keeps the send function of each id.

## What the spike showed

Checked on 2026-12-22 with `xstate` 5.33.5 on Node 24, first in a scratch folder and then in tests that step 0 added. Those
tests were later removed, and `apps/server` pins `xstate` to exactly 5.33.5 instead: an upgrade is a change of its own, which
checks the table below again.

| #   | Checked                                                                                                | Result      |
| --- | ------------------------------------------------------------------------------------------------------ | ----------- |
| 1   | A stopped child delivers nothing more to its parent, invoked or spawned                                | holds       |
| 2   | A parent receives `xstate.done.actor.<id>` when a spawned child ends, with `actorId`                   | holds       |
| 3   | A finished child is removed from its parent by XState                                                  | **differs** |
| 4   | A child spawned in a transition receives events sent in that transition, and in the next state's entry | holds       |
| 5   | An action that throws puts the actor in the `error` status, and its observer hears it                  | holds       |
| 6   | A child's error stops the parent too, unless the parent handles `xstate.error.actor.*`                 | holds       |
| 7   | A context holding an actor reference can be written as JSON                                            | holds       |
| 8   | `send()` to a top-level actor is handled before it returns                                             | holds       |
| 9   | A delayed transition is cancelled by leaving its state, and runs on a simulated clock                  | holds       |
| 10  | `emit` reaches `actor.on('name')` and `actor.on('*')`                                                  | holds       |
| 11  | A root `'*'` transition forwards unhandled events, and a state's own transition wins                   | holds       |
| 12  | An `always` transition is checked again after a targetless transition changes context                  | holds       |
| 13  | `stopChild` for a child that does not exist does nothing                                               | holds       |
| 14  | `sendTo('id')` for a child that does not exist is harmless                                             | **differs** |
| 15  | `sendTo` a reference that is `undefined`, finished or stopped is harmless                              | holds       |
| 16  | `sendTo`'s types accept a target that may be `undefined`                                               | **differs** |
| 17  | `enqueueActions` sees a child assigned earlier in the same transition                                  | holds       |
| 18  | `raise` in a handler of `xstate.error.actor.<id>` turns a child's error into an event of the parent's  | holds       |

### Rules that follow

1. **Send to a child through its reference in context, never by its id.** `sendTo('harness', …)` with no such child puts the
   sender in the `error` status (14). Through a reference it is harmless, also when the child has gone (15). As `sendTo` takes
   no target that may be `undefined` (16), a machine sends to a child it may not have from `enqueueActions`, after a check:
   `if (context.harness) enqueue.sendTo(context.harness, event)` (17).
2. **Forgetting a child is two actions.** A finished child stays in the parent's `children` and in its context (3). The
   parent removes it with `stopChild` and an `assign`, on `xstate.done.actor.*`.
3. **Every parent handles `xstate.error.actor.*`.** Without it, one thread that throws would stop the registry and every
   thread under it (6). The thread does the same for its harness.
4. **An action that writes to SQLite must not throw out of the machine.** A throw stops the actor (5). See the open
   decision on failed writes.

## Order of work

Each step is a pull request that leaves the app working. The title is the suggested commit.

### 0. `chore(server): add xstate and pin what the thread machines rely on`

- Add `xstate` to `apps/server`.
- `tests/actors/xstate-behaviour.test.ts`: the checks above, so that an upgrade that changes one fails loudly. Later removed
  for an exact pin of `xstate`.
- `tests/services/harness-session.test.ts`, one contract suite run on Claude and on Codex, each with a model that does not
  answer: a stop without a turn settles and is not kept for the next turn, a turn under way ends as `stopped`, so does one
  stopped before it began, in a new session and in one that has had a turn, the turn after it runs, a stop that waits is
  settled by `close`, and `close` during a turn ends the events without an error. The cases it covers leave the two
  harnesses' own tests.
- The fake harness is not in the suite: its tests drive it, and it holds no turn of its own.
- Nothing in `src/` changes.

Done when "stop before the turn has begun" is one test that runs on both harnesses.

### 1. `refactor(server): run a live thread as a state machine`

- New `actors/thread.actor.ts` and `actors/harness.actor.ts`, each exporting the function that makes its machine. The
  harness machine has two states for now, `ready` and `busy`, around a thin wrapper of today's `HarnessSession`.
- `actors/live-thread.actor.ts` keeps its class and every public member, and becomes a front for the thread actor: it
  turns method calls into events, keeps the subscriber functions and gives the machine their ids, and listens for the
  actor's error.
- Nothing else in the server changes.

Guarded by the 25 cases in `live-thread.actor.test.ts` and those in `live-thread-session.actor.test.ts`, unchanged, and by
the socket, HTTP and end-to-end tests. Where a test waits a tick for the event loop, the number of ticks may differ.

Done when the class has no `#turn`, `#session`, `#idleTimer` or `#isLeft`, and no `try` around an `await`.

This is the step that shows whether the idea pays off. It can be judged alone and is undone by restoring one file.

### 2. `refactor(server): stop a turn that has not begun in one place`

- The harness machine grows to the five states drawn above, with `interruptKept` in its context.
- `helpers/claude-turn-stopper.helper.ts` goes. The Claude session interrupts the running query and nothing else.
- In `packages/codex-agent`, `CodexQuery.interrupt()` keeps only the interrupt of an active turn, and loses `#stop`,
  `#isTurnShown`, `#waiting` and the `setImmediate`. `query()` keeps its shape.
- `HarnessSession.interrupt` is documented as valid only while a turn is under way.

Guarded by the contract suite of step 0. The cases about an early interrupt in `packages/codex-agent/tests/interrupt.test.ts`
move to the server, where the rule now lives.

Done when neither harness holds a parked promise for a stop.

### 3. `refactor(server): keep the live threads in a registry machine`

- New `actors/thread-registry.actor.ts`. `services/live-thread-registry.service.ts` and the class in
  `actors/live-thread.actor.ts` go.
- `socket-server.ts` gives each connection an id, keeps its send function under that id, and turns each frame into an event
  for the registry. It listens to the registry for `threads_changed`. The check that a client follows the thread it sends
  to stays in the connection.
- `ThreadService` tells the registry `thread_created`, `thread_deleted` and `agent_replaced` after the write, and reads
  whether a thread is running from the registry's snapshot. Its own emitter for thread changes goes.
- The choice of agent with a first message moves from `LiveThreadService.choose` to `ThreadService.choose`, which the `send`
  command calls before it sends anything. This is not what the plan first said, which was to move it into the thread machine
  and answer a refused message with `command_rejected` from there. Every refusal stays a throw before an event is sent, as a
  thread that is gone and one the client does not follow already were, so the socket server's one way of turning a throw into
  `command_rejected` covers them all, and a command that reaches a machine is never refused.
- A thread ends itself, to `done`, when something that can leave it with nothing to do happens: a client leaves, its harness
  ends, or its agent is replaced. It does not check as it starts, which would end it before its first command arrives. The
  registry starts a thread on its first `subscribe` or `send`.
- `server.ts` makes the three machines and starts the registry.

Guarded by `socket-server.api.test.ts`, `thread.api.test.ts` and the end-to-end tests, unchanged. The actor tests are
rewritten to send events to a machine and read its snapshot, with a fake `tell`.

Done when no code outside `actors/` calls a method on a live thread.

### 4. `feat(server): give a stop a time limit, and wait for agents at shutdown`

- `interrupting` gets a delayed transition: after 30 seconds without `turn_ended`, the thread saves what the agent wrote,
  stops the harness, tells its subscribers the agent could not be stopped, and returns to `idle`.
- The registry gets its `closing` state: it sends `close` to every thread and ends once each harness has stopped.
  `shutDown()` in `server.ts` waits for that.

Both are new behaviour, each with its own test: the time limit on a simulated clock, the shutdown with an agent whose process takes
time to end.

As built, a thread that runs out of time saves the messages that waited too, as it does when its agent dies: nothing else would
give them a turn. A session's `close()` now returns a promise that settles once its process has ended, which the server waits
for. Only Codex can say when: the Claude Agent SDK ends its process without saying when it has, so its session settles at once.

## Conventions that change

`coding-conventions.md` changes with each step, as its rules do.

- **`actors/<entity>.actor.ts` exports the function that makes a machine**, not a class. The rule that an actor imports no
  SDK, database or service but as a type stays, and is how a machine gets its dependencies.
- **A registry is an actor**, `actors/<entity>-registry.actor.ts`, and the kind of service called a registry service goes.
- **An actor announces a change with `emit`**, and a listener uses `actor.on`. Services keep their `Emitter`.
- **An actor's service stays**: `LiveThreadService` is still the only way a thread actor reads or writes what is saved. Later
  merged into `ThreadService`, which the registry is given to as `() => threadRegistry`, so one class keeps the thread tables.

## Open decisions

- **What a failed write does.** A save that throws inside an action would stop the thread actor. Either every saving action
  catches and raises an event the machine handles as a failed agent, or the registry's error handler tells the thread's
  subscribers. The first keeps the thread alive and is suggested.
- **How long a stop may take.** 30 seconds is a guess, now `INTERRUPT_TIMEOUT_MS` in `thread.actor.ts`.
- **Whether the thread tells the registry `status_changed`, or the registry watches its children.** An event is suggested:
  it is explicit, and the thread already knows the two moments.
- **Whether step 3 should be two pull requests**, the registry first and the connection ids second. It is the largest step
  after step 1.

## References

Read for this design; nothing is copied from them.

- The XState 5 documentation, and in it the page on [spawning actors](https://stately.ai/docs/xstate/v5/spawn).
- [t3code](https://github.com/pingdotgg/t3code), for its Codex session and turn statuses and for recording a stop the
  provider did not confirm in time.
