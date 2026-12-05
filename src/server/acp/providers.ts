import path from 'node:path';
import { getDataDir } from '../config.js';

/**
 * ACP provider definitions.
 *
 * Mirrors T3 Code's provider model: every agent is described by *how it is
 * launched and spoken to*, not by bespoke per-agent branches in the runtime.
 * Codex is the one documented exception: upstream t3code drives it through the
 * native `codex app-server` JSON-RPC protocol instead of ACP, so it keeps its
 * own transport while sharing the same adapter surface.
 */
export type AcpTransportKind = 'acp-stdio' | 'codex-app-server';

export interface AcpProviderDefinition {
  /** Stable id used across settings, credentials and HTTP routes. */
  id: string;
  name: string;
  /** Short marketing-style line shown on the provider card. */
  tagline: string;
  transport: AcpTransportKind;
  /**
   * Candidate executable names, resolved on PATH (and inside the managed
   * tools directory) the same way T3 Code resolves provider binaries.
   */
  binaryCandidates: string[];
  /** npm package that provides an ACP adapter, when one exists. */
  npmPackage?: string;
  /** Arguments appended when launching an ACP stdio agent. */
  defaultArgs: string[];
  /** Environment variables forced on launch. */
  defaultEnv?: Record<string, string>;
  /** Docs link surfaced in the UI. */
  helpUrl: string;
}

export const ACP_PROVIDERS: AcpProviderDefinition[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Anthropic Claude Code over ACP (claude-agent-acp).',
    transport: 'acp-stdio',
    binaryCandidates: ['claude-agent-acp', 'claude-code-acp', 'claude'],
    npmPackage: 'claude-agent-acp',
    defaultArgs: [],
    // ACP v2 is a preview; T3 Code pins v1 for claude-agent-acp by default.
    defaultEnv: { CLAUDE_AGENT_ACP_EXPERIMENTAL_V2: '0' },
    helpUrl: 'https://agentclientprotocol.com/get-started/registry'
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    tagline: 'Native `codex app-server` JSON-RPC transport (T3 Code parity).',
    transport: 'codex-app-server',
    binaryCandidates: ['codex'],
    defaultArgs: ['app-server'],
    helpUrl: 'https://github.com/openai/codex'
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'OpenCode over its native ACP entrypoint.',
    transport: 'acp-stdio',
    binaryCandidates: ['opencode'],
    npmPackage: 'opencode-ai',
    defaultArgs: ['acp'],
    helpUrl: 'https://opencode.ai'
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'Cursor agent CLI over ACP.',
    transport: 'acp-stdio',
    binaryCandidates: ['cursor-agent', 'cursor'],
    defaultArgs: ['acp'],
    helpUrl: 'https://cursor.com'
  },
  {
    id: 'antigravity',
    name: 'Google Antigravity',
    tagline: 'Antigravity `agy` agent over ACP.',
    transport: 'acp-stdio',
    binaryCandidates: ['agy', 'antigravity'],
    defaultArgs: ['acp'],
    helpUrl: 'https://antigravity.google'
  }
];

export function getAcpProvider(id: string): AcpProviderDefinition | undefined {
  return ACP_PROVIDERS.find((p) => p.id === id);
}

/**
 * Managed install root, mirroring `<t3-home>/tools/<agent-id>/<version>/`.
 * Agent adapters installed by Frame Craft live here so they never collide with
 * the user's global npm installs and can be removed cleanly.
 */
export function getManagedToolsDir(): string {
  const override = process.env.FRAMECRAFT_TOOLS_DIR;
  const base = override ? path.resolve(override) : path.join(getDataDir(), 'tools');
  return base;
}

export function getManagedToolDir(providerId: string, version = 'current'): string {
  return path.join(getManagedToolsDir(), providerId, version);
}

/** Directory holding the adapter's own `node_modules/.bin`. */
export function getManagedToolBinDir(providerId: string, version = 'current'): string {
  return path.join(getManagedToolDir(providerId, version), 'node_modules', '.bin');
}
