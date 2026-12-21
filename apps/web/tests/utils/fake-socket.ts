import { vi } from 'vitest';

import type { ClientCommand, ServerEvent } from '@cortex/protocol';

/** A WebSocket without a server: it records the commands it was sent, and the test opens it, drops it and says what comes in. */
export class FakeSocket {
  /** Those the app opened, in order, since the last `stubSocket`. */
  static opened: FakeSocket[] = [];

  readonly commands: ClientCommand[] = [];
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor() {
    FakeSocket.opened.push(this);
  }

  /** The commands without their ids, which the app makes anew for each: for a test that says which commands were sent. */
  get sent(): Omit<ClientCommand, 'commandId'>[] {
    return this.commands.map(({ commandId: _commandId, ...command }) => command);
  }

  send(data: string): void {
    this.commands.push(JSON.parse(data) as ClientCommand);
  }

  close(): void {
    this.readyState = 3;
  }

  /** The server accepts the connection, and says so. */
  accept(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
    this.receive({ type: 'connected' });
  }

  receive(event: ServerEvent): void {
    this.receiveRaw(JSON.stringify(event));
  }

  receiveRaw(data: string): void {
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  /** The connection is lost, and the time until the client tries again has passed. */
  dropUntilRetry(): void {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    this.readyState = 3;
    this.onclose?.(new CloseEvent('close'));
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  }
}

/** Every WebSocket the app opens from here on, in order. `vi.unstubAllGlobals` gives the real ones back. */
export function stubSocket(): FakeSocket[] {
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  return FakeSocket.opened;
}
