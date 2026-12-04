import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getDataDir } from './config.js';
import type {
  ActivityEntry,
  Job,
  MediaAsset,
  Project,
  ProjectVersion,
  UserNote,
  VoiceChunk
} from '../shared/contracts.js';

export class FramecraftDb {
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolved = dbPath ?? path.join(getDataDir(), 'framecraft.db');
    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS versions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        label TEXT NOT NULL,
        summary TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        role TEXT NOT NULL,
        duration_ms INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS voice_chunks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        scene_id TEXT,
        text TEXT,
        audio_file TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        voice_label TEXT,
        supplied_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_notes (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        text TEXT NOT NULL,
        start_ms INTEGER,
        end_ms INTEGER,
        acknowledged INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        actor TEXT NOT NULL,
        agent_id TEXT,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL,
        code TEXT,
        language TEXT,
        reset_info TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        format TEXT NOT NULL,
        status TEXT NOT NULL,
        progress REAL NOT NULL DEFAULT 0,
        output_path TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Ensure projects table matches pure data_json schema without legacy NOT NULL constraints
    try {
      const cols = (this.db.prepare('PRAGMA table_info(projects)').all() as Array<{ name: string }>).map((c) => c.name);
      if (cols.includes('title') || !cols.includes('data_json')) {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS projects_v2 (
            id TEXT PRIMARY KEY,
            data_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
        `);
        const oldRows = this.db.prepare('SELECT * FROM projects').all() as any[];
        for (const row of oldRows) {
          const projectObj = row.data_json
            ? JSON.parse(row.data_json)
            : {
                id: row.id,
                title: row.title ?? 'Untitled',
                mode: row.mode ?? 'create',
                aspectRatio: row.aspect_ratio ?? '16:9',
                fps: 60,
                targetDurationMs: row.duration_ms ?? 0,
                styleId: 'editorial-dark',
                scenes: JSON.parse(row.scenes_json || '[]'),
                createdAt: row.created_at ?? new Date().toISOString(),
                updatedAt: row.updated_at ?? new Date().toISOString()
              };
          this.db
            .prepare(
              'INSERT OR REPLACE INTO projects_v2 (id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?)'
            )
            .run(projectObj.id, JSON.stringify(projectObj), projectObj.createdAt, projectObj.updatedAt);
        }
        this.db.exec(`
          DROP TABLE projects;
          ALTER TABLE projects_v2 RENAME TO projects;
        `);
      }
    } catch {
      // Ignore migration errors
    }
  }

  close(): void {
    this.db.close();
  }

  listProjects(): Project[] {
    const rows = this.db
      .prepare('SELECT data_json FROM projects ORDER BY updated_at DESC')
      .all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as Project);
  }

  getProject(id: string): Project | null {
    const row = this.db
      .prepare('SELECT data_json FROM projects WHERE id = ?')
      .get(id) as { data_json: string } | undefined;
    return row ? (JSON.parse(row.data_json) as Project) : null;
  }

  saveProject(project: Project): void {
    this.db
      .prepare(
        `INSERT INTO projects (id, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      )
      .run(project.id, JSON.stringify(project), project.createdAt, project.updatedAt);
  }

  deleteProject(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM versions WHERE project_id = ?').run(id);
    this.db.prepare('DELETE FROM media_assets WHERE project_id = ?').run(id);
    this.db.prepare('DELETE FROM voice_chunks WHERE project_id = ?').run(id);
    this.db.prepare('DELETE FROM user_notes WHERE project_id = ?').run(id);
    this.db.prepare('DELETE FROM activity_log WHERE project_id = ?').run(id);
  }

  addVersion(v: ProjectVersion): void {
    this.db
      .prepare(
        `INSERT INTO versions (id, project_id, label, summary, snapshot_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(v.id, v.projectId, v.label, v.summary, v.snapshotJson, v.createdAt);
  }

  listVersions(projectId: string): ProjectVersion[] {
    const rows = this.db
      .prepare(
        `SELECT id, project_id as projectId, label, summary, snapshot_json as snapshotJson, created_at as createdAt
         FROM versions WHERE project_id = ? ORDER BY created_at DESC`
      )
      .all(projectId) as unknown as ProjectVersion[];
    return rows;
  }

  addMediaAsset(asset: MediaAsset): void {
    this.db
      .prepare(
        `INSERT INTO media_assets (id, project_id, filename, mime_type, size_bytes, role, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        asset.id,
        asset.projectId,
        asset.filename,
        asset.mimeType,
        asset.sizeBytes,
        asset.role,
        asset.durationMs ?? null,
        asset.createdAt
      );
  }

  listMediaAssets(projectId: string): MediaAsset[] {
    const rows = this.db
      .prepare(
        `SELECT id, project_id as projectId, filename, mime_type as mimeType,
                size_bytes as sizeBytes, role, duration_ms as durationMs, created_at as createdAt
         FROM media_assets WHERE project_id = ? ORDER BY created_at DESC`
      )
      .all(projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.projectId),
      filename: String(r.filename),
      mimeType: String(r.mimeType),
      sizeBytes: Number(r.sizeBytes),
      role: r.role as MediaAsset['role'],
      durationMs: r.durationMs != null ? Number(r.durationMs) : undefined,
      createdAt: String(r.createdAt)
    }));
  }

  addVoiceChunk(chunk: VoiceChunk): void {
    this.db
      .prepare(
        `INSERT INTO voice_chunks (id, project_id, scene_id, text, audio_file, duration_ms, voice_label, supplied_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        chunk.id,
        chunk.projectId,
        chunk.sceneId ?? null,
        chunk.text ?? null,
        chunk.audioFile,
        chunk.durationMs,
        chunk.voiceLabel ?? null,
        chunk.suppliedBy,
        chunk.createdAt
      );
  }

  listVoiceChunks(projectId: string): VoiceChunk[] {
    const rows = this.db
      .prepare(
        `SELECT id, project_id as projectId, scene_id as sceneId, text, audio_file as audioFile,
                duration_ms as durationMs, voice_label as voiceLabel, supplied_by as suppliedBy, created_at as createdAt
         FROM voice_chunks WHERE project_id = ? ORDER BY created_at ASC`
      )
      .all(projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.projectId),
      sceneId: r.sceneId != null ? String(r.sceneId) : undefined,
      text: r.text != null ? String(r.text) : undefined,
      audioFile: String(r.audioFile),
      durationMs: Number(r.durationMs),
      voiceLabel: r.voiceLabel != null ? String(r.voiceLabel) : undefined,
      suppliedBy: String(r.suppliedBy),
      createdAt: String(r.createdAt)
    }));
  }

  clearVoiceChunks(projectId: string): void {
    this.db.prepare('DELETE FROM voice_chunks WHERE project_id = ?').run(projectId);
  }

  addUserNote(note: UserNote): void {
    this.db
      .prepare(
        `INSERT INTO user_notes (id, project_id, text, start_ms, end_ms, acknowledged, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        note.id,
        note.projectId,
        note.text,
        note.startMs ?? null,
        note.endMs ?? null,
        note.acknowledged ? 1 : 0,
        note.createdAt
      );
  }

  listUserNotes(projectId: string, onlyUnacknowledged = false): UserNote[] {
    const sql = onlyUnacknowledged
      ? `SELECT id, project_id as projectId, text, start_ms as startMs, end_ms as endMs, acknowledged, created_at as createdAt
         FROM user_notes WHERE project_id = ? AND acknowledged = 0 ORDER BY created_at ASC`
      : `SELECT id, project_id as projectId, text, start_ms as startMs, end_ms as endMs, acknowledged, created_at as createdAt
         FROM user_notes WHERE project_id = ? ORDER BY created_at ASC`;
    const rows = this.db.prepare(sql).all(projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.projectId),
      text: String(r.text),
      startMs: r.startMs != null ? Number(r.startMs) : undefined,
      endMs: r.endMs != null ? Number(r.endMs) : undefined,
      acknowledged: Number(r.acknowledged) === 1,
      createdAt: String(r.createdAt)
    }));
  }

  acknowledgeNotes(noteIds: string[]): void {
    const stmt = this.db.prepare('UPDATE user_notes SET acknowledged = 1 WHERE id = ?');
    for (const id of noteIds) {
      stmt.run(id);
    }
  }

  addActivity(entry: ActivityEntry): void {
    this.db
      .prepare(
        `INSERT INTO activity_log (id, project_id, actor, agent_id, kind, title, detail, code, language, reset_info, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.projectId ?? null,
        entry.actor,
        entry.agentId ?? null,
        entry.kind,
        entry.title,
        entry.detail,
        entry.code ?? null,
        entry.language ?? null,
        entry.resetInfo ?? null,
        entry.createdAt
      );
  }

  listActivity(projectId?: string, limit = 100): ActivityEntry[] {
    const rows = (
      projectId
        ? this.db
            .prepare(
              `SELECT id, project_id as projectId, actor, agent_id as agentId, kind, title, detail, code, language, reset_info as resetInfo, created_at as createdAt
               FROM activity_log WHERE project_id = ? OR project_id IS NULL ORDER BY created_at DESC LIMIT ?`
            )
            .all(projectId, limit)
        : this.db
            .prepare(
              `SELECT id, project_id as projectId, actor, agent_id as agentId, kind, title, detail, code, language, reset_info as resetInfo, created_at as createdAt
               FROM activity_log ORDER BY created_at DESC LIMIT ?`
            )
            .all(limit)
    ) as Array<Record<string, unknown>>;
    return rows.reverse().map((r) => ({
      id: String(r.id),
      projectId: r.projectId != null ? String(r.projectId) : undefined,
      actor: r.actor as ActivityEntry['actor'],
      agentId: r.agentId != null ? String(r.agentId) : undefined,
      kind: r.kind as ActivityEntry['kind'],
      title: String(r.title),
      detail: String(r.detail),
      code: r.code != null ? String(r.code) : undefined,
      language: r.language != null ? String(r.language) : undefined,
      resetInfo: r.resetInfo != null ? String(r.resetInfo) : undefined,
      createdAt: String(r.createdAt)
    }));
  }

  saveJob(job: Job): void {
    this.db
      .prepare(
        `INSERT INTO jobs (id, project_id, kind, format, status, progress, output_path, error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           progress = excluded.progress,
           output_path = excluded.output_path,
           error = excluded.error,
           updated_at = excluded.updated_at`
      )
      .run(
        job.id,
        job.projectId,
        job.kind,
        job.format,
        job.status,
        job.progress,
        job.outputPath ?? null,
        job.error ?? null,
        job.createdAt,
        job.updatedAt
      );
  }

  getJob(id: string): Job | null {
    const r = this.db
      .prepare(
        `SELECT id, project_id as projectId, kind, format, status, progress,
                output_path as outputPath, error, created_at as createdAt, updated_at as updatedAt
         FROM jobs WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      projectId: String(r.projectId),
      kind: r.kind as Job['kind'],
      format: r.format as Job['format'],
      status: r.status as Job['status'],
      progress: Number(r.progress),
      outputPath: r.outputPath != null ? String(r.outputPath) : undefined,
      error: r.error != null ? String(r.error) : undefined,
      createdAt: String(r.createdAt),
      updatedAt: String(r.updatedAt)
    };
  }

  listJobs(projectId: string): Job[] {
    const rows = this.db
      .prepare(
        `SELECT id, project_id as projectId, kind, format, status, progress,
                output_path as outputPath, error, created_at as createdAt, updated_at as updatedAt
         FROM jobs WHERE project_id = ? ORDER BY created_at DESC`
      )
      .all(projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.projectId),
      kind: r.kind as Job['kind'],
      format: r.format as Job['format'],
      status: r.status as Job['status'],
      progress: Number(r.progress),
      outputPath: r.outputPath != null ? String(r.outputPath) : undefined,
      error: r.error != null ? String(r.error) : undefined,
      createdAt: String(r.createdAt),
      updatedAt: String(r.updatedAt)
    }));
  }
}
