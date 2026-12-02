import { describe, expect, it } from 'vitest';
import type { ChatItem } from './agents';
import type { AgentResult, ProtocolVersion } from './api/types';
import { chatLines } from './chat';

let n = 0;

function item(raw: unknown, protocolVersion: ProtocolVersion = '1.0', binding = 'JSONRPC'): ChatItem {
  const result: AgentResult = { payload: { protocolVersion, raw, validation: { findings: [] } }, call: { latencyMs: 1, error: null } };
  return { id: `i${++n}`, type: 'result', result, binding, time: 0 };
}

const user: ChatItem = { id: 'u', type: 'user', text: 'more', attachments: [], stream: true, time: 0 };

const chunk = (artifactId: string, text: string, extra: Record<string, unknown> = {}, taskId = 't') =>
  item({ artifactUpdate: { taskId, contextId: 'c', artifact: { artifactId, parts: [{ text }] }, ...extra } });

describe('chatLines', () => {
  it('shows the chunks of an artifact as one, where the first arrived, and joins text split between them', () => {
    const status = item({ statusUpdate: { taskId: 't', contextId: 'c', status: { state: 'TASK_STATE_WORKING' } } });
    const chunks = [chunk('a', 'Hel'), chunk('a', 'lo', { append: true }), chunk('a', ' there', { append: true, lastChunk: true })];
    const lines = chatLines([chunks[0]!, status, chunks[1]!, chunks[2]!]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({ type: 'artifact', id: chunks[0]!.id, artifactId: 'a', name: undefined, taskId: 't', parts: [{ kind: 'text', text: 'Hello there' }], chunks, complete: true });
    expect(lines[1]).toBe(status);
  });

  it('keeps artifacts sent in one chunk, and chunks of other artifacts and tasks, as they are', () => {
    const chat = [chunk('a', 'x'), chunk('b', 'y', { append: true }), chunk('a', 'z', { append: true }, 'other'), item({ artifactUpdate: { taskId: 't', append: true, artifact: { parts: [{ text: 'no id' }] } } })];
    expect(chatLines(chat)).toEqual(chat);
  });

  it('starts a new artifact after the last chunk, for a chunk without append, and after the user\'s next message', () => {
    expect(chatLines([chunk('a', 'x', { lastChunk: true }), chunk('a', 'y', { append: true })])).toHaveLength(2);
    expect(chatLines([chunk('a', 'x'), chunk('a', 'y')])).toHaveLength(2);
    const chat = [chunk('a', 'x'), user, chunk('a', 'y', { append: true })];
    expect(chatLines(chat)).toEqual(chat);
  });

  it('keeps the name the first chunk gave, or takes a later one', () => {
    const named = (name: string | undefined, append: boolean) => item({ artifactUpdate: { taskId: 't', append, artifact: { artifactId: 'a', name, parts: [{ text: '.' }] } } });
    expect(chatLines([named('first', false), named('second', true)])[0]).toMatchObject({ name: 'first' });
    expect(chatLines([named(undefined, false), named('later', true)])[0]).toMatchObject({ name: 'later' });
  });

  it('keeps parts of other kinds as they are, and doesn\'t join text of different media types', () => {
    const more = item({ artifactUpdate: { taskId: 't', append: true, artifact: { artifactId: 'a', parts: [{ url: 'https://x/f' }, { text: '!' }] } } });
    expect(chatLines([chunk('a', 'see'), more])[0]).toMatchObject({ parts: [{ kind: 'text', text: 'see' }, { kind: 'file', url: 'https://x/f' }, { kind: 'text', text: '!' }] });
    const markdown = item({ artifactUpdate: { taskId: 't', append: true, artifact: { artifactId: 'a', parts: [{ text: '*b*', mediaType: 'text/markdown' }] } } });
    expect(chatLines([chunk('a', 'plain'), markdown])[0]).toMatchObject({ parts: [{ text: 'plain' }, { text: '*b*' }] });
  });

  it('keeps the artifact open across an error, and the index of each part as chunks arrive', () => {
    const error: ChatItem = { id: 'e', type: 'result', binding: 'JSONRPC', time: 0, result: { call: { latencyMs: 1, error: { message: 'Reset.' } } } };
    const form = item({ artifactUpdate: { taskId: 't', append: true, artifact: { artifactId: 'a', parts: [{ data: { k: 1 } }] } } });
    const two = chatLines([chunk('a', 'x'), error, form]);
    expect(two[1]).toBe(error);
    expect(two[0]).toMatchObject({ parts: [{ kind: 'text' }, { kind: 'data' }] });
    expect(chatLines([chunk('a', 'x'), error, form, chunk('a', 'y', { append: true })])[0]).toMatchObject({ parts: [{ kind: 'text' }, { kind: 'data' }, { kind: 'text', text: 'y' }] });
  });

  it('reads chunks of every version and binding', () => {
    const v03 = (text: string, append: boolean, lastChunk?: boolean) =>
      item({ kind: 'artifact-update', taskId: 't', contextId: 'c', append, lastChunk, artifact: { artifactId: 'a', parts: [{ kind: 'text', text }] } }, '0.3');
    expect(chatLines([v03('a', false), v03('b', true, true)])[0]).toMatchObject({ parts: [{ text: 'ab' }], complete: true });
    const proto = (text: string, extra: Record<string, unknown>) =>
      item({ artifact_update: { task_id: 't', context_id: 'c', artifact: { artifact_id: 'a', parts: [{ text }] }, ...extra } }, '0.3', 'GRPC');
    expect(chatLines([proto('a', {}), proto('b', { append: true, last_chunk: true })])[0]).toMatchObject({ parts: [{ text: 'ab' }], complete: true });
  });
});
