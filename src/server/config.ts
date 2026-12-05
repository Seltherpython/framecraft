import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const AppConfigSchema = z.object({
  port: z.number().int().min(1024).max(65535).default(4321),
  host: z.string().default('127.0.0.1'),
  localToken: z.string().min(16),
  tourCompleted: z.boolean().default(false),
  recentProjectIds: z.array(z.string()).default([]),
  defaultStyleId: z.string().default('warm-porcelain-espresso'),
  defaultAspectRatio: z.enum(['16:9', '9:16', '1:1']).default('16:9'),
  defaultOutputDir: z.string().optional()
});

export type AppConfig = z.infer<typeof AppConfigSchema>;

export function getDataDir(): string {
  const override = process.env.FRAMECRAFT_DATA_DIR;
  const dir = override ? path.resolve(override) : path.join(os.homedir(), '.framecraft');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getConfigPath(): string {
  return path.join(getDataDir(), 'config.json');
}

export function getMediaDir(projectId: string): string {
  const dir = path.join(getDataDir(), 'projects', projectId, 'media');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getExportsDir(projectId: string): string {
  const dir = path.join(getDataDir(), 'projects', projectId, 'exports');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Dedicated user-facing local folder for rendered MP4 videos.
 * Defaults to ~/FrameCraft/Videos (or FRAMECRAFT_VIDEOS_DIR if set).
 */
export function getDefaultVideosDir(customDir?: string): string {
  const raw = customDir?.trim() || process.env.FRAMECRAFT_VIDEOS_DIR || path.join(os.homedir(), 'FrameCraft', 'Videos');
  const resolved = raw.startsWith('~/') ? path.join(os.homedir(), raw.slice(2)) : path.resolve(raw);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function loadConfig(): AppConfig {
  const cfgPath = getConfigPath();
  if (fs.existsSync(cfgPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      const parsed = AppConfigSchema.safeParse(raw);
      if (parsed.success) return parsed.data;
    } catch {
      // Fall through to regenerate clean non-secret config
    }
  }
  const fresh: AppConfig = {
    port: 4321,
    host: '127.0.0.1',
    localToken: crypto.randomBytes(24).toString('hex'),
    tourCompleted: false,
    recentProjectIds: [],
    defaultStyleId: 'editorial-dark',
    defaultAspectRatio: '16:9'
  };
  saveConfig(fresh);
  return fresh;
}

export function saveConfig(cfg: AppConfig): void {
  const cfgPath = getConfigPath();
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}

export function getPublicConfig(cfg: AppConfig): Omit<AppConfig, 'localToken'> {
  const { localToken: _hidden, ...pub } = cfg;
  return pub;
}
