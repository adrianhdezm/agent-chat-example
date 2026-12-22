import { describe, expect, it } from 'vitest';
import {
  type ActorRefFrom,
  type AnyActorRef,
  type AnyEventObject,
  SimulatedClock,
  assign,
  createActor,
  emit,
  enqueueActions,
  fromCallback,
  raise,
  sendParent,
  sendTo,
  setup,
  stopChild
} from 'xstate';

/** What a parent that keeps a reference to one child holds. */
interface WithChild {
  child: AnyActorRef | undefined;
}

const withChild = { context: {} as WithChild };

/** A child that does nothing until it is told to, and a way to make it send to its parent. */
function remoteChild() {
  const remote: { sendBack: (event: AnyEventObject) => void } = { sendBack: () => undefined };
  const child = fromCallback(({ sendBack }) => {
    remote.sendBack = sendBack;
  });
  return { child, remote };
}

/** A child that ends when it is sent `finish`. */
const finishing = setup({}).createMachine({
  initial: 'running',
  states: { running: { on: { finish: 'done' } }, done: { type: 'final' } }
});

/** A child that throws when it is sent `boom`. */
const throwing = setup({}).createMachine({
  on: {
    boom: {
      actions: () => {
        throw new Error('boom');
      }
    }
  }
});

/** Starts an actor with an observer for its error, which XState would otherwise throw where nothing can catch it. */
function started<T extends AnyActorRef>(actor: T): { actor: T; errors: unknown[] } {
  const errors: unknown[] = [];
  actor.subscribe({ error: (err) => errors.push(err) });
  actor.start();
  return { actor, errors };
}

/**
 * What the thread machines rely on XState to do, pinned so that an upgrade that changes any of it fails here and not in a thread. Two
 * of these are not what one would guess: a finished child stays with its parent, and sending to the id of a child that is not there
 * stops the sender.
 */
describe('xstate', () => {
  describe('children', () => {
    it('delivers nothing from an invoked child once its parent has left the state that invoked it', () => {
      // Arrange
      const { child, remote } = remoteChild();
      const received: string[] = [];
      const machine = setup({ actors: { child } }).createMachine({
        initial: 'up',
        on: { '*': { actions: ({ event }) => received.push(event.type) } },
        states: { up: { invoke: { src: 'child' }, on: { leave: 'down' } }, down: {} }
      });
      const actor = createActor(machine).start();

      // Act
      remote.sendBack({ type: 'before' });
      actor.send({ type: 'leave' });
      remote.sendBack({ type: 'after' });

      // Assert
      expect(received).toEqual(['before']);
    });

    it('delivers nothing from a spawned child once it is stopped', () => {
      // Arrange
      const { child, remote } = remoteChild();
      const received: string[] = [];
      const machine = setup({ types: withChild, actors: { child } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('child', { id: 'child' }) }) },
          stop: { actions: [stopChild('child'), assign({ child: undefined })] },
          '*': { actions: ({ event }) => received.push(event.type) }
        }
      });
      const actor = createActor(machine).start();
      actor.send({ type: 'start' });

      // Act
      remote.sendBack({ type: 'before' });
      actor.send({ type: 'stop' });
      remote.sendBack({ type: 'after' });

      // Assert
      expect(received).toEqual(['before']);
    });

    it('tells a parent that a spawned child has ended, with the child’s id', () => {
      // Arrange
      const ended: AnyEventObject[] = [];
      const machine = setup({ types: withChild, actors: { finishing } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('finishing', { id: 'thread-1' }) }) },
          'xstate.done.actor.*': { actions: ({ event }) => ended.push(event) }
        }
      });
      const actor = createActor(machine).start();
      actor.send({ type: 'start' });

      // Act
      actor.getSnapshot().context.child?.send({ type: 'finish' });

      // Assert
      expect(ended).toMatchObject([{ type: 'xstate.done.actor.thread-1', actorId: 'thread-1' }]);
    });

    it('keeps a child that has ended, and its reference, until the parent removes them', () => {
      // Arrange
      const machine = setup({ types: withChild, actors: { finishing } }).createMachine({
        context: { child: undefined },
        on: { start: { actions: assign({ child: ({ spawn }) => spawn('finishing', { id: 'thread-1' }) }) } }
      });
      const actor = createActor(machine).start();
      actor.send({ type: 'start' });

      // Act
      actor.getSnapshot().context.child?.send({ type: 'finish' });

      // Assert
      expect(Object.keys(actor.getSnapshot().children)).toEqual(['thread-1']);
      expect(actor.getSnapshot().context.child).toBeDefined();
    });

    it('removes a child that has ended with stopChild and an assign', () => {
      // Arrange
      const machine = setup({ types: withChild, actors: { finishing } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('finishing', { id: 'thread-1' }) }) },
          'xstate.done.actor.*': { actions: [stopChild(({ event }) => String(event.actorId)), assign({ child: undefined })] }
        }
      });
      const { actor } = started(createActor(machine));
      actor.send({ type: 'start' });

      // Act
      actor.getSnapshot().context.child?.send({ type: 'finish' });

      // Assert
      expect(actor.getSnapshot().children).toEqual({});
      expect(actor.getSnapshot().context.child).toBeUndefined();
    });

    // `sendTo` takes no target that may be undefined, so a machine sends to a child it may not have through `enqueueActions`.
    it('gives a child spawned in a transition what is sent to it in that transition and in the next state’s entry', () => {
      // Arrange
      const received: string[] = [];
      const child = setup({ types: { events: {} as { type: 'hello'; from: string } } }).createMachine({
        on: { hello: { actions: ({ event }) => received.push(event.from) } }
      });
      const machine = setup({
        types: { context: {} as { child: ActorRefFrom<typeof child> | undefined } },
        actors: { child }
      }).createMachine({
        context: { child: undefined },
        initial: 'idle',
        states: {
          idle: {
            on: {
              go: {
                target: 'running',
                actions: [
                  assign({ child: ({ spawn }) => spawn('child', { id: 'harness' }) }),
                  enqueueActions(({ context, enqueue }) => {
                    if (context.child) {
                      enqueue.sendTo(context.child, { type: 'hello', from: 'transition' });
                    }
                  })
                ]
              }
            }
          },
          running: {
            entry: enqueueActions(({ context, enqueue }) => {
              if (context.child) {
                enqueue.sendTo(context.child, { type: 'hello', from: 'entry' });
              }
            })
          }
        }
      });

      // Act
      createActor(machine).start().send({ type: 'go' });

      // Assert
      expect(received).toEqual(['transition', 'entry']);
    });

    it('does nothing when it stops a child that is not there', () => {
      const machine = setup({}).createMachine({ on: { stop: { actions: stopChild('harness') } } });
      const { actor, errors } = started(createActor(machine));

      actor.send({ type: 'stop' });

      expect(actor.getSnapshot().status).toBe('active');
      expect(errors).toEqual([]);
    });
  });

  describe('sending', () => {
    it('stops the sender when it sends to the id of a child that is not there', () => {
      const machine = setup({}).createMachine({ on: { tell: { actions: sendTo('harness', { type: 'hello' }) } } });
      const { actor, errors } = started(createActor(machine));

      actor.send({ type: 'tell' });

      expect(actor.getSnapshot().status).toBe('error');
      expect(errors).toHaveLength(1);
    });

    it.each([
      ['has ended', 'finish'],
      ['was stopped', 'stop']
    ])('does nothing when it sends to a reference whose child %s', (_case, ending) => {
      // Arrange
      const machine = setup({ types: withChild, actors: { finishing } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('finishing', { id: 'harness' }) }) },
          finish: {
            actions: enqueueActions(({ context, enqueue }) => {
              if (context.child) {
                enqueue.sendTo(context.child, { type: 'finish' });
              }
            })
          },
          stop: { actions: stopChild('harness') },
          tell: {
            actions: enqueueActions(({ context, enqueue }) => {
              if (context.child) {
                enqueue.sendTo(context.child, { type: 'hello' });
              }
            })
          }
        }
      });
      const { actor, errors } = started(createActor(machine));
      actor.send({ type: 'start' });
      actor.send({ type: ending });

      // Act
      actor.send({ type: 'tell' });

      // Assert
      expect(actor.getSnapshot().status).toBe('active');
      expect(errors).toEqual([]);
    });

    it('handles an event sent to a top-level actor before send returns', () => {
      const machine = setup({ types: { context: {} as { count: number } } }).createMachine({
        context: { count: 0 },
        on: { add: { actions: assign({ count: ({ context }) => context.count + 1 }) } }
      });
      const actor = createActor(machine).start();

      actor.send({ type: 'add' });

      expect(actor.getSnapshot().context.count).toBe(1);
    });

    it('forwards what no state takes with a root wildcard, and lets a state’s own transition take the rest', () => {
      // Arrange
      const forwarded: string[] = [];
      const child = setup({ types: { events: {} as AnyEventObject } }).createMachine({
        initial: 'ready',
        on: { '*': { actions: sendParent(({ event }) => event) } },
        states: {
          ready: { on: { turn_started: { target: 'running', actions: sendParent({ type: 'turn_started_by_state' }) } } },
          running: {}
        }
      });
      const machine = setup({ actors: { child } }).createMachine({
        invoke: { id: 'harness', src: 'child' },
        on: { '*': { actions: ({ event }) => forwarded.push(event.type) } }
      });
      const harness = createActor(machine).start().getSnapshot().children.harness;

      // Act
      harness?.send({ type: 'turn_started' });
      harness?.send({ type: 'text_delta' });

      // Assert
      expect(forwarded).toEqual(['turn_started_by_state', 'text_delta']);
    });

    it('gives an emitted event to listeners by its name and by the wildcard', () => {
      // Arrange
      const heard: string[] = [];
      const machine = setup({ types: { emitted: {} as { type: 'threads_changed' } } }).createMachine({
        on: { change: { actions: emit({ type: 'threads_changed' }) } }
      });
      const actor = createActor(machine).start();
      actor.on('threads_changed', ({ type }) => heard.push(`by name: ${type}`));
      actor.on('*', ({ type }) => heard.push(`by wildcard: ${type}`));

      // Act
      actor.send({ type: 'change' });

      // Assert
      expect(heard).toEqual(['by name: threads_changed', 'by wildcard: threads_changed']);
    });
  });

  describe('errors', () => {
    it('stops an actor whose action throws, and tells its error observer', () => {
      const { actor, errors } = started(createActor(throwing));

      actor.send({ type: 'boom' });

      expect(actor.getSnapshot().status).toBe('error');
      expect(errors).toMatchObject([{ message: 'boom' }]);
    });

    it.each([
      ['does not handle it', false, 'error'],
      ['handles it', true, 'active']
    ])('stops a parent with its child’s error when the parent %s', (_case, isHandled, status) => {
      // Arrange
      const machine = setup({ types: withChild, actors: { throwing } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('throwing', { id: 'thread-1' }) }) },
          ...(isHandled ? { 'xstate.error.actor.*': { actions: stopChild(({ event }) => String(event.actorId)) } } : {})
        }
      });
      const { actor } = started(createActor(machine));
      actor.send({ type: 'start' });

      // Act
      actor.getSnapshot().context.child?.send({ type: 'boom' });

      // Assert
      expect(actor.getSnapshot().status).toBe(status);
    });

    it('turns a child’s error into an event of its own with raise', () => {
      // Arrange
      const handled: string[] = [];
      const machine = setup({ types: withChild, actors: { throwing } }).createMachine({
        context: { child: undefined },
        on: {
          start: { actions: assign({ child: ({ spawn }) => spawn('throwing', { id: 'harness' }) }) },
          'xstate.error.actor.harness': { actions: raise({ type: 'harness_failed' }) },
          harness_failed: { actions: ({ event }) => handled.push(event.type) }
        }
      });
      const { actor } = started(createActor(machine));
      actor.send({ type: 'start' });

      // Act
      actor.getSnapshot().context.child?.send({ type: 'boom' });

      // Assert
      expect(handled).toEqual(['harness_failed']);
      expect(actor.getSnapshot().status).toBe('active');
    });
  });

  describe('states', () => {
    it('restarts a delayed transition each time its state is entered, on the clock it is given', () => {
      // Arrange
      const machine = setup({ delays: { IDLE_SESSION: 30 * 60_000 } }).createMachine({
        initial: 'ready',
        states: {
          ready: { after: { IDLE_SESSION: 'stopped' }, on: { prompt: 'running' } },
          running: { on: { turn_ended: 'ready' } },
          stopped: { type: 'final' }
        }
      });
      const clock = new SimulatedClock();
      const actor = createActor(machine, { clock }).start();
      const stateAfter = (minutes: number) => {
        clock.increment(minutes * 60_000);
        return actor.getSnapshot().value;
      };

      // Act
      const beforeTheTurn = stateAfter(29);
      actor.send({ type: 'prompt' });
      const duringTheTurn = stateAfter(5);
      actor.send({ type: 'turn_ended' });
      const soonAfterTheTurn = stateAfter(29);
      const longAfterTheTurn = stateAfter(2);

      // Assert
      expect([beforeTheTurn, duringTheTurn, soonAfterTheTurn, longAfterTheTurn]).toEqual(['ready', 'running', 'ready', 'stopped']);
    });

    it('takes a transition that needs no event as soon as a change to its context allows it', () => {
      const machine = setup({
        types: { context: {} as { harness: string | undefined } },
        guards: { hasNothingLeft: ({ context }) => context.harness === undefined }
      }).createMachine({
        context: { harness: 'up' },
        initial: 'idle',
        states: {
          idle: {
            always: { guard: 'hasNothingLeft', target: 'done' },
            on: { harness_stopped: { actions: assign({ harness: undefined }) } }
          },
          done: {}
        }
      });
      const actor = createActor(machine).start();

      actor.send({ type: 'harness_stopped' });

      expect(actor.getSnapshot().value).toBe('done');
    });

    it('completes an actor that reaches a final state', () => {
      // Arrange
      const actor = createActor(finishing);
      let isComplete = false;
      actor.subscribe({ complete: () => (isComplete = true) });
      actor.start();

      // Act
      actor.send({ type: 'finish' });

      // Assert
      expect(isComplete).toBe(true);
    });
  });

  describe('context', () => {
    it('writes a context that holds a reference to a child as JSON, with the child’s id', () => {
      const child = setup({}).createMachine({});
      const machine = setup({ actors: { child } }).createMachine({
        context: ({ spawn }) => ({ harness: spawn('child', { id: 'harness' }), queue: ['hi'] })
      });
      const actor = createActor(machine).start();

      const written: unknown = JSON.parse(JSON.stringify(actor.getPersistedSnapshot()));

      expect(written).toMatchObject({ context: { harness: { id: 'harness' }, queue: ['hi'] } });
    });
  });
});
