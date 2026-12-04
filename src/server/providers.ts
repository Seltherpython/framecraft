import { execFileSync } from 'node:child_process';

export interface AgentProviderInfo {
  id: 'antigravity' | 'claude' | 'codex' | 'opencode' | 'cursor' | 'arena';
  name: string;
  cliCommand: string;
  installed: boolean;
  connected: boolean;
  authMode: 'local-account' | 'tunnel-mcp';
  signInHint: string;
  installSkillCmd: string;
  models: string[];
}

function isCliInstalled(cmd: string): boolean {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFileSync(checker, [cmd], { stdio: 'ignore', timeout: 2500 });
    return true;
  } catch {
    return false;
  }
}

export function detectLocalProviders(activeAgentName?: string): AgentProviderInfo[] {
  const active = (activeAgentName ?? '').toLowerCase();
  return [
    {
      id: 'antigravity',
      name: 'Antigravity (AG)',
      cliCommand: 'agy',
      installed: isCliInstalled('agy') || isCliInstalled('antigravity'),
      connected: active.includes('antigravity') || active.includes('agy'),
      authMode: 'local-account',
      signInHint: 'Uses your signed-in Antigravity account. Connect via MCP or `npx @framecraft/cli install-skill --agent antigravity`.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent antigravity',
      models: ['Gemini 3 Pro', 'Gemini 3 Flash', 'Claude Sonnet (via AG)', 'Any AG-selected model']
    },
    {
      id: 'claude',
      name: 'Claude Code',
      cliCommand: 'claude',
      installed: isCliInstalled('claude'),
      connected: active.includes('claude'),
      authMode: 'local-account',
      signInHint: 'Uses your local `claude` login. Add framecraft MCP or run `npx @framecraft/cli install-skill --agent claude`.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent claude',
      models: ['Claude Sonnet 4', 'Claude Opus 4', 'Claude Haiku']
    },
    {
      id: 'codex',
      name: 'Codex CLI',
      cliCommand: 'codex',
      installed: isCliInstalled('codex'),
      connected: active.includes('codex'),
      authMode: 'local-account',
      signInHint: 'Uses your local `codex` account session. Run `npx @framecraft/cli install-skill --agent codex`.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent codex',
      models: ['GPT-5', 'o3', 'o4-mini']
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      cliCommand: 'opencode',
      installed: isCliInstalled('opencode'),
      connected: active.includes('opencode'),
      authMode: 'local-account',
      signInHint: 'Uses your configured OpenCode provider account. Run `npx @framecraft/cli install-skill --agent opencode`.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent opencode',
      models: ['Provider default', 'Any OpenCode model']
    },
    {
      id: 'cursor',
      name: 'Cursor',
      cliCommand: 'cursor',
      installed: isCliInstalled('cursor'),
      connected: active.includes('cursor'),
      authMode: 'local-account',
      signInHint: 'Uses your signed-in Cursor account. Add `npx @framecraft/cli mcp-stdio` in Cursor MCP settings.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent cursor',
      models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
    },
    {
      id: 'arena',
      name: 'Arena (Cloud Sandbox)',
      cliCommand: 'cloudflared',
      installed: isCliInstalled('cloudflared') || isCliInstalled('ngrok'),
      connected: active.includes('arena'),
      authMode: 'tunnel-mcp',
      signInHint: 'Arena runs in a remote cloud sandbox and cannot reach 127.0.0.1 directly. Expose /mcp with a local tunnel first.',
      installSkillCmd: 'npx @framecraft/cli install-skill --agent arena',
      models: ['Any Arena Agent model']
    }
  ];
}
