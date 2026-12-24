import { randomUUID } from 'node:crypto';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import { type Answer, type Asked, answerTo } from './model-script.ts';

/** The parts of a request to Anthropic's Messages API that are read here. */
interface ClaudeRequest {
  readonly model: string;
  readonly output_config?: { readonly effort?: string };
  readonly tools?: readonly { readonly name: string }[];
  readonly messages: readonly { readonly role: string; readonly content: string | readonly { type: string; text?: string }[] }[];
}

/** The same for OpenAI's Responses API. */
interface CodexRequest {
  readonly model: string;
  readonly reasoning?: { readonly effort?: string };
  readonly input: readonly { type: string; role?: string; content?: readonly { text?: string }[] }[];
}

type Send = (type: string, data: object) => void;

const USAGE = { input_tokens: 100, output_tokens: 5 };

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Writes the pieces of a text, until whoever asked has gone, as when its turn is stopped. */
async function write(res: ServerResponse, { pieces, pauseMs }: Extract<Answer, { type: 'text' }>, piece: (text: string) => void) {
  for (const text of pieces) {
    if (res.destroyed) {
      return;
    }
    piece(text);
    await sleep(pauseMs);
  }
}

/**
 * The skills a request tells the model of, by name, from all it says. Claude's SDK lists them where it says which are there for its
 * `Skill` tool, each named for the folder it comes from too; the server lists Codex's under a heading of its own, in its instructions.
 * The last list counts: a session that continues another has what the one before was told too.
 */
function skillsIn(text: string): string[] {
  const lists = [...text.matchAll(/(?:skills are available for use with the Skill tool:|## Skills\n[^\n]*)\n+((?:- .*\n?)*)/g)];
  const [, list = ''] = lists.at(-1) ?? [];
  return [...list.matchAll(/^- (?:[\w-]+:)?([a-z0-9-]+): /gm)].map(([, name = '']) => name);
}

/**
 * The skills a request gives the model to follow, by name, as a message called them: Claude's SDK says the command it ran for one,
 * named for the folder the skill comes from too, and Codex puts what the skill says in tags, with its name.
 */
function calledIn(text: string): string[] {
  const calls = text.matchAll(/<command-name>\/(?:[\w-]+:)?([a-z0-9-]+)<\/command-name>|<skill>\s*<name>([a-z0-9-]+)<\/name>/g);
  return [...new Set([...calls].map(([, ofClaude, ofCodex]) => ofClaude ?? ofCodex ?? ''))];
}

/** What was said and done in a thread so far, as either API gives it: what the user wrote, and that a command ran. */
type Step = { readonly type: 'said'; readonly text: string } | { readonly type: 'ran' };

/** The answer of the model that was asked, with the effort it was asked for, to what the user said last, or to the end of the command it had the agent run. */
function answerToSteps(steps: readonly Step[], asked: Asked): Answer {
  const messages = steps.flatMap((step) => (step.type === 'said' ? [step.text] : []));
  const lastSaid = steps.findLastIndex(({ type }) => type === 'said');
  return answerTo(messages, lastSaid < steps.length - 1, asked);
}

/**
 * Without what the Agent SDK adds to what the user said, which is in tags of its own. A message that called a skill comes as the
 * command the SDK ran for it, which is read as what was typed, and what the skill says after it, which the user did not say.
 */
function claudeSteps({ messages }: ClaudeRequest): Step[] {
  return messages
    .filter(({ role }) => role === 'user')
    .flatMap(({ content }) => (typeof content === 'string' ? [{ type: 'text', text: content }] : content))
    .flatMap(({ type, text = '' }): Step[] => {
      const [, command, asked = ''] = /<command-name>(\S+)<\/command-name>\s*<command-args>(.*)<\/command-args>/s.exec(text) ?? [];
      const typed = command === undefined ? text : `${command} ${asked}`;
      const said = typed.replaceAll(/<system-reminder>.*?<\/system-reminder>/gs, '').trim();
      if (type === 'tool_result') {
        return [{ type: 'ran' }];
      }
      return said === '' || said.startsWith('Base directory for this skill:') ? [] : [{ type: 'said', text: said }];
    });
}

/**
 * The MCP servers a request offers the tools of, by name: those of the tools it defines, and what it says has come or gone since.
 * Claude's SDK goes on defining a tool that is gone, and says that it is; Codex only says what there is, with a `-` of a name
 * written as a `_`.
 */
function serversIn(defined: readonly string[], text: string): string[] {
  const lists = text.matchAll(
    /(no longer available|Removed deferred|became available|Added deferred|Deferred) ?.*:\n((?:(?:- |mcp__).*\n?)*)/g
  );
  const servers = new Set<string>();
  for (const [, change, list = ''] of [['', '', defined.join('\n')], ...lists]) {
    for (const [, name = ''] of list.matchAll(/^(?:- )?mcp__(.+?)(?:__\w+)?$/gm)) {
      const server = name.replaceAll('_', '-');
      if (change === 'no longer available' || change === 'Removed deferred') {
        servers.delete(server);
      } else {
        servers.add(server);
      }
    }
  }
  return [...servers].sort();
}

async function answerClaude(request: ClaudeRequest, res: ServerResponse, send: Send): Promise<void> {
  const textOf = ({ content }: ClaudeRequest['messages'][number]): string =>
    typeof content === 'string' ? content : content.map(({ text = '' }) => text).join('\n');
  const all = request.messages.map(textOf).join('\n');
  // What a message called is in what came since the last reply: what earlier ones called is still above it.
  const sinceReply = request.messages.slice(request.messages.findLastIndex(({ role }) => role === 'assistant') + 1);
  // Without its `Skill` tool, a model has no skill: what an earlier session of the thread was told is still in what was said.
  const skills = request.tools?.some(({ name }) => name === 'Skill') === true ? skillsIn(all) : [];
  const called = calledIn(sinceReply.map(textOf).join('\n'));
  const servers = serversIn(request.tools?.map(({ name }) => name) ?? [], all);
  const asked = { model: request.model, effort: request.output_config?.effort, skills, called, servers };
  const answer = answerToSteps(claudeSteps(request), asked);
  // The SDK takes two with the same id for parts of one message.
  const message = {
    id: `msg_${randomUUID()}`,
    type: 'message',
    role: 'assistant',
    model: request.model,
    content: [],
    stop_reason: null,
    usage: USAGE
  };
  send('message_start', { message });
  if (answer.type === 'text') {
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    await write(res, answer, (text) => {
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    });
  } else {
    const [name, input] =
      answer.type === 'call'
        ? [`mcp__${answer.server}__${answer.tool}`, { text: 'hello' }]
        : ['Bash', { command: answer.command, description: 'Run the command', run_in_background: answer.isLeftRunning }];
    send('content_block_start', {
      index: 0,
      content_block: { type: 'tool_use', id: `toolu_${randomUUID()}`, name, input: {} }
    });
    send('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } });
  }
  send('content_block_stop', { index: 0 });
  send('message_delta', { delta: { stop_reason: answer.type === 'text' ? 'end_turn' : 'tool_use' }, usage: USAGE });
  send('message_stop', {});
}

/** Without what Codex says in the user's name, which is in tags. */
function codexSteps({ input }: CodexRequest): Step[] {
  return input.flatMap(({ type, role, content = [] }): Step[] => {
    if (type === 'custom_tool_call_output') {
      return [{ type: 'ran' }];
    }
    const text = content.map((part) => part.text ?? '').join('');
    return type === 'message' && role === 'user' && !text.startsWith('<') ? [{ type: 'said', text }] : [];
  });
}

async function answerCodex(request: CodexRequest, res: ServerResponse, send: Send): Promise<void> {
  const textOf = ({ content = [] }: CodexRequest['input'][number]): string => content.map(({ text = '' }) => text).join('\n');
  const all = request.input.map(textOf).join('\n');
  // What a message called is in what came since the last reply: what earlier ones called is still above it.
  const sinceReply = request.input.slice(request.input.findLastIndex(({ role }) => role === 'assistant') + 1);
  const called = calledIn(sinceReply.map(textOf).join('\n'));
  const servers = serversIn([], all);
  const asked = { model: request.model, effort: request.reasoning?.effort, skills: skillsIn(all), called, servers };
  const answer = answerToSteps(codexSteps(request), asked);
  const id = randomUUID();
  send('response.created', { response: { id: `resp_${id}` } });
  if (answer.type === 'text') {
    const item = { type: 'message', role: 'assistant', id: `msg_${id}` };
    send('response.output_item.added', { item: { ...item, content: [] } });
    await write(res, answer, (delta) => {
      send('response.output_text.delta', { item_id: item.id, delta });
    });
    send('response.output_item.done', { item: { ...item, content: [{ type: 'output_text', text: answer.pieces.join('') }] } });
  } else {
    // Codex gives its model one tool, which runs JavaScript that calls the others. It waits for a command as long as it is told to.
    const call =
      answer.type === 'call'
        ? `mcp__${answer.server.replaceAll('-', '_')}__${answer.tool}({"text":"hello"})`
        : `exec_command(${JSON.stringify({ cmd: answer.command, yield_time_ms: answer.isLeftRunning ? 250 : 30_000 })})`;
    const input = `text(await tools.${call});\n`;
    send('response.output_item.done', { item: { type: 'custom_tool_call', id: `ctc_${id}`, call_id: `call_${id}`, name: 'exec', input } });
  }
  send('response.completed', { response: { id: `resp_${id}`, usage: { ...USAGE, total_tokens: 105 } } });
}

async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  const isClaude = pathname === '/v1/messages';
  if (req.method !== 'POST' || (!isClaude && pathname !== '/v1/responses')) {
    res.writeHead(404).end('{}');
    return;
  }
  const request = await readJson(req);
  const send: Send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  await (isClaude ? answerClaude(request as ClaudeRequest, res, send) : answerCodex(request as CodexRequest, res, send));
  res.end();
}

/** Stands in for Anthropic's and OpenAI's APIs, so that the real agents run with no key, no cost and the same answers each time. */
export async function startFakeModels(): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => {
    answer(req, res).catch((err: unknown) => {
      res.destroy(err instanceof Error ? err : undefined);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => {
      server.close();
      server.closeAllConnections();
    }
  };
}
