# Serving the thread agent over A2A

How the app's own protocol (REST and the `/ws` socket, see the [README](../README.md#protocol)) compares to
[A2A](https://a2a-protocol.org) v1.0, and how the agent could be served over A2A by wrapping it in an `AgentExecutor`
from the official JavaScript SDK, [`@a2a-js/sdk`](https://github.com/a2aproject/a2a-js) 1.3.0. Every type and method
named below was checked against that package's type definitions. The executor further down was typechecked and run
against the SDK's own client.

## In short

The app maps well onto A2A: an A2A **context** is a **thread**, and an A2A **task** is one **turn** of its agent.
The executor only adapts the protocol. It finds the `ThreadSession` for the `contextId`, sends the text, subscribes like a
WebSocket client would, and turns each `ServerEvent` into an A2A event until the turn's `result` arrives. The agent
process and its SDK session stay up between tasks, as they do for the web client. Nothing in `agent/` changes, and
`thread/` needs one small change: the thread store must accept the id A2A gives it.

What is missing falls into three groups:

1. **The app has no answer to A2A's** list of tasks per context, cancellation of a single task, non-text parts, push
   notifications and authentication.
2. **A2A has no answer to the app's** tool calls, background commands that outlive the turn, turns the agent starts on
   its own, and creating, titling, listing and deleting threads.
3. **They differ** on when a message may be sent: the app takes one turn at a time per thread, while A2A lets a client
   send at any time.

## Concepts

| This app                                      | A2A v1.0                                                          | Notes                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Thread` (`id`, `title`, timestamps)          | `contextId`                                                       | A context is only an id: it has no title, timestamps or create and delete calls.                         |
| `ThreadSession`, the live agent of a thread   | nothing in the protocol; it sits behind the executor              | Found by `contextId` on every `execute`.                                                                 |
| Claude SDK `session_id`, used for `resume`    | nothing in the protocol                                           | Stays inside `ThreadSession`, so a context keeps the agent's memory across tasks.                        |
| one turn: a `send`, then the agent's `result` | `Task` (`id`, `contextId`, `status`, `artifacts`, `history`)      | A follow-up is a **new task in the same context**. A task in a terminal state cannot take more messages. |
| `isRunning`                                   | `TaskState.TASK_STATE_WORKING`                                    |                                                                                                          |
| `ThreadMessage` with `role: 'user'`           | `Message` with `Role.ROLE_USER` and a text `Part`                 | It is the task's `history`.                                                                              |
| `ThreadMessage` with `role: 'assistant'`      | an `Artifact` named `reply`, whose `artifactId` is the message id | Streamed with `TaskArtifactUpdateEvent` (`append`, `lastChunk`).                                         |
| `ThreadMessage` with `role: 'tool_use'`       | **nothing native**: a `working` status message with a data `Part` | Marked with an extension URI that the agent card declares.                                               |
| `ToolStatus` (`running`, `done`, ...)         | inside that data part                                             | A2A task states describe the task, not its steps.                                                        |
| `result.error`                                | `TASK_STATE_FAILED` with the error as the status message          |                                                                                                          |
| a `stop` that took effect                     | `TASK_STATE_CANCELED`                                             |                                                                                                          |
| `error`: still working on the last message    | `TASK_STATE_REJECTED`, or queue it (see the gaps)                 |                                                                                                          |
| nothing                                       | `TASK_STATE_INPUT_REQUIRED`, `TASK_STATE_AUTH_REQUIRED`           | The agent runs in `dontAsk` mode, so it never stops to ask. See the gaps.                                |
| nothing                                       | `AgentCard` at `/.well-known/agent-card.json`                     | New: name, interfaces, capabilities, `skills`, `defaultInputModes: ['text/plain']`.                      |

## Calls

| This app                                          | A2A v1.0 (JSON-RPC method, and the HTTP+JSON route)                                                                                    |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| WS `send` (new thread: `POST /api/threads` first) | `SendMessage` / `SendStreamingMessage` (`POST /v1/message:send`, `/v1/message:stream`). Without a `contextId`, the server creates one. |
| WS `subscribe`, then `history`                    | `SubscribeToTask` (`/v1/tasks/{id}:subscribe`) follows one task. There is nothing to follow a whole context.                           |
| WS `stop`                                         | `CancelTask` (`/v1/tasks/{id}:cancel`)                                                                                                 |
| `GET /api/threads/:id/messages`                   | `ListTasks` filtered by `contextId`, plus each task's `history` and `artifacts`                                                        |
| `GET /api/threads/:id`                            | `GetTask` reads a single turn. There is no call to read a context.                                                                     |
| `GET /api/threads`                                | **none**: A2A cannot list contexts                                                                                                     |
| `POST /api/threads` (with a `title`)              | **none**: a context starts with its first message                                                                                      |
| `DELETE /api/threads/:id`                         | **none**                                                                                                                               |
| nothing                                           | `GetExtendedAgentCard`, `*TaskPushNotificationConfig*`                                                                                 |

## Events

The executor subscribes to the `ThreadSession` and turns each `ServerEvent` into the bus event below. The SDK requires
the first event of every `execute` to be a `task`.

| `ServerEvent` (from `AgentEvent`)                                         | Published on the `ExecutionEventBus`                                                                |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| (before `send`)                                                           | `task` with `TASK_STATE_SUBMITTED` and `history: [userMessage]`, then a `statusUpdate` to `WORKING` |
| `message` for an assistant reply (`text_start` and its first words)       | `artifactUpdate`: `artifactId = message.id`, the text so far, `append: false`                       |
| `text_delta`                                                              | `artifactUpdate`: `append: true`, with the delta                                                    |
| `message_updated` for an assistant reply (`text`)                         | `artifactUpdate`: the whole text, `append: false`, `lastChunk: true`                                |
| a second `text_start` (the model started over)                            | the next `append: false` replaces the artifact, so no special handling is needed                    |
| `message` or `message_updated` for a tool call (`tool_start`, `tool_end`) | `statusUpdate` `WORKING` with a data part `{ toolUseId, toolName, toolInput, status, output }`      |
| `result` with `error: null`                                               | `statusUpdate` `COMPLETED`, or `CANCELED` if `cancelTask` asked for it                              |
| `result` with an error                                                    | `statusUpdate` `FAILED` with the error text                                                         |
| `error` "This thread was closed"                                          | `statusUpdate` `FAILED`                                                                             |
| `history`, and the echo of the task's own user message                    | ignored                                                                                             |

## The executor

`execute` and `cancelTask` follow `AgentExecutor` in `@a2a-js/sdk/server`. Cancelling does not publish anything itself:
it calls `stop()`, and `execute` reports `CANCELED` when the turn's `result` arrives. The SDK waits on that same bus.

```ts
export const TOOL_TRACE_EXTENSION = 'urn:agent-chat:a2a:tool-trace:v1';

/** A context is a thread; a task is one turn of its agent. */
export class ThreadAgentExecutor implements AgentExecutor {
  readonly #running = new Map<string, string>(); // taskId -> threadId
  readonly #canceled = new Set<string>();

  constructor(
    private store: ThreadStore,
    private sessions: ThreadSessions
  ) {}

  execute = async ({ taskId, contextId, userMessage }: RequestContext, bus: ExecutionEventBus) => {
    const publishStatus = (state: TaskState, message?: Message) =>
      bus.publish(AgentEvent.statusUpdate({ taskId, contextId, status: { state, message, timestamp: now() }, metadata: {} }));

    bus.publish(
      AgentEvent.task({
        id: taskId,
        contextId,
        status: { state: TaskState.TASK_STATE_SUBMITTED, message: undefined, timestamp: now() },
        artifacts: [],
        history: [userMessage],
        metadata: {}
      })
    );

    const content = textOf(userMessage);
    if (!this.store.getThread(contextId)) this.store.createThread(content.slice(0, 50), contextId); // the one change in thread/
    const session = this.sessions.open(contextId);
    if (!content || !session) return publishStatus(TaskState.TASK_STATE_REJECTED, agentText('Send the message as text'));

    const ownTools = new Set<string>(); // an earlier turn's background command can end during this one
    await new Promise<void>((resolve) => {
      const done = () => {
        session.unsubscribe(subscriber);
        this.#running.delete(taskId);
        resolve();
      };
      const subscriber = (event: ServerEvent) => {
        switch (event.type) {
          case 'message':
          case 'message_updated':
            return this.#publishMessage(event.message, event.type === 'message_updated', ownTools, bus, taskId, contextId);
          case 'text_delta':
            return bus.publish(
              AgentEvent.artifactUpdate({
                taskId,
                contextId,
                append: true,
                lastChunk: false,
                metadata: {},
                artifact: reply(event.messageId, event.delta)
              })
            );
          case 'result':
            if (this.#canceled.delete(taskId)) publishStatus(TaskState.TASK_STATE_CANCELED);
            else if (event.error === null) publishStatus(TaskState.TASK_STATE_COMPLETED);
            else publishStatus(TaskState.TASK_STATE_FAILED, agentText(event.error));
            return done();
          case 'error':
            publishStatus(TaskState.TASK_STATE_FAILED, agentText(event.message));
            return done();
        }
      };
      session.subscribe(subscriber); // its `history` falls through the switch
      this.#running.set(taskId, contextId);
      publishStatus(TaskState.TASK_STATE_WORKING);
      if (!session.send(content)) {
        publishStatus(TaskState.TASK_STATE_REJECTED, agentText('The agent is still working on the last message in this context'));
        done();
      }
    });
  };

  cancelTask = async (taskId: string) => {
    const threadId = this.#running.get(taskId);
    if (threadId === undefined) return;
    this.#canceled.add(taskId);
    this.sessions.open(threadId)?.stop();
  };

  // #publishMessage: assistant -> artifactUpdate (append: false, lastChunk: isUpdate);
  // tool_use -> statusUpdate WORKING whose message has a data part and extensions: [TOOL_TRACE_EXTENSION].
}
```

The executor is mounted next to the existing routes. All three handlers share one `DefaultRequestHandler`:

```ts
const requestHandler = new DefaultRequestHandler(agentCard, new InMemoryTaskStore(), new ThreadAgentExecutor(store, sessions));
const userBuilder = UserBuilder.noAuthentication;
app.use(`/${AGENT_CARD_PATH}`, agentCardHandler({ agentCardProvider: requestHandler }));
app.use('/a2a/jsonrpc', jsonRpcHandler({ requestHandler, userBuilder }));
app.use('/a2a/rest', restHandler({ requestHandler, userBuilder }));
```

### What a run looked like

The SDK's `ClientFactory` client was run against the executor, with the test suite's `FakeAgent` answering every message
with some text, a `Bash` call, and more text:

```
1) new context
  task id=eaa97b36 context=6f83838f
  statusUpdate TASK_STATE_WORKING
  artifactUpdate 9e324767 append=false lastChunk=false ["Let me "]
  artifactUpdate 9e324767 append=true  lastChunk=false ["look."]
  artifactUpdate 9e324767 append=false lastChunk=true  ["Let me look."]
  statusUpdate TASK_STATE_WORKING [{"toolName":"Bash","toolInput":{"command":"ls"},"status":"running","output":null}]
  statusUpdate TASK_STATE_WORKING [{"toolName":"Bash","toolInput":{"command":"ls"},"status":"done","output":"a.txt"}]
  artifactUpdate a08e03f9 append=false lastChunk=false ["You said: hello"]
  artifactUpdate a08e03f9 append=false lastChunk=true  ["You said: hello"]
  statusUpdate TASK_STATE_COMPLETED
2) follow-up in the same context: a new task
  task id=8624ea76 context=6f83838f
  ...
  statusUpdate TASK_STATE_COMPLETED
   thread 6f83838f now holds user, assistant, tool_use, assistant, user, assistant, tool_use, assistant
   agents started: 1 (one per context, kept between tasks)
3) cancel mid-turn
  task id=27f42cea context=6f83838f
  statusUpdate TASK_STATE_WORKING
  cancelTask -> TASK_STATE_CANCELED
  statusUpdate TASK_STATE_CANCELED
4) ListTasks(contextId): TASK_STATE_CANCELED, TASK_STATE_COMPLETED, TASK_STATE_COMPLETED
```

Because the A2A context is the same thread, the web client shows the A2A conversation live as it happens.

## What is missing

From hardest to easiest.

1. **Turns the agent starts on its own.** When a background command ends, the Claude SDK starts a new turn without any
   `send` (`ThreadSession.#handle` sets `isRunning` from `text_start` and `tool_start`). A2A has no way to report work no
   request asked for, and the SDK only creates an event bus for a request. Options:
   - Keep the task that started the command in `WORKING` until its background commands end. Its stream then carries the
     agent's later turn too. The SDK supports this: `DefaultRequestHandlerOptions.keepBusAliveStates`, and the executor
     waits for its own tool calls rather than only for `result`.
   - End the task at `result`, and write the later turn into the `TaskStore` as a new task in the same context. Clients
     would only find it through `ListTasks` or push notifications.
   - Disallow background commands for threads that A2A clients use.
2. **Background commands outlive the task.** A tool call can end after `result`. A task in a terminal state cannot change
   (the SDK's `ResultManager` ignores status updates for it), so the call stays `running` in the task. Option 1 above
   fixes this too.
3. **Tool calls have no A2A type.** They become data parts in `working` status messages, marked with an extension URI
   that the agent card declares as not required. A client that ignores the extension still gets the reply. The data
   part's schema should be published, and `threadMessageSchema` is a good fit for it.
4. **One turn at a time.** `ThreadSession.send` refuses a message while a turn runs, which the executor reports as
   `REJECTED`. A2A clients may send at any time, for example to two tasks in one context at once. Queuing per thread
   would be friendlier, and the agent's `MessageQueue` could already take it, but `ThreadSession` assumes a single open
   turn.
5. **Cancel is wider than the task.** `ThreadSession.stop()` also stops the background commands of earlier tasks in the
   thread. A per-task cancel needs `Agent.stop` to accept the tool-use ids it should stop.
6. **Two stores.** The `InMemoryTaskStore` holds the A2A tasks, and the `ThreadStore` holds the thread. Turns sent from
   the web client never become tasks, so `ListTasks` does not show them. Fixing this means a `TaskStore` built on the
   `ThreadStore`, which needs every `ThreadMessage` to record the turn (`taskId`) it belongs to.
7. **Threads have no A2A lifecycle.** There is no call to create, title, list or delete a context. The thread REST
   endpoints stay as they are. A context created over A2A takes its title from the first message, as the web client's
   threads do.
8. **The client chooses the `contextId`.** Thread ids are UUIDs (`z.uuid()` everywhere), and
   `ThreadStore.createThread` has to accept a given id. The executor should reject a `contextId` that is not a UUID
   instead of creating a thread for it.
9. **Asking for input.** The agent runs with `permissionMode: 'dontAsk'`, so it never stops to ask anything. A2A's
   `INPUT_REQUIRED` is where a permission prompt (`canUseTool`) or a question to the user would go. The client answers
   with a message that carries the same `taskId`, which `RequestContext.task` then holds. This needs a pending-question
   state in `ThreadSession`.
10. **Only text.** The card's `defaultInputModes: ['text/plain']` makes the SDK refuse files and data parts with
    `ContentTypeNotSupportedError`. File parts could be written into `workspace/` and their paths given to the agent.
11. **Authentication and exposure.** A2A is designed for agents calling each other over a network, while this agent has
    unrestricted Bash and is safe only on localhost. Requests from other servers have no `Origin` header, so
    `isLocalRequest` lets local A2A clients through and stops websites. That should stay the rule until there are
    `securitySchemes`, a `UserBuilder` that checks credentials, and a real sandbox.
12. **Push notifications** are not supported. The card can say `pushNotifications: false` for now. The SDK's push stores
    and sender make them a small addition later.
13. **Persistence.** Tasks and threads are both in memory. The SDK ships `server/database` stores if threads ever move to
    a database.

## To ship it

- Add `@a2a-js/sdk` to `apps/server`, plus `src/a2a/thread-agent-executor.ts` and `src/a2a/a2a-routes.ts`. Mount them
  in `createApp` before `notFoundHandler`.
- Let `ThreadStore.createThread` take an id.
- Decide gaps 1 and 4 (background turns and queuing): they change what clients see.
- Test it the way the run above did: an API test with `ClientFactory` against `startTestServer`, with `FakeAgent`
  driving the events.
