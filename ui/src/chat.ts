import { type EventView, type PartView, viewPayload } from './a2a/view';
import type { ChatItem } from './agents';

export type ResultItem = Extract<ChatItem, { type: 'result' }>;

export interface StreamedArtifact {
  type: 'artifact';
  id: string;
  artifactId: string;
  name?: string;
  taskId?: string;
  parts: PartView[];
  chunks: ResultItem[];
  complete: boolean;
}

export type ChatLine = ChatItem | StreamedArtifact;

const views = new WeakMap<ResultItem, EventView>();

function viewOf(item: ResultItem): EventView | undefined {
  const payload = item.result.payload;
  if (!payload) return undefined;
  let view = views.get(item);
  if (!view) {
    view = viewPayload(payload.raw, payload.protocolVersion, item.binding);
    views.set(item, view);
  }
  return view;
}

function appendParts(parts: PartView[], more: PartView[]): PartView[] {
  const last = parts.at(-1);
  const [first, ...rest] = more;
  if (last?.kind === 'text' && first?.kind === 'text' && last.mediaType === first.mediaType) {
    return [...parts.slice(0, -1), { ...last, text: (last.text ?? '') + (first.text ?? '') }, ...rest];
  }
  return [...parts, ...more];
}

export function chatLines(chat: ChatItem[]): ChatLine[] {
  const lines: ChatLine[] = [];
  const open = new Map<string, StreamedArtifact>();
  for (const item of chat) {
    if (item.type === 'user') open.clear();
    const view = item.type === 'result' ? viewOf(item) : undefined;
    const artifact = view?.kind === 'artifact-update' ? view.artifacts[0] : undefined;
    if (item.type !== 'result' || !view || !artifact?.id) {
      lines.push(item);
      continue;
    }
    const key = `${view.taskId ?? ''}\n${artifact.id}`;
    const previous = open.get(key);
    if (view.append && previous && !previous.complete) {
      previous.parts = appendParts(previous.parts, artifact.parts);
      previous.chunks.push(item);
      previous.name ??= artifact.name;
      previous.complete = view.lastChunk === true;
      continue;
    }
    const line: StreamedArtifact = {
      type: 'artifact',
      id: item.id,
      artifactId: artifact.id,
      name: artifact.name,
      taskId: view.taskId,
      parts: artifact.parts,
      chunks: [item],
      complete: view.lastChunk === true,
    };
    open.set(key, line);
    lines.push(line);
  }
  return lines.map((line) => (line.type === 'artifact' && line.chunks.length === 1 ? line.chunks[0]! : line));
}
