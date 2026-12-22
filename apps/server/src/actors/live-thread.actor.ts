import { type ActorRefFrom, type SnapshotFrom, createActor } from 'xstate';

import type { ServerEvent, ThreadAgent, ThreadStatus } from '@cortex/protocol';

import { Emitter } from '../helpers/emitter.helper.ts';
import type { SendOptions } from '../helpers/thread-choice.helper.ts';
import { logger } from '../logger.ts';
import type { ThreadRuntime } from '../models/thread-runtime.model.ts';
import type { LiveThreadService } from '../services/live-thread.service.ts';
import { createHarnessMachine, sessionFor } from './harness.actor.ts';
import { type ThreadMachine, createThreadMachine } from './thread.actor.ts';

/** Receives every event of the thread it is subscribed to. */
export type Subscriber = (event: ServerEvent) => void;

/**
 * One thread while the server runs it, for whoever calls on it: the clients that follow it, and the thread machine of
 * `thread.actor.ts` that does the rest. It turns each call into an event for the machine, and says what changed once the machine is
 * done with it, so that whoever listens reads the thread as it is by then.
 */
export class LiveThreadActor {
  readonly #threadId: string;
  readonly #live: LiveThreadService;
  readonly #runtime: ThreadRuntime;
  readonly #machine: ThreadMachine;
  readonly #subscribers = new Set<Subscriber>();
  readonly #statusChanges = new Emitter();
  readonly #idle = new Emitter();
  #actor: ActorRefFrom<ThreadMachine>;
  /** The machine's count of status changes that has been announced. */
  #statusChangesTold = 0;
  #hadHarness = false;

  constructor(threadId: string, live: LiveThreadService, runtime: ThreadRuntime) {
    this.#threadId = threadId;
    this.#live = live;
    this.#runtime = runtime;
    this.#machine = createThreadMachine({
      live,
      harnesses: runtime.harnesses,
      workspace: runtime.workspace,
      tell: (event) => {
        this.#tell(event);
      },
      isFollowed: () => this.#subscribers.size > 0,
      harnessMachine: createHarnessMachine({ session: sessionFor(runtime.harnesses) })
    });
    this.#actor = this.#run();
  }

  get threadId(): string {
    return this.#threadId;
  }

  /** Calls the listener each time the status may have changed, once what changed with it is saved. */
  onStatusChange(listener: () => void): void {
    this.#statusChanges.on(listener);
  }

  /** Calls the listener when the actor may have nothing left to do, so that its registry can let go of it: see `isIdle`. */
  onIdle(listener: () => void): void {
    this.#idle.on(listener);
  }

  /** The agent on a turn, when the thread is with another one by now. */
  get leavingAgent(): ThreadAgent | undefined {
    const snapshot = this.#actor.getSnapshot();
    return snapshot.matches('running') ? snapshot.context.leavingAgent : undefined;
  }

  get isWorking(): boolean {
    return this.#actor.getSnapshot().matches('running');
  }

  get status(): ThreadStatus {
    return this.#live.status(this.#threadId, this.isWorking);
  }

  /** Whether nothing is left that only the actor knows: no turn, no harness, no message that waits and nobody who follows. */
  get isIdle(): boolean {
    const { context } = this.#actor.getSnapshot();
    return !this.isWorking && !context.harness && context.queue.length === 0 && this.#subscribers.size === 0;
  }

  /** Sends the messages, turns and tool calls so far, whether the agent is working, its reply so far and the messages that wait, then every new event. */
  subscribe(subscriber: Subscriber): void {
    this.#subscribers.add(subscriber);
    const { partialReply, queue } = this.#actor.getSnapshot().context;
    subscriber({
      type: 'subscribed',
      threadId: this.#threadId,
      ...this.#live.history(this.#threadId),
      isWorking: this.isWorking,
      partialReply: partialReply.trim() === '' ? null : partialReply,
      queuedMessages: [...queue]
    });
    if (this.#live.markSeen(this.#threadId)) {
      this.#statusChanges.emit();
    }
  }

  unsubscribe(subscriber: Subscriber): void {
    this.#subscribers.delete(subscriber);
    this.#idle.emit();
  }

  /**
   * Passes a message to the agent, or keeps it until the turn the agent is on has ended. `choice` is the agent the thread is to be
   * with: taken with its first message, and the message refused after if it names another. Throws `ConflictError`, which says why,
   * when it refuses the message. `commandId` goes with the message wherever it is told: a client knows its own by it.
   */
  send(content: string, { commandId = crypto.randomUUID(), ...choice }: SendOptions = {}): void {
    if (this.#live.choose(this.#threadId, choice, this.#runtime.harnesses)) {
      this.#statusChanges.emit();
    }
    this.#actor.send({ type: 'send', content, commandId });
  }

  /** Stops the turn the agent is on, if it still is; its `turn_ended` says so to everyone. */
  stop(): Promise<void> {
    this.#actor.send({ type: 'stop' });
    return Promise.resolve();
  }

  /** Has the next message start a session of its own, as the thread is with another agent by now. A turn under way ends first. */
  startAnew(): void {
    this.#actor.send({ type: 'agent_replaced' });
  }

  /** Tells whoever follows the thread that it was deleted, then ends its session. */
  closeAsDeleted(): void {
    this.#actor.send({ type: 'thread_deleted' });
    this.#subscribers.clear();
  }

  /** Ends the agent's session, mid-turn if need be, and keeps what was said. */
  close(): void {
    this.#actor.send({ type: 'close' });
    this.#subscribers.clear();
  }

  #run(): ActorRefFrom<ThreadMachine> {
    const actor = createActor(this.#machine, { input: { threadId: this.#threadId } });
    this.#statusChangesTold = 0;
    this.#hadHarness = false;
    actor.subscribe({
      next: (snapshot) => {
        this.#observe(snapshot);
      },
      error: (err) => {
        this.#recover(err);
      }
    });
    actor.start();
    return actor;
  }

  /** Says what a step of the machine changed, now that it is done. */
  #observe({ context }: SnapshotFrom<ThreadMachine>): void {
    if (context.statusChanges !== this.#statusChangesTold) {
      this.#statusChangesTold = context.statusChanges;
      this.#statusChanges.emit();
    }
    const hasHarness = context.harness !== undefined;
    if (this.#hadHarness && !hasHarness) {
      this.#idle.emit();
    }
    this.#hadHarness = hasHarness;
  }

  /** The machine failed on something it did, such as a save: the clients are told, and the next message starts afresh. */
  #recover(err: unknown): void {
    logger.error({ err, threadId: this.#threadId }, 'live thread failed');
    this.#tell({
      type: 'agent_failed',
      threadId: this.#threadId,
      message: 'The agent stopped unexpectedly. Your next message starts it again.'
    });
    this.#actor = this.#run();
    this.#statusChanges.emit();
  }

  #tell(event: ServerEvent): void {
    for (const subscriber of this.#subscribers) {
      subscriber(event);
    }
  }
}
