import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentProviderId } from './contracts.js';

export interface McpWireResult {
  configured: boolean;
  configPath?: string;
  detail: string;
}

function readJsonSafe(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeJsonSafe(filePath: string, data: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

/**
 * Registers framecraft's local MCP endpoint in the selected coding agent's native config
 * so the agent can call upsert_scenes / stream_activity / export_video out of the box.
 */
export function wireAgentMcpConfig(agentId: AgentProviderId, port: number): McpWireResult {
  const home = os.homedir();
  const mcpUrl = `http://127.0.0.1:${port}/mcp`;

  try {
    if (agentId === 'claude') {
      const cfgPath = path.join(home, '.claude.json');
      const existing = readJsonSafe(cfgPath);
      const mcpServers = (existing.mcpServers as Record<string, unknown> | undefined) ?? {};
      mcpServers.framecraft = { type: 'http', url: mcpUrl };
      writeJsonSafe(cfgPath, { ...existing, mcpServers });
      return { configured: true, configPath: cfgPath, detail: `Registered framecraft HTTP MCP in ${cfgPath}` };
    }

    if (agentId === 'cursor') {
      const cfgPath = path.join(home, '.cursor', 'mcp.json');
      const existing = readJsonSafe(cfgPath);
      const mcpServers = (existing.mcpServers as Record<string, unknown> | undefined) ?? {};
      mcpServers.framecraft = { url: mcpUrl };
      writeJsonSafe(cfgPath, { ...existing, mcpServers });
      return { configured: true, configPath: cfgPath, detail: `Registered framecraft MCP in ${cfgPath}` };
    }

    if (agentId === 'antigravity') {
      const cfgPath = path.join(home, '.gemini', 'antigravity', 'mcp_config.json');
      const existing = readJsonSafe(cfgPath);
      const mcpServers = (existing.mcpServers as Record<string, unknown> | undefined) ?? {};
      mcpServers.framecraft = { serverUrl: mcpUrl };
      writeJsonSafe(cfgPath, { ...existing, mcpServers });
      return { configured: true, configPath: cfgPath, detail: `Registered framecraft MCP in ${cfgPath}` };
    }

    if (agentId === 'opencode') {
      const cfgPath = path.join(process.cwd(), '.opencode', 'opencode.json');
      const existing = readJsonSafe(cfgPath);
      const mcp = (existing.mcp as Record<string, unknown> | undefined) ?? {};
      mcp.framecraft = { type: 'remote', url: mcpUrl, enabled: true };
      writeJsonSafe(cfgPath, { ...existing, mcp });
      return { configured: true, configPath: cfgPath, detail: `Registered framecraft remote MCP in ${cfgPath}` };
    }

    if (agentId === 'codex') {
      const cfgPath = path.join(home, '.codex', 'config.toml');
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      const current = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : '';
      const sectionHeader = '[mcp_servers.framecraft]';
      const desiredBlock = `${sectionHeader}\nurl = "${mcpUrl}"\n`;
      if (current.includes(sectionHeader)) {
        const updated = current.replace(
          /\[mcp_servers\.framecraft\][\s\S]*?(?=\n\[|$)/,
          desiredBlock.trimEnd()
        );
        fs.writeFileSync(cfgPath, updated, 'utf8');
      } else {
        const sep = current.length > 0 && !current.endsWith('\n') ? '\n\n' : current.length > 0 ? '\n' : '';
        fs.writeFileSync(cfgPath, `${current}${sep}${desiredBlock}`, 'utf8');
      }
      return { configured: true, configPath: cfgPath, detail: `Registered framecraft MCP in ${cfgPath}` };
    }

    return {
      configured: false,
      detail: `Expose ${mcpUrl} via a tunnel (cloudflared/ngrok) and register the public URL in Arena.`
    };
  } catch (err) {
    return {
      configured: false,
      detail: err instanceof Error ? err.message : String(err)
    };
  }
}

export function isAgentMcpConfigured(agentId: AgentProviderId): boolean {
  const home = os.homedir();
  try {
    if (agentId === 'claude') {
      const data = readJsonSafe(path.join(home, '.claude.json'));
      return Boolean((data.mcpServers as Record<string, unknown> | undefined)?.framecraft);
    }
    if (agentId === 'cursor') {
      const data = readJsonSafe(path.join(home, '.cursor', 'mcp.json'));
      return Boolean((data.mcpServers as Record<string, unknown> | undefined)?.framecraft);
    }
    if (agentId === 'antigravity') {
      const data = readJsonSafe(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'));
      return Boolean((data.mcpServers as Record<string, unknown> | undefined)?.framecraft);
    }
    if (agentId === 'opencode') {
      const data = readJsonSafe(path.join(process.cwd(), '.opencode', 'opencode.json'));
      return Boolean((data.mcp as Record<string, unknown> | undefined)?.framecraft);
    }
    if (agentId === 'codex') {
      const cfgPath = path.join(home, '.codex', 'config.toml');
      return fs.existsSync(cfgPath) && fs.readFileSync(cfgPath, 'utf8').includes('[mcp_servers.framecraft]');
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Writes a standalone ephemeral MCP config JSON file suitable for `claude --mcp-config <path>`.
 */
export function writeRuntimeMcpConfigFile(targetDir: string, port: number): string {
  fs.mkdirSync(targetDir, { recursive: true });
  const filePath = path.join(targetDir, 'framecraft-mcp.json');
  writeJsonSafe(filePath, {
    mcpServers: {
      framecraft: {
        type: 'http',
        url: `http://127.0.0.1:${port}/mcp`
      }
    }
  });
  return filePath;
}
