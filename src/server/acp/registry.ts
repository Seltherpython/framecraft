import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getManagedToolBinDir, getManagedToolDir, getAcpProvider, ACP_PROVIDERS } from './providers.js';

const execFileAsync = promisify(execFile);

export interface AcpAgentStatus {
  id: string;
  name: string;
  tagline: string;
  transport: string;
  helpUrl: string;
  /** Absolute path to a usable executable, or null. */
  binaryPath: string | null;
  /** Where the binary came from, for honest ownership reporting. */
  source: 'override' | 'managed' | 'path' | 'none';
  installed: boolean;
  version: string | null;
  /** Whether an ACP adapter package is known for this provider. */
  hasManagedInstaller: boolean;
  error?: string;
}

/**
 * Resolves an executable name on PATH. `which`/`where` is used rather than
 * scanning PATH by hand so Windows `.cmd` shims resolve correctly.
 */
export async function resolveOnPath(binaryName: string): Promise<string | null> {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  try {
    const { stdout } = await execFileAsync(checker, [binaryName], { timeout: 4000, windowsHide: true });
    const first = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0];
    return first ?? null;
  } catch {
    return null;
  }
}

/** Looks for an adapter installed into Frame Craft's managed tools directory. */
export function resolveManagedBinary(providerId: string, binaryNames: string[]): string | null {
  const binDir = getManagedToolBinDir(providerId);
  for (const name of binaryNames) {
    const candidates =
      process.platform === 'win32'
        ? [path.join(binDir, `${name}.cmd`), path.join(binDir, `${name}.exe`), path.join(binDir, name)]
        : [path.join(binDir, name)];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) return candidate;
      } catch {
        /* unreadable path */
      }
    }
  }
  return null;
}

/**
 * Passively probes every known ACP provider.
 *
 * Deliberately passive: this never opens a session or starts an MCP server,
 * matching T3 Code's rule that health checks must not trigger login flows or
 * spawn MCP processes. Version probing is the only process we start.
 */
export async function probeAcpProviders(opts?: {
  overrides?: Record<string, string | undefined>;
}): Promise<AcpAgentStatus[]> {
  const results: AcpAgentStatus[] = [];

  for (const def of ACP_PROVIDERS) {
    const override = opts?.overrides?.[def.id];
    let binaryPath: string | null = null;
    let source: AcpAgentStatus['source'] = 'none';

    if (override && override.trim()) {
      const expanded = override.startsWith('~/')
        ? path.join(process.env.HOME ?? process.env.USERPROFILE ?? '', override.slice(2))
        : override;
      binaryPath = expanded;
      source = 'override';
    } else {
      const managed = resolveManagedBinary(def.id, def.binaryCandidates);
      if (managed) {
        binaryPath = managed;
        source = 'managed';
      } else {
        for (const name of def.binaryCandidates) {
          const onPath = await resolveOnPath(name);
          if (onPath) {
            binaryPath = onPath;
            source = 'path';
            break;
          }
        }
      }
    }

    let version: string | null = null;
    let error: string | undefined;
    if (binaryPath) {
      try {
        const { stdout, stderr } = await execFileAsync(binaryPath, ['--version'], {
          timeout: 6000,
          shell: process.platform === 'win32',
          windowsHide: true
        });
        version = (stdout || stderr || '').trim().split(/\r?\n/)[0] || null;
      } catch (err) {
        // A binary that cannot report a version is still installable/usable;
        // surface the reason instead of pretending it is missing.
        error = err instanceof Error ? err.message : String(err);
      }
    }

    results.push({
      id: def.id,
      name: def.name,
      tagline: def.tagline,
      transport: def.transport,
      helpUrl: def.helpUrl,
      binaryPath,
      source,
      installed: Boolean(binaryPath),
      version,
      hasManagedInstaller: Boolean(def.npmPackage),
      error
    });
  }

  return results;
}

export interface ManagedInstallResult {
  ok: boolean;
  providerId: string;
  dir: string;
  binaryPath: string | null;
  version: string | null;
  log: string;
  error?: string;
}

/**
 * Installs an ACP adapter into the managed tools directory.
 *
 * Uses `npm install --prefix` so the adapter and its dependency tree stay
 * isolated from the user's global packages, and never touches the project's
 * own node_modules.
 */
export async function installManagedAcpAgent(
  providerId: string,
  opts?: { version?: string; onLog?: (line: string) => void }
): Promise<ManagedInstallResult> {
  const def = getAcpProvider(providerId);
  const dir = getManagedToolDir(providerId);
  const logLines: string[] = [];

  if (!def) {
    return { ok: false, providerId, dir, binaryPath: null, version: null, log: '', error: `Unknown provider: ${providerId}` };
  }
  if (!def.npmPackage) {
    return {
      ok: false,
      providerId,
      dir,
      binaryPath: null,
      version: null,
      log: '',
      error: `${def.name} has no managed ACP adapter package. Install its CLI yourself and set an executable override.`
    };
  }

  // `version` reaches npm as an argument and, on Windows, through a shell.
  // Accept only a plain version/dist-tag token so it cannot become a package
  // spec pointing somewhere else (a path, a git URL) or shell syntax.
  const requested = opts?.version?.trim();
  if (requested && !/^[0-9A-Za-z][0-9A-Za-z.\-+]*$/.test(requested)) {
    return {
      ok: false,
      providerId,
      dir,
      binaryPath: null,
      version: null,
      log: '',
      error: `Invalid version "${requested}". Use a version number or a dist-tag such as "latest".`
    };
  }

  const spec = requested ? `${def.npmPackage}@${requested}` : `${def.npmPackage}@latest`;
  fs.mkdirSync(dir, { recursive: true });

  try {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const { stdout, stderr } = await execFileAsync(
      npmCmd,
      ['install', '--prefix', dir, '--no-audit', '--no-fund', '--loglevel=error', spec],
      { timeout: 600_000, windowsHide: true, shell: process.platform === 'win32' }
    );
    const log = `${stdout}\n${stderr}`.trim();
    logLines.push(log);
    opts?.onLog?.(log);

    const binaryPath = resolveManagedBinary(providerId, def.binaryCandidates);
    let version: string | null = null;
    if (binaryPath) {
      try {
        const v = await execFileAsync(binaryPath, ['--version'], { timeout: 6000, shell: process.platform === 'win32', windowsHide: true });
        version = (v.stdout || v.stderr || '').trim().split(/\r?\n/)[0] || null;
      } catch {
        /* version is optional */
      }
    }

    return {
      ok: Boolean(binaryPath),
      providerId,
      dir,
      binaryPath,
      version,
      log: logLines.join('\n'),
      error: binaryPath ? undefined : 'Install completed but no executable was found in the managed tools directory.'
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, providerId, dir, binaryPath: null, version: null, log: logLines.join('\n'), error: message };
  }
}
