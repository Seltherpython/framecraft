import crypto from 'node:crypto';
import type {
  ActivityEntry,
  AgentSessionInfo,
  Project,
  Scene,
  SseEvent,
  UserNote
} from '../shared/contracts.js';
import type { FramecraftDb } from './db.js';

export type SseListener = (event: SseEvent) => void;

interface UndoEntry {
  projectId: string;
  before: Project | null;
  after: Project | null;
}

export class CommandBus {
  private listeners = new Set<SseListener>();
  private viewerCount = 0;
  private undoStack: UndoEntry[] = [];
  private redoStack: UndoEntry[] = [];
  private session: AgentSessionInfo = {
    connected: false,
    paused: false,
    takenOverByUser: false
  };

  constructor(private db: FramecraftDb) {}

  subscribe(listener: SseListener): () => void {
    this.listeners.add(listener);
    this.viewerCount += 1;
    this.emit({
      actor: 'system',
      action: 'viewer_status',
      payload: { viewerConnected: this.viewerCount > 0, viewerCount: this.viewerCount }
    });
    return () => {
      this.listeners.delete(listener);
      this.viewerCount = Math.max(0, this.viewerCount - 1);
      this.emit({
        actor: 'system',
        action: 'viewer_status',
        payload: { viewerConnected: this.viewerCount > 0, viewerCount: this.viewerCount }
      });
    };
  }

  getViewerCount(): number {
    return this.viewerCount;
  }

  getAgentSession(): AgentSessionInfo {
    return { ...this.session };
  }

  markAgentActivity(info?: { agentName?: string; modelName?: string; supportsTts?: boolean }): void {
    const wasConnected = this.session.connected;
    this.session.connected = true;
    this.session.lastSeenAt = new Date().toISOString();
    if (info?.agentName) this.session.agentName = info.agentName;
    if (info?.modelName) this.session.modelName = info.modelName;
    if (typeof info?.supportsTts === 'boolean') this.session.supportsTts = info.supportsTts;
    if (!wasConnected || info?.agentName || info?.modelName) {
      this.emit({
        actor: 'system',
        action: 'agent_status',
        payload: this.getAgentSession()
      });
    }
  }

  clearAgentSession(agentName?: string): void {
    if (agentName && this.session.agentName && this.session.agentName !== agentName) {
      return;
    }
    this.session.connected = false;
    this.session.agentName = undefined;
    this.session.modelName = undefined;
    this.emit({
      actor: 'system',
      action: 'agent_status',
      payload: this.getAgentSession()
    });
  }

  setPaused(paused: boolean, actor: 'agent' | 'user' = 'user'): AgentSessionInfo {
    this.session.paused = paused;
    if (!paused) this.session.takenOverByUser = false;
    this.emit({
      actor,
      action: paused ? 'agent_paused' : 'agent_resumed',
      payload: this.getAgentSession()
    });
    return this.getAgentSession();
  }

  setTakeOver(takenOver: boolean): AgentSessionInfo {
    this.session.takenOverByUser = takenOver;
    this.session.paused = takenOver;
    this.emit({
      actor: 'user',
      action: takenOver ? 'user_take_over' : 'agent_resumed',
      payload: this.getAgentSession()
    });
    return this.getAgentSession();
  }

  emit(input: Omit<SseEvent, 'timestamp'>): SseEvent {
    const event: SseEvent = {
      ...input,
      timestamp: new Date().toISOString()
    };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken SSE client
      }
    }
    return event;
  }

  emitCursor(agentId: string, target: string, label: string): void {
    this.emit({
      actor: 'agent',
      agentId,
      action: 'cursor_move',
      target,
      payload: { target, label }
    });
  }

  recordActivity(entry: Omit<ActivityEntry, 'id' | 'createdAt'>): ActivityEntry {
    const full: ActivityEntry = {
      ...entry,
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString()
    };
    this.db.addActivity(full);
    this.emit({
      actor: full.actor,
      agentId: full.agentId,
      action: 'activity',
      payload: full
    });
    return full;
  }

  /**
   * Single mutation path for projects: persists to SQLite, records undo/redo,
   * optionally logs thinking/code to the dual-UI stream, and broadcasts SSE.
   */
  mutateProject(params: {
    projectId: string;
    actor: 'agent' | 'user' | 'system';
    agentId?: string;
    action: string;
    target?: string;
    thought?: string;
    codeSnippet?: string;
    codeLanguage?: string;
    mutate: (current: Project | null) => Project;
  }): Project {
    if (params.actor === 'agent' && this.session.takenOverByUser) {
      throw new Error('User has taken over editing. Wait for resume before mutating.');
    }

    const before = this.db.getProject(params.projectId);
    const after = params.mutate(before ? structuredClone(before) : null);
    after.updatedAt = new Date().toISOString();
    this.db.saveProject(after);

    this.undoStack.push({ projectId: params.projectId, before, after: structuredClone(after) });
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];

    if (params.thought || params.codeSnippet) {
      this.recordActivity({
        projectId: params.projectId,
        actor: params.actor,
        agentId: params.agentId,
        kind: params.codeSnippet ? 'code' : 'thought',
        title: params.action,
        detail: params.thought ?? '',
        code: params.codeSnippet,
        language: params.codeLanguage ?? 'html'
      });
    }

    this.emit({
      actor: params.actor,
      agentId: params.agentId,
      action: params.action,
      target: params.target,
      payload: { project: after }
    });

    return after;
  }

  undo(projectId: string): Project | null {
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      if (this.undoStack[i].projectId === projectId) {
        const [entry] = this.undoStack.splice(i, 1);
        this.redoStack.push(entry);
        if (entry.before) {
          this.db.saveProject(entry.before);
          this.emit({ actor: 'user', action: 'undo', payload: { project: entry.before } });
          return entry.before;
        }
        return null;
      }
    }
    return null;
  }

  redo(projectId: string): Project | null {
    for (let i = this.redoStack.length - 1; i >= 0; i--) {
      if (this.redoStack[i].projectId === projectId) {
        const [entry] = this.redoStack.splice(i, 1);
        this.undoStack.push(entry);
        if (entry.after) {
          this.db.saveProject(entry.after);
          this.emit({ actor: 'user', action: 'redo', payload: { project: entry.after } });
          return entry.after;
        }
        return null;
      }
    }
    return null;
  }

  addUserNote(projectId: string, text: string, startMs?: number, endMs?: number): UserNote {
    const note: UserNote = {
      id: `note_${crypto.randomUUID().slice(0, 8)}`,
      projectId,
      text,
      startMs,
      endMs,
      acknowledged: false,
      createdAt: new Date().toISOString()
    };
    this.db.addUserNote(note);
    this.recordActivity({
      projectId,
      actor: 'user',
      kind: 'note',
      title: startMs != null ? `Note (${(startMs / 1000).toFixed(1)}s–${((endMs ?? startMs) / 1000).toFixed(1)}s)` : 'Note for agent',
      detail: text
    });
    this.emit({
      actor: 'user',
      action: 'user_note',
      payload: { note }
    });
    return note;
  }

  /**
   * Returns unacknowledged notes for a project and marks them delivered so
   * agents receive user feedback automatically on every tool call without polling.
   */
  consumePendingNotes(projectId?: string): UserNote[] {
    if (!projectId) return [];
    const notes = this.db.listUserNotes(projectId, true);
    if (notes.length > 0) {
      this.db.acknowledgeNotes(notes.map((n) => n.id));
    }
    return notes;
  }

  snapshotVersion(project: Project, summary: string): void {
    const existing = this.db.listVersions(project.id);
    const label = `v${existing.length + 1}`;
    this.db.addVersion({
      id: `ver_${crypto.randomUUID().slice(0, 8)}`,
      projectId: project.id,
      label,
      summary,
      snapshotJson: JSON.stringify(project),
      createdAt: new Date().toISOString()
    });
  }

  reorderScenes(projectId: string, scenes: Scene[], actor: 'agent' | 'user', agentId?: string): Project {
    const normalized = scenes
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx }));
    return this.mutateProject({
      projectId,
      actor,
      agentId,
      action: 'upsert_scenes',
      target: 'timeline',
      mutate: (cur) => {
        if (!cur) throw new Error(`Project not found: ${projectId}`);
        return { ...cur, scenes: normalized };
      }
    });
  }
}
