import { z } from 'zod';

export const AspectRatioSchema = z.enum(['16:9', '9:16', '1:1']);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const ExportFormatSchema = z.enum(['mp4', 'webm', 'mov', 'gif', 'png-sequence']);
export type ExportFormat = z.infer<typeof ExportFormatSchema>;

export const ProjectModeSchema = z.enum(['create', 'edit']);
export type ProjectMode = z.infer<typeof ProjectModeSchema>;

export const EffortHintSchema = z.enum(['low', 'medium', 'high', 'max']);
export type EffortHint = z.infer<typeof EffortHintSchema>;

export const OverlaySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['text', 'badge', 'caption', 'shape', 'media']),
  text: z.string().optional(),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().optional(),
  height: z.number().optional(),
  startMs: z.number().nonnegative().default(0),
  endMs: z.number().nonnegative().optional(),
  style: z.record(z.string(), z.union([z.string(), z.number()])).default({})
});
export type Overlay = z.infer<typeof OverlaySchema>;

export const SceneSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  title: z.string().default('Scene'),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  kind: z.enum(['title', 'kinetic', 'split', 'demo', 'chart', 'caption', 'custom']).default('custom'),
  /** Compact HTML/CSS/SVG markup rendered inside the composition scene container */
  html: z.string().default(''),
  css: z.string().default(''),
  notes: z.string().optional(),
  overlays: z.array(OverlaySchema).default([])
});
export type Scene = z.infer<typeof SceneSchema>;

export const MediaAssetSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().nonnegative(),
  role: z.enum(['source', 'reference', 'music', 'voice', 'logo']),
  durationMs: z.number().nonnegative().optional(),
  createdAt: z.string()
});
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const VoiceChunkSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  sceneId: z.string().optional(),
  text: z.string().optional(),
  audioFile: z.string().min(1),
  durationMs: z.number().nonnegative(),
  voiceLabel: z.string().optional(),
  suppliedBy: z.string().default('agent'),
  createdAt: z.string()
});
export type VoiceChunk = z.infer<typeof VoiceChunkSchema>;

export const ProjectVersionSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  label: z.string().min(1),
  summary: z.string().default(''),
  snapshotJson: z.string(),
  createdAt: z.string()
});
export type ProjectVersion = z.infer<typeof ProjectVersionSchema>;

export const ProjectSchema = z.object({
  id: z.string().min(1),
  mode: ProjectModeSchema.default('create'),
  title: z.string().min(1),
  prompt: z.string().default(''),
  aspectRatio: AspectRatioSchema.default('16:9'),
  fps: z.number().int().min(12).max(60).default(30),
  targetDurationMs: z.number().int().min(1000).max(95000).default(15000),
  exportFormat: ExportFormatSchema.default('mp4'),
  styleId: z.string().default('warm-porcelain-espresso'),
  customStyleJson: z.string().optional(),
  effortHint: EffortHintSchema.default('medium'),
  connectedFolders: z.array(z.string()).default([]),
  outputDir: z.string().optional(),
  scenes: z.array(SceneSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreatedVideoSchema = z.object({
  jobId: z.string().min(1),
  projectId: z.string().min(1),
  filename: z.string(),
  outputPath: z.string(),
  outputDir: z.string(),
  format: ExportFormatSchema.default('mp4'),
  sizeBytes: z.number().nonnegative().default(0),
  existsOnDisk: z.boolean().default(true),
  status: z.enum(['queued', 'running', 'done', 'error']),
  progress: z.number().min(0).max(100).default(0),
  error: z.string().optional(),
  createdAt: z.string()
});
export type CreatedVideo = z.infer<typeof CreatedVideoSchema>;

export const UserNoteSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  text: z.string().min(1),
  startMs: z.number().nonnegative().optional(),
  endMs: z.number().nonnegative().optional(),
  acknowledged: z.boolean().default(false),
  createdAt: z.string()
});
export type UserNote = z.infer<typeof UserNoteSchema>;

export const ActivityKindSchema = z.enum([
  'thought',
  'code',
  'action',
  'note',
  'error',
  'system',
  'render'
]);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;

export const ActivityEntrySchema = z.object({
  id: z.string().min(1),
  projectId: z.string().optional(),
  actor: z.enum(['agent', 'user', 'system']),
  agentId: z.string().optional(),
  kind: ActivityKindSchema,
  title: z.string(),
  detail: z.string().default(''),
  code: z.string().optional(),
  language: z.string().optional(),
  resetInfo: z.string().optional(),
  createdAt: z.string()
});
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;

export const JobSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  kind: z.enum(['render', 'test-render']),
  format: ExportFormatSchema.default('mp4'),
  status: z.enum(['queued', 'running', 'done', 'error']),
  progress: z.number().min(0).max(100).default(0),
  outputPath: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type Job = z.infer<typeof JobSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string(),
  group: z.enum(['RENDER', 'AGENT', 'VIEWER', 'STORAGE']),
  label: z.string(),
  status: z.enum(['pass', 'warn', 'fail']),
  blocking: z.boolean(),
  autoFixable: z.boolean().default(false),
  fixCommand: z.string().optional(),
  userAction: z.string().optional(),
  helpUrl: z.string().optional(),
  detail: z.string()
});
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const SseEventSchema = z.object({
  actor: z.enum(['agent', 'user', 'system']),
  agentId: z.string().optional(),
  action: z.string(),
  target: z.string().optional(),
  payload: z.unknown(),
  timestamp: z.string()
});
export type SseEvent = z.infer<typeof SseEventSchema>;

export const AgentSessionInfoSchema = z.object({
  connected: z.boolean(),
  agentName: z.string().optional(),
  modelName: z.string().optional(),
  supportsTts: z.boolean().optional(),
  lastSeenAt: z.string().optional(),
  paused: z.boolean().default(false),
  takenOverByUser: z.boolean().default(false)
});
export type AgentSessionInfo = z.infer<typeof AgentSessionInfoSchema>;

export const DimensionsByAspect: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 }
};
