# Threads as statecharts and actors

The live part of the server, which is the thread while an agent works in it and the agent's process under it, is written as XState
machines. This says what each machine is, what they tell each other, and what XState was checked to do. `coding-conventions.md` has
the rules for writing one.

## The design in short

| Piece             | Kind        | Is for                                           | Holds                                   | In                                       |
| ----------------- | ----------- | ------------------------------------------------ | --------------------------------------- | ---------------------------------------- |
| `ThreadService`   | plain class | the record, and the only way to a live thread    | the registry                            | `thread/thread.service.ts`               |
| `RegistryMachine` | machine     | everything live                                  | a reference to each live thread         | `thread/actors/thread-registry.actor.ts` |
| `ThreadMachine`   | machine     | one thread while someone has it open or it works | its queue, its subscribers, its harness | `thread/actors/thread.actor.ts`          |
| `HarnessMachine`  | machine     | one agent process, Claude or Codex               | what it was started with                | `harness/actors/harness.actor.ts`        |

Each machine is one `setup({ … }).createMachine({ … })` in its `.actor.ts`, with its actions and states inline. Its types are in
`<actor>.context.ts`, and what several of its actions share is in `<actor>.utils.ts`, beside it.

A machine is told things and is not asked for answers: sending it an event returns nothing. So a call from a controller or the gateway
stays an ordinary method on `ThreadService`. It refuses what it can by a throw, does its work, tells the registry what happened, and
returns.

### The thread

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: send
  state running {
    [*] --> starting
    starting --> answering
    starting --> checkingOut: the project has repositories
    checkingOut --> answering: each has a worktree, set up
    answering --> interrupting: stop
  }
  running --> idle: turn_ended
  running --> idle: harness_failed, or no worktree
  running --> idle: no answer to a stop in 30 s
  idle --> done: no harness, no subscribers, nothing waits
  idle --> closed: thread_deleted, close
  running --> closed: thread_deleted, close
  done --> [*]
  closed --> [*]
```

A thread whose agent has not begun gets a worktree of each repository of its project first, in `checkingOut`, by an actor it invokes that
asks `WorktreeService` for them, which also runs the setup command of each. A `stop` there ends the turn, and leaving the state ends the commands under way. The harness starts
after it, so an agent never sees its folder half filled.

In `running`, a `send` joins the queue and gets a turn of its own later. An `unqueue` takes a message out of the queue again,
and its files out of the thread unless `keepsFiles` says that it will be sent again, and a
`send_now` puts one before the others, to go to the harness in the turn under way: while `answering`, at once when a tool call is
under way, and else as the next one starts. The context has the ids of those that started and have not finished. A turn that ends
first takes the message from the front of the queue, as any other, and so does one that was asked to stop: `interrupting` gives the
harness none. Neither command does anything for a message that waits no longer. `done` means the actor has nothing left that only
it knows: the registry forgets it and the row stays.

In `idle`, `thread_rewound` ends the harness, whose session knows what was taken out of the thread, and tells every subscriber the
thread as it is now, with the `subscribed` a client gets when it comes. The next message starts a harness that goes back to where
the session was before the message the thread was rewound to. `ThreadService` refuses a rewind while the thread is `running`, so
that state has no transition for it.

### The harness

```mermaid
stateDiagram-v2
  [*] --> ready
  ready --> starting: prompt
  starting --> starting: interrupt, which is kept
  starting --> running: the turn begins
  starting --> interrupting: the turn begins, with an interrupt kept
  running --> interrupting: interrupt
  running --> ready: turn_ended
  interrupting --> ready: turn_ended
  ready --> stopped: 30 minutes with no turn
  stopped --> [*]
```

Both SDKs refuse an interrupt that comes before a turn has begun, which is why `starting` keeps one. What shows that a turn has begun
is written out in `ready` and `starting`: the turn's start, a piece of text, the text whole, a tool starting, or trouble.

### Events

Lower snake case, as the protocol and `HarnessEvent` are. A command is a verb and may be ignored in a state that has no transition for
it. A fact says what happened and cannot be refused.

| From            | To        | Event                                | Kind    | Carries                                                               |
| --------------- | --------- | ------------------------------------ | ------- | --------------------------------------------------------------------- |
| `ThreadService` | registry  | `thread_created`, `thread_updated`   | fact    | `threadId`                                                            |
| `ThreadService` | registry  | `thread_deleted`, `thread_rewound`   | fact    | `threadId`                                                            |
| `ThreadService` | registry  | `agent_replaced`                     | fact    | `threadIds`, all the threads of the agent                             |
| `ThreadService` | registry  | `subscribe`, `look`                  | command | `threadId`, `connectionId`, `isLooking`                               |
| `ThreadService` | registry  | `unsubscribe`                        | command | `threadId`, `connectionId`                                            |
| `ThreadService` | registry  | `send`                               | command | `threadId`, `content`, `files`, `commandId`                           |
| `ThreadService` | registry  | `stop`                               | command | `threadId`                                                            |
| `ThreadService` | registry  | `send_now`, `unqueue`                | command | `threadId`, `sendId` of a message waiting; `keepsFiles` for `unqueue` |
| `ThreadService` | registry  | `mcp_server_failed`                  | fact    | `threadId`, `message`                                                 |
| `ThreadService` | registry  | `close`                              | command | nothing                                                               |
| registry        | thread    | each but the first two, forwarded    |         | as it came, without its `threadId`                                    |
| thread          | registry  | `status_changed`                     | fact    | `threadId`                                                            |
| thread          | harness   | `prompt`, also during a turn         | command | `content`                                                             |
| thread          | harness   | `interrupt`                          | command | nothing                                                               |
| harness         | thread    | every `HarnessEvent`                 | fact    | as the harness gave it                                                |
| harness         | thread    | `harness_failed`, `interrupt_failed` | fact    | a message, for the first                                              |
| registry        | listeners | `threads_changed`                    | fact    | nothing                                                               |

The commands are the clients': `ThreadGateway` takes them from the socket and calls `ThreadService`, which sends them on. A thread actor
reaches a browser through a dependency, `notify(connectionId, event)`, with the `ServerEvent` the protocol has. What can be refused is
refused before an event is sent, by a throw the socket server turns into `command_rejected`: a thread that is gone, one the client does
not follow, an agent the thread cannot change to, a rewind or an update of the skills while the agent works, a rewind to a message the
thread no longer has, and an update of the skills before the first message.

### Four rules for the machines

- **Context is plain data.** It can be written as JSON. A reference to an actor, a child or the parent, is the one exception,
  and XState writes it as an id.
- **Services are dependencies, not context.** A machine is made once, by the service of its domain, with a function that is given what
  it needs.
- **What can be worked out is not stored.** Whether a thread is working is a tag of its state, read from the registry's snapshot.
- **Subscribers are connection ids.** `platform/transport/socket/connections.ts` keeps the send function of each id.

## What XState was checked to do

Checked on 2026-12-22 with `xstate` 5.33.5 on Node 24. `apps/server` pins `xstate` to exactly that version: an upgrade is a change of
its own, which checks the table below again.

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
| 19  | A transition on `xstate.done.actor.*` or `xstate.error.actor.*` takes that event of any child          | holds       |
| 20  | TypeScript refuses an event name in `on` that the machine does not have, beside one that it has        | **differs** |

### Rules that follow

1. **Send to a child through its reference in context, never by its id.** `sendTo('harness', …)` with no such child puts the
   sender in the `error` status (14). Through a reference it is harmless, also when the child has gone (15). As `sendTo` takes
   no target that may be `undefined` (16), a machine sends to a child it may not have from `enqueueActions`, after a check:
   `if (context.harness) enqueue.sendTo(context.harness, event)` (17).
2. **Forgetting a child is two actions.** A finished child stays in the parent's `children` and in its context (3). The
   parent removes it with `stopChild` and an `assign`, on `xstate.done.actor.*`. The registry writes that key as it is (19),
   with `DoneActorEvent` and `ErrorActorEvent` among its events, so that the key and the event are typed.
3. **Every parent handles `xstate.error.actor.*`.** Without it, one thread that throws would stop the registry and every
   thread under it (6). The thread does the same for its harness.
4. **An action that throws stops its actor** (5), a write to SQLite that fails among them. The registry then tells who follows the
   thread that its agent stopped, and the next command starts the thread afresh.

5. **A test sends each event a machine takes.** A name in `on` that no event has is refused only when no name beside it is
   right (20), so a misspelt one is found by a test, not by `pnpm typecheck`.
6. **What is asked of a running thread is a tag.** `running` has the tag `working`, which `ThreadService` and the thread itself read
   with `hasTag`: the states under it can change without either.
7. **A machine tells its parent through a reference it is given.** The registry starts a thread with itself as `parent`, and a
   thread its harness, each typed for what that parent takes: `ThreadParent` takes `status_changed`, and `HarnessParent` what a
   session does and says. So a harness passes on each of those by name, and a command it has no use for, as a stop with no turn, is
   dropped and not passed up.
8. **An action is given what it needs of its event as `params`.** The transition gives them, so an action cannot be put on an
   event that lacks them, where a check inside the action would only fail as the server runs.

## References

Read for this design; nothing is copied from them.

- The XState 5 documentation, and in it the page on [spawning actors](https://stately.ai/docs/xstate/v5/spawn).
- [t3code](https://github.com/pingdotgg/t3code), for its Codex session and turn statuses and for recording a stop the
  provider did not confirm in time.
