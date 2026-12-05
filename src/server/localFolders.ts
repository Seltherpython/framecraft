import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LocalDirEntry {
  name: string;
  path: string;
  kind: 'directory' | 'image' | 'video' | 'audio' | 'text' | 'font' | 'other';
  sizeBytes: number;
  ext: string;
  modifiedAt: string;
}

export interface FilesystemBrowseResult {
  currentPath: string;
  parentPath: string | null;
  directories: Array<{ name: string; path: string }>;
  fileCount: number;
  quickPaths: Array<{ label: string; path: string }>;
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac']);
const TEXT_EXTS = new Set([
  '.txt', '.md', '.json', '.csv', '.yaml', '.yml', '.xml', '.html', '.css',
  '.js', '.ts', '.tsx', '.jsx', '.svg', '.toml', '.ini', '.env'
]);
const FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', '.cache', '__pycache__']);

export function normalizeLocalPath(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed || trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/')) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function classifyExtension(ext: string): LocalDirEntry['kind'] {
  const lower = ext.toLowerCase();
  if (IMAGE_EXTS.has(lower)) return 'image';
  if (VIDEO_EXTS.has(lower)) return 'video';
  if (AUDIO_EXTS.has(lower)) return 'audio';
  if (TEXT_EXTS.has(lower)) return 'text';
  if (FONT_EXTS.has(lower)) return 'font';
  return 'other';
}

export function getMimeTypeForFile(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.avif': 'image/avif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf'
  };
  return map[ext] ?? 'application/octet-stream';
}

export function validateExistingDirectory(inputPath: string): string {
  const resolved = normalizeLocalPath(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Folder does not exist: ${resolved}`);
  }
  const st = fs.statSync(resolved);
  if (!st.isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`);
  }
  return fs.realpathSync(resolved);
}

export function ensureOutputDirectory(inputPath: string): string {
  const resolved = normalizeLocalPath(inputPath);
  fs.mkdirSync(resolved, { recursive: true });
  return fs.realpathSync(resolved);
}

/**
 * Used by the local UI Folder Picker so the user can easily browse & select folders.
 */
export function browseFilesystemDirectory(inputPath?: string): FilesystemBrowseResult {
  const home = os.homedir();
  const target = inputPath?.trim() ? normalizeLocalPath(inputPath) : home;
  const resolved = fs.existsSync(target) && fs.statSync(target).isDirectory() ? target : home;

  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const directories: Array<{ name: string; path: string }> = [];
  let fileCount = 0;

  for (const ent of entries) {
    if (ent.name.startsWith('.') && ent.name !== '.framecraft') continue;
    if (ent.isDirectory()) {
      directories.push({ name: ent.name, path: path.join(resolved, ent.name) });
    } else {
      fileCount += 1;
    }
  }

  directories.sort((a, b) => a.name.localeCompare(b.name));

  const parent = path.dirname(resolved);
  const parentPath = parent !== resolved ? parent : null;

  const quickCandidates = [
    { label: 'Home', path: home },
    { label: 'Desktop', path: path.join(home, 'Desktop') },
    { label: 'Documents', path: path.join(home, 'Documents') },
    { label: 'Downloads', path: path.join(home, 'Downloads') },
    { label: 'Pictures', path: path.join(home, 'Pictures') },
    { label: 'Videos', path: path.join(home, 'FrameCraft', 'Videos') }
  ].filter((q) => fs.existsSync(q.path));

  return {
    currentPath: resolved,
    parentPath,
    directories: directories.slice(0, 200),
    fileCount,
    quickPaths: quickCandidates
  };
}

/**
 * Security boundary: returns canonical target path if and only if it lies strictly
 * within one of the user's connected local folders.
 */
export function resolvePathInsideConnectedFolders(
  connectedFolders: string[],
  requestedPath: string
): string | null {
  if (!connectedFolders || connectedFolders.length === 0) return null;
  const rawTarget = normalizeLocalPath(requestedPath);
  if (!fs.existsSync(rawTarget)) return null;

  let canonicalTarget: string;
  try {
    canonicalTarget = fs.realpathSync(rawTarget);
  } catch {
    return null;
  }

  for (const folder of connectedFolders) {
    try {
      const canonicalRoot = fs.realpathSync(normalizeLocalPath(folder));
      if (
        canonicalTarget === canonicalRoot ||
        canonicalTarget.startsWith(canonicalRoot + path.sep)
      ) {
        return canonicalTarget;
      }
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * Lists files and subdirectories inside a connected folder (or subfolder thereof).
 */
export function browseConnectedFolder(
  connectedFolders: string[],
  folderPath?: string,
  maxEntries = 100
): { folder: string; entries: LocalDirEntry[]; truncated: boolean } {
  if (connectedFolders.length === 0) {
    throw new Error('No local folders are connected to this project.');
  }

  const target = folderPath?.trim()
    ? resolvePathInsideConnectedFolders(connectedFolders, folderPath)
    : resolvePathInsideConnectedFolders(connectedFolders, connectedFolders[0]!);

  if (!target) {
    throw new Error(
      `Access denied: "${folderPath ?? ''}" is outside the project's connected local folders.`
    );
  }

  const stat = fs.statSync(target);
  if (!stat.isDirectory()) {
    throw new Error(`Target is a file, not a directory: ${target}`);
  }

  const dirents = fs.readdirSync(target, { withFileTypes: true });
  const results: LocalDirEntry[] = [];

  for (const ent of dirents) {
    if (ent.name.startsWith('.')) continue;
    if (ent.isDirectory() && SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(target, ent.name);
    try {
      const st = fs.statSync(full);
      const ext = ent.isDirectory() ? '' : path.extname(ent.name).toLowerCase();
      results.push({
        name: ent.name,
        path: full,
        kind: ent.isDirectory() ? 'directory' : classifyExtension(ext),
        sizeBytes: ent.isDirectory() ? 0 : st.size,
        ext,
        modifiedAt: st.mtime.toISOString()
      });
    } catch {
      continue;
    }
  }

  results.sort((a, b) => {
    if (a.kind === 'directory' && b.kind !== 'directory') return -1;
    if (a.kind !== 'directory' && b.kind === 'directory') return 1;
    return a.name.localeCompare(b.name);
  });

  const truncated = results.length > maxEntries;
  return {
    folder: target,
    entries: results.slice(0, maxEntries),
    truncated
  };
}

/**
 * Reads a text file or returns metadata + preview URL for a binary media asset
 * strictly inside connected folders.
 */
export function readLocalFileInConnectedFolders(
  projectId: string,
  connectedFolders: string[],
  requestedPath: string,
  maxChars = 32000
): {
  path: string;
  name: string;
  kind: LocalDirEntry['kind'];
  mimeType: string;
  sizeBytes: number;
  assetUrl: string;
  content?: string;
  truncated?: boolean;
} {
  const canonical = resolvePathInsideConnectedFolders(connectedFolders, requestedPath);
  if (!canonical) {
    throw new Error(
      `Access denied: "${requestedPath}" is outside the project's connected local folders.`
    );
  }
  const st = fs.statSync(canonical);
  if (!st.isFile()) {
    throw new Error(`Path is not a regular file: ${canonical}`);
  }

  const ext = path.extname(canonical).toLowerCase();
  const kind = classifyExtension(ext);
  const mimeType = getMimeTypeForFile(canonical);
  const assetUrl = `/api/projects/${encodeURIComponent(projectId)}/local-asset?path=${encodeURIComponent(canonical)}`;

  if (kind === 'text' || ext === '.svg') {
    const raw = fs.readFileSync(canonical, 'utf8');
    const truncated = raw.length > maxChars;
    return {
      path: canonical,
      name: path.basename(canonical),
      kind,
      mimeType,
      sizeBytes: st.size,
      assetUrl,
      content: truncated ? raw.slice(0, maxChars) : raw,
      truncated
    };
  }

  return {
    path: canonical,
    name: path.basename(canonical),
    kind,
    mimeType,
    sizeBytes: st.size,
    assetUrl
  };
}

/**
 * Produces a concise inventory of all connected folders (top-level + 1 level deep)
 * to include in agent prompts and get_ui_state.
 */
export function summarizeConnectedFolders(
  projectId: string,
  connectedFolders: string[],
  maxFilesPerFolder = 20
): Array<{
  folder: string;
  exists: boolean;
  entryCount: number;
  sampleEntries: Array<{ name: string; path: string; kind: LocalDirEntry['kind']; assetUrl?: string }>;
}> {
  return connectedFolders.map((rawFolder) => {
    const normalized = normalizeLocalPath(rawFolder);
    if (!fs.existsSync(normalized) || !fs.statSync(normalized).isDirectory()) {
      return { folder: normalized, exists: false, entryCount: 0, sampleEntries: [] };
    }
    try {
      const { entries } = browseConnectedFolder([normalized], normalized, maxFilesPerFolder);
      return {
        folder: normalized,
        exists: true,
        entryCount: entries.length,
        sampleEntries: entries.map((e) => ({
          name: e.name,
          path: e.path,
          kind: e.kind,
          assetUrl:
            e.kind !== 'directory'
              ? `/api/projects/${encodeURIComponent(projectId)}/local-asset?path=${encodeURIComponent(e.path)}`
              : undefined
        }))
      };
    } catch {
      return { folder: normalized, exists: false, entryCount: 0, sampleEntries: [] };
    }
  });
}
