import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AgentProviderId,
  ConnectivitySettingsBundle,
  GlobalConnectivitySettings,
  ProviderConnectivitySettings,
  ProviderEnvVar,
  ProviderRuntimeMode
} from './contracts.js';

const ALL_PROVIDER_IDS: AgentProviderId[] = [
  'codex',
  'claude',
  'opencode',
  'antigravity',
  'cursor',
  'arena'
];

/**
 * Default per-provider connectivity settings matching T3 Code's defaults:
 * Codex & Claude enabled by default; Cursor, OpenCode, Antigravity, Arena toggleable.
 */
export function defaultProviderSettings(providerId: AgentProviderId): ProviderConnectivitySettings {
  const defaultEnabled = providerId === 'codex' || providerId === 'claude';
  return {
    enabled: defaultEnabled,
    binaryPath: '',
    configHomePath: '',
    launchArgs: '',
    serverUrl: '',
    runtimeMode: 'full-access',
    customModels: [],
    environment: []
  };
}

export function defaultGlobalConnectivitySettings(): GlobalConnectivitySettings {
  return {
    healthCheckIntervalSeconds: 60,
    autoWireMcpOnConnect: true,
    defaultRuntimeMode: 'full-access'
  };
}

export function expandTilde(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

/**
 * Splits a CLI launch arguments string into argv tokens respecting quotes.
 */
export function parseLaunchArgs(raw: string): string[] {
  const input = raw.trim();
  if (!input) return [];
  const args: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === '\\' && quote === '"' && i + 1 < input.length) {
        cur += input[i + 1];
        i += 1;
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        args.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) args.push(cur);
  return args;
}

function sanitizeEnvVars(raw: unknown): ProviderEnvVar[] {
  if (!Array.isArray(raw)) return [];
  const out: ProviderEnvVar[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = String((item as Record<string, unknown>).name ?? '').trim();
    const value = String((item as Record<string, unknown>).value ?? '');
    if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, value });
  }
  return out;
}

function sanitizeCustomModels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const slug = String(item ?? '').trim();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

function sanitizeRuntimeMode(val: unknown, fallback: ProviderRuntimeMode): ProviderRuntimeMode {
  return val === 'approval-required' || val === 'full-access' ? val : fallback;
}

/**
 * Persists T3 Code agent connectivity settings in `~/.framecraft/t3-connectivity-settings.json`.
 */
export class ProviderSettingsStore {
  private filePath: string;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 't3-connectivity-settings.json');
  }

  private defaultBundle(): ConnectivitySettingsBundle {
    const providers = {} as Record<AgentProviderId, ProviderConnectivitySettings>;
    for (const id of ALL_PROVIDER_IDS) {
      providers[id] = defaultProviderSettings(id);
    }
    return {
      global: defaultGlobalConnectivitySettings(),
      providers
    };
  }

  readAll(): ConnectivitySettingsBundle {
    const base = this.defaultBundle();
    try {
      if (!fs.existsSync(this.filePath)) return base;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<ConnectivitySettingsBundle>;
      if (parsed.global && typeof parsed.global === 'object') {
        const g = parsed.global;
        base.global = {
          healthCheckIntervalSeconds:
            typeof g.healthCheckIntervalSeconds === 'number' && Number.isFinite(g.healthCheckIntervalSeconds)
              ? Math.max(10, Math.min(600, Math.round(g.healthCheckIntervalSeconds)))
              : base.global.healthCheckIntervalSeconds,
          autoWireMcpOnConnect:
            typeof g.autoWireMcpOnConnect === 'boolean'
              ? g.autoWireMcpOnConnect
              : base.global.autoWireMcpOnConnect,
          defaultRuntimeMode: sanitizeRuntimeMode(g.defaultRuntimeMode, base.global.defaultRuntimeMode)
        };
      }
      if (parsed.providers && typeof parsed.providers === 'object') {
        for (const id of ALL_PROVIDER_IDS) {
          const p = (parsed.providers as Record<string, Partial<ProviderConnectivitySettings>>)[id];
          if (!p || typeof p !== 'object') continue;
          const def = base.providers[id];
          base.providers[id] = {
            enabled: typeof p.enabled === 'boolean' ? p.enabled : def.enabled,
            binaryPath: typeof p.binaryPath === 'string' ? p.binaryPath.trim() : def.binaryPath,
            configHomePath: typeof p.configHomePath === 'string' ? p.configHomePath.trim() : def.configHomePath,
            launchArgs: typeof p.launchArgs === 'string' ? p.launchArgs.trim() : def.launchArgs,
            serverUrl: typeof p.serverUrl === 'string' ? p.serverUrl.trim() : def.serverUrl,
            runtimeMode: sanitizeRuntimeMode(p.runtimeMode, def.runtimeMode),
            customModels: sanitizeCustomModels(p.customModels),
            environment: sanitizeEnvVars(p.environment)
          };
        }
      }
      return base;
    } catch {
      return base;
    }
  }

  private writeAll(bundle: ConnectivitySettingsBundle): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(bundle, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, this.filePath);
  }

  getProviderSettings(providerId: AgentProviderId): ProviderConnectivitySettings {
    return this.readAll().providers[providerId] ?? defaultProviderSettings(providerId);
  }

  getGlobalSettings(): GlobalConnectivitySettings {
    return this.readAll().global;
  }

  updateGlobalSettings(patch: Partial<GlobalConnectivitySettings>): ConnectivitySettingsBundle {
    const bundle = this.readAll();
    bundle.global = {
      healthCheckIntervalSeconds:
        typeof patch.healthCheckIntervalSeconds === 'number' && Number.isFinite(patch.healthCheckIntervalSeconds)
          ? Math.max(10, Math.min(600, Math.round(patch.healthCheckIntervalSeconds)))
          : bundle.global.healthCheckIntervalSeconds,
      autoWireMcpOnConnect:
        typeof patch.autoWireMcpOnConnect === 'boolean'
          ? patch.autoWireMcpOnConnect
          : bundle.global.autoWireMcpOnConnect,
      defaultRuntimeMode: sanitizeRuntimeMode(patch.defaultRuntimeMode, bundle.global.defaultRuntimeMode)
    };
    this.writeAll(bundle);
    return bundle;
  }

  updateProviderSettings(
    providerId: AgentProviderId,
    patch: Partial<ProviderConnectivitySettings>
  ): ProviderConnectivitySettings {
    const bundle = this.readAll();
    const cur = bundle.providers[providerId] ?? defaultProviderSettings(providerId);
    const next: ProviderConnectivitySettings = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : cur.enabled,
      binaryPath: typeof patch.binaryPath === 'string' ? patch.binaryPath.trim() : cur.binaryPath,
      configHomePath:
        typeof patch.configHomePath === 'string' ? patch.configHomePath.trim() : cur.configHomePath,
      launchArgs: typeof patch.launchArgs === 'string' ? patch.launchArgs.trim() : cur.launchArgs,
      serverUrl: typeof patch.serverUrl === 'string' ? patch.serverUrl.trim() : cur.serverUrl,
      runtimeMode: sanitizeRuntimeMode(patch.runtimeMode, cur.runtimeMode),
      customModels:
        patch.customModels !== undefined ? sanitizeCustomModels(patch.customModels) : cur.customModels,
      environment:
        patch.environment !== undefined ? sanitizeEnvVars(patch.environment) : cur.environment
    };
    bundle.providers[providerId] = next;
    this.writeAll(bundle);
    return next;
  }

  resetProviderSettings(providerId: AgentProviderId): ProviderConnectivitySettings {
    const bundle = this.readAll();
    const def = defaultProviderSettings(providerId);
    bundle.providers[providerId] = def;
    this.writeAll(bundle);
    return def;
  }

  /**
   * Builds the merged child-process environment for a provider honoring T3 Code's
   * `configHomePath` (`CODEX_HOME`, `CLAUDE_CONFIG_DIR`), `serverUrl`, and custom `environment`.
   */
  buildProviderEnv(
    providerId: AgentProviderId,
    baseEnv: NodeJS.ProcessEnv = process.env
  ): NodeJS.ProcessEnv {
    const settings = this.getProviderSettings(providerId);
    const env: NodeJS.ProcessEnv = { ...baseEnv };

    if (settings.configHomePath) {
      const expanded = expandTilde(settings.configHomePath);
      if (providerId === 'codex') env.CODEX_HOME = expanded;
      else if (providerId === 'claude') env.CLAUDE_CONFIG_DIR = expanded;
      else env.FRAMECRAFT_PROVIDER_HOME = expanded;
    }

    if (settings.serverUrl) {
      if (providerId === 'opencode') env.OPENCODE_SERVER_URL = settings.serverUrl;
      else if (providerId === 'cursor') env.CURSOR_API_ENDPOINT = settings.serverUrl;
      else if (providerId === 'arena') env.ARENA_ENDPOINT_URL = settings.serverUrl;
    }

    for (const pair of settings.environment) {
      env[pair.name] = pair.value;
    }
    return env;
  }
}
