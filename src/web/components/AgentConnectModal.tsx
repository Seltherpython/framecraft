"use client";

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Plug,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  X,
  XCircle
} from 'lucide-react';
import type { AgentSessionInfo } from '../../shared/contracts';
import { SPRING_TRANSITION } from './Primitives';
import { Badge, Button } from './ui';

export interface AgentProviderInfo {
  id: string;
  name: string;
  installed: boolean;
  connected: boolean;
  cliCommand?: string;
  models?: string[];
}

export interface ProviderAuthMethod {
  id: string;
  name: string;
  description?: string;
  type: 'agent' | 'terminal' | 'credentials';
}

export type ProviderAuthInteraction =
  | {
      type: 'browser';
      id: string;
      url: string;
      requiresConsent: boolean;
      acceptsCallback?: boolean;
    }
  | {
      type: 'deviceCode';
      id: string;
      url: string;
      userCode: string;
    }
  | {
      type: 'terminal';
      id: string;
      output: string;
      outputOffset: number;
    }
  | {
      type: 'credentials';
      id: string;
      fields: Array<{
        name: string;
        label: string;
        secret: boolean;
        placeholder?: string;
      }>;
    };

export interface ProviderAuthState {
  instanceId: string;
  phase: 'idle' | 'starting' | 'waiting' | 'verifying' | 'succeeded' | 'failed' | 'cancelled';
  flowId: string | null;
  authorizationUrl: string | null;
  expiresAt: string | null;
  message: string | null;
  methods: ProviderAuthMethod[];
  interaction: ProviderAuthInteraction | null;
  credentialOwner?: 'framecraft' | 'provider';
}

export interface AgentCardState {
  id: 'codex' | 'claude' | 'opencode' | 'antigravity' | 'cursor' | 'arena';
  name: string;
  tagline: string;
  npmPackage?: string;
  binaryName: string;
  status: 'not_installed' | 'installed' | 'installing' | 'authenticating' | 'connected' | 'error';
  statusDetail: string;
  authUrl?: string;
  needsCodeInput?: boolean;
  selectedModel: string;
  models: string[];
  version?: string | null;
  binaryPath?: string | null;
  auth?: {
    status: 'authenticated' | 'unauthenticated' | 'unknown';
    type?: string;
    label?: string;
    email?: string;
    plan?: string;
  };
  authState?: ProviderAuthState;
  methods?: ProviderAuthMethod[];
  mcpConfigured?: boolean;
  checkedAt?: string;
}

interface TestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

const FALLBACK_CARDS: AgentCardState[] = [
  {
    id: 'codex',
    name: 'OpenAI Codex',
    tagline: 'ChatGPT OAuth (PKCE) & local @openai/codex CLI with app-server discovery and MCP wiring.',
    npmPackage: '@openai/codex',
    binaryName: 'codex',
    status: 'not_installed',
    statusDetail: '1-click ChatGPT PKCE OAuth or auto-install login',
    selectedModel: 'gpt-5',
    models: ['gpt-5', 'gpt-5-codex', 'o3', 'o4-mini', 'codex-mini-latest']
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Connects your local Claude CLI account, probes subscription status, and wires `~/.claude.json` MCP.',
    npmPackage: '@anthropic-ai/claude-code',
    binaryName: 'claude',
    status: 'not_installed',
    statusDetail: '1-click silent auto-install & browser sign-in',
    selectedModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-3-5-haiku-latest']
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: 'Multi-provider coding agent CLI with interactive terminal auth and automatic model discovery.',
    npmPackage: 'opencode-ai',
    binaryName: 'opencode',
    status: 'not_installed',
    statusDetail: '1-click silent auto-install & terminal login',
    selectedModel: 'Provider Default',
    models: ['Provider Default', 'anthropic/claude-sonnet-4-5', 'openai/gpt-5', 'google/gemini-2.5-pro']
  },
  {
    id: 'antigravity',
    name: 'Antigravity (AG)',
    tagline: 'Google Antigravity ACP login + one-click local SKILL.md & MCP bridge.',
    binaryName: 'agy',
    status: 'installed',
    statusDetail: 'Click Connect to link Antigravity',
    selectedModel: 'Gemini 2.5 Pro',
    models: ['Gemini 2.5 Pro', 'Gemini 2.5 Flash', 'Claude Sonnet (via AG)', 'Any AG Model']
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'One-click `~/.cursor/mcp.json` & SKILL.md bridge plus Cursor CLI account probing.',
    binaryName: 'cursor',
    status: 'installed',
    statusDetail: 'Click Connect to link Cursor',
    selectedModel: 'Cursor Auto',
    models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'arena',
    name: 'Arena (Cloud Sandbox)',
    tagline: 'Connects Arena cloud agents to your local studio through a loopback tunnel URL.',
    binaryName: 'cloudflared',
    status: 'installed',
    statusDetail: 'Requires tunnel URL for 127.0.0.1 MCP',
    selectedModel: 'Any Arena Agent Model',
    models: ['Any Arena Agent Model']
  }
];

function statusTone(status: AgentCardState['status']): 'neutral' | 'emerald' | 'amber' | 'red' {
  if (status === 'connected') return 'emerald';
  if (status === 'installing' || status === 'authenticating') return 'amber';
  if (status === 'error') return 'red';
  return 'neutral';
}

function statusLabel(card: AgentCardState): string {
  const phase = card.authState?.phase;
  if (card.status === 'installing') return 'Installing...';
  if (phase === 'verifying') return 'Verifying...';
  if (card.status === 'authenticating' || phase === 'starting' || phase === 'waiting') {
    return 'Waiting for Sign-In';
  }
  if (card.status === 'connected') return 'Connected';
  if (card.status === 'installed') return 'CLI Ready';
  if (card.status === 'error') return 'Auth Error';
  return 'Not Installed';
}

export function AgentConnectModal({
  cards: incomingCards,
  session,
  mcpUrl,
  onUpdateCards,
  onClose
}: {
  cards: AgentCardState[];
  session: AgentSessionInfo;
  mcpUrl: string;
  onUpdateCards: (cards: AgentCardState[]) => void;
  onClose: () => void;
}) {
  const cards = incomingCards.length > 0 ? incomingCards : FALLBACK_CARDS;
  const [selectedMethods, setSelectedMethods] = useState<Record<string, string>>({});
  const [callbackUrls, setCallbackUrls] = useState<Record<string, string>>({});
  const [terminalInputs, setTerminalInputs] = useState<Record<string, string>>({});
  const [credInputs, setCredInputs] = useState<Record<string, Record<string, string>>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [probingAll, setProbingAll] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const refreshProbes = async () => {
    setProbingAll(true);
    try {
      const res = await fetch('/api/agents/probe', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data.cards) onUpdateCards(data.cards);
      }
    } finally {
      setProbingAll(false);
    }
  };

  useEffect(() => {
    void refreshProbes();
  }, []);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const handleConnect = async (card: AgentCardState) => {
    setActionErrors((p) => ({ ...p, [card.id]: '' }));
    const methodId = selectedMethods[card.id] ?? card.methods?.[0]?.id;
    const res = await fetch('/api/agents/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: card.id,
        methodId,
        returnUrl: window.location.href
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErrors((p) => ({ ...p, [card.id]: data.error ?? 'Failed to start sign-in' }));
      return;
    }
    if (data.cards) onUpdateCards(data.cards);
  };

  const handleCancel = async (agentId: string) => {
    const res = await fetch('/api/agents/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
    }
  };

  const handleCompleteCallback = async (card: AgentCardState) => {
    const callbackUrl = (callbackUrls[card.id] ?? '').trim();
    if (!callbackUrl) return;
    setActionErrors((p) => ({ ...p, [card.id]: '' }));
    const res = await fetch('/api/agents/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: card.id,
        flowId: card.authState?.flowId ?? undefined,
        callbackUrl
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErrors((p) => ({ ...p, [card.id]: data.error ?? 'Invalid callback URL' }));
      return;
    }
    setCallbackUrls((p) => ({ ...p, [card.id]: '' }));
    if (data.cards) onUpdateCards(data.cards);
  };

  const handleSendTerminal = async (card: AgentCardState) => {
    const input = terminalInputs[card.id] ?? '';
    setActionErrors((p) => ({ ...p, [card.id]: '' }));
    const res = await fetch('/api/agents/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: card.id,
        flowId: card.authState?.flowId ?? undefined,
        response: { type: 'terminal', data: input }
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErrors((p) => ({ ...p, [card.id]: data.error ?? 'Failed to send input' }));
      return;
    }
    setTerminalInputs((p) => ({ ...p, [card.id]: '' }));
    if (data.cards) onUpdateCards(data.cards);
  };

  const handleSubmitCredentials = async (card: AgentCardState) => {
    const values = credInputs[card.id] ?? {};
    setActionErrors((p) => ({ ...p, [card.id]: '' }));
    const res = await fetch('/api/agents/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: card.id,
        flowId: card.authState?.flowId ?? undefined,
        response: { type: 'credentials', values }
      })
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErrors((p) => ({ ...p, [card.id]: data.error ?? 'Invalid credentials' }));
      return;
    }
    if (data.cards) onUpdateCards(data.cards);
  };

  const handleTest = async (agentId: string) => {
    setTestingId(agentId);
    try {
      const res = await fetch('/api/agents/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId })
      });
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
      setTestResults((p) => ({
        ...p,
        [agentId]: {
          ok: Boolean(data.ok),
          message: data.message ?? (data.ok ? 'Healthy' : 'Not authenticated'),
          latencyMs: data.latencyMs ?? 0
        }
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleDisconnect = async (agentId: string) => {
    const res = await fetch('/api/agents/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
    }
  };

  const handleSelectModel = async (agentId: string, modelName: string) => {
    const res = await fetch('/api/agents/model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId, modelName })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DFD7C7] pb-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#867C6E]">
              T3 Code Provider Auth Engine · Zero-Setup MCP Bridge
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#1F1C18]">
              Connect Your AI Agent Account
            </h2>
            <p className="mt-1 text-xs text-[#5F574C]">
              Live CLI &amp; account probing, PKCE S256 ChatGPT OAuth with loopback/manual callback handoff, interactive terminal login, and automatic MCP registration.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={probingAll}
              onClick={() => void refreshProbes()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probingAll ? 'animate-spin' : ''}`} />
              {probingAll ? 'Probing...' : 'Refresh Probes'}
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Agent Connection Cards */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {cards.map((card) => {
            const phase = card.authState?.phase ?? 'idle';
            const busy =
              card.status === 'installing' ||
              card.status === 'authenticating' ||
              phase === 'starting' ||
              phase === 'waiting' ||
              phase === 'verifying';
            const interaction = card.authState?.interaction ?? null;
            const methods = card.methods ?? card.authState?.methods ?? [];
            const activeMethodId = selectedMethods[card.id] ?? methods[0]?.id ?? '';
            const testResult = testResults[card.id];
            const actionError = actionErrors[card.id];

            return (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 shadow-[0_1px_2px_rgba(31,28,24,0.04)]"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-bold text-[#1F1C18]">
                          {card.name}
                        </h3>
                        {card.version && (
                          <span className="rounded-md border border-[#DFD7C7] bg-[#FAF7F2] px-1.5 py-0.5 font-mono text-[10px] text-[#5F574C]">
                            v{card.version}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#5F574C]">{card.tagline}</p>
                    </div>
                    <Badge tone={statusTone(card.status)} className="shrink-0 whitespace-nowrap">
                      {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {statusLabel(card)}
                    </Badge>
                  </div>

                  {/* Diagnostic Telemetry Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {card.mcpConfigured && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#3D7A6E]/35 bg-[#3D7A6E]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#2A5E54]">
                        <Link2 className="h-2.5 w-2.5" /> MCP Wired
                      </span>
                    )}
                    {card.auth?.email && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#DFD7C7] bg-[#FAF7F2] px-2 py-0.5 font-mono text-[10px] text-[#5F574C]">
                        <ShieldCheck className="h-2.5 w-2.5 text-[#3D7A6E]" /> {card.auth.email}
                      </span>
                    )}
                    {card.auth?.plan && (
                      <span className="rounded-full border border-[#DFD7C7] bg-[#FAF7F2] px-2 py-0.5 font-mono text-[10px] uppercase text-[#867C6E]">
                        {card.auth.plan}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 font-mono text-[11px] text-[#867C6E]">{card.statusDetail}</p>

                  {/* Auth Method Selector (when idle / not connected) */}
                  {methods.length > 1 && card.status !== 'connected' && !busy && (
                    <div className="mt-3">
                      <label className="block font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                        Authentication Method
                      </label>
                      <select
                        value={activeMethodId}
                        onChange={(e) =>
                          setSelectedMethods((p) => ({ ...p, [card.id]: e.target.value }))
                        }
                        className="mt-1 h-8 w-full rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-2.5 text-xs font-medium text-[#1F1C18] outline-none focus:border-[#D95D39]"
                      >
                        {methods.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      {methods.find((m) => m.id === activeMethodId)?.description && (
                        <p className="mt-1 text-[11px] text-[#867C6E]">
                          {methods.find((m) => m.id === activeMethodId)?.description}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Interactive T3 Auth Panel: BROWSER */}
                  {busy && interaction?.type === 'browser' && (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-[#D9822B]/35 bg-[#D9822B]/10 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={interaction.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D95D39] px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#C14E2D]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Sign-In Page
                        </a>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => copyText(`url-${card.id}`, interaction.url)}
                        >
                          {copiedKey === `url-${card.id}` ? (
                            <Check className="h-3 w-3 text-[#3D7A6E]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === `url-${card.id}` ? 'Copied' : 'Copy Link'}
                        </Button>
                      </div>

                      {interaction.acceptsCallback && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] text-[#5F574C]">
                            Signed in from another browser or remote tab? Paste the final{' '}
                            <code className="rounded bg-[#FAF7F2] px-1 font-mono text-[10px]">
                              http://127.0.0.1:...
                            </code>{' '}
                            redirect URL below:
                          </p>
                          <div className="flex gap-1.5">
                            <input
                              value={callbackUrls[card.id] ?? ''}
                              onChange={(e) =>
                                setCallbackUrls((p) => ({ ...p, [card.id]: e.target.value }))
                              }
                              placeholder="http://127.0.0.1:.../auth/callback?code=..."
                              className="h-8 flex-1 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 font-mono text-[11px] text-[#1F1C18] outline-none focus:border-[#D95D39]"
                            />
                            <Button
                              size="xs"
                              variant="accent"
                              onClick={() => void handleCompleteCallback(card)}
                            >
                              Complete
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Interactive T3 Auth Panel: DEVICE CODE */}
                  {busy && interaction?.type === 'deviceCode' && (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-[#D9822B]/35 bg-[#D9822B]/10 p-3">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 py-2">
                        <span className="font-mono text-base font-bold tracking-widest text-[#1F1C18]">
                          {interaction.userCode}
                        </span>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => copyText(`code-${card.id}`, interaction.userCode)}
                        >
                          {copiedKey === `code-${card.id}` ? (
                            <Check className="h-3 w-3 text-[#3D7A6E]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Copy Code
                        </Button>
                      </div>
                      <a
                        href={interaction.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D95D39] underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open Device Verification Page
                      </a>
                    </div>
                  )}

                  {/* Interactive T3 Auth Panel: TERMINAL */}
                  {interaction?.type === 'terminal' && (busy || card.status === 'error') && (
                    <div className="mt-3 space-y-2 rounded-xl border border-[#3A332C] bg-[#211D19] p-3 text-[#F3EFE6]">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A69C8E]">
                          <Terminal className="h-3 w-3 text-[#D95D39]" /> Live Auth Terminal
                        </span>
                        {card.authUrl && (
                          <a
                            href={card.authUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D95D39] underline"
                          >
                            <ExternalLink className="h-3 w-3" /> Open Auth URL
                          </a>
                        )}
                      </div>
                      <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap break-all rounded-lg bg-[#171411] p-2 font-mono text-[10px] leading-relaxed text-[#E7DFD3]">
                        {interaction.output || 'Starting sign-in process...'}
                      </pre>
                      {busy && (
                        <div className="flex gap-1.5">
                          <input
                            value={terminalInputs[card.id] ?? ''}
                            onChange={(e) =>
                              setTerminalInputs((p) => ({ ...p, [card.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSendTerminal(card);
                            }}
                            placeholder="Type response, paste code, or press Enter..."
                            className="h-8 flex-1 rounded-lg border border-[#3A332C] bg-[#2B2621] px-2.5 font-mono text-[11px] text-[#FAF7F2] outline-none focus:border-[#D95D39]"
                          />
                          <Button
                            size="xs"
                            variant="accent"
                            onClick={() => void handleSendTerminal(card)}
                          >
                            <Send className="h-3 w-3" /> Send
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Interactive T3 Auth Panel: CREDENTIALS */}
                  {busy && interaction?.type === 'credentials' && (
                    <div className="mt-3 space-y-2 rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] p-3">
                      <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                        <KeyRound className="h-3 w-3 text-[#D95D39]" /> Connection Configuration
                      </p>
                      {interaction.fields.map((field) => (
                        <div key={field.name} className="space-y-1">
                          <label className="block text-[11px] font-medium text-[#5F574C]">
                            {field.label}
                          </label>
                          <input
                            type={field.secret ? 'password' : 'text'}
                            value={credInputs[card.id]?.[field.name] ?? ''}
                            onChange={(e) =>
                              setCredInputs((p) => ({
                                ...p,
                                [card.id]: { ...(p[card.id] ?? {}), [field.name]: e.target.value }
                              }))
                            }
                            placeholder={field.placeholder ?? ''}
                            className="h-8 w-full rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                          />
                        </div>
                      ))}
                      <div className="flex justify-end gap-1.5 pt-1">
                        <Button
                          size="xs"
                          variant="accent"
                          onClick={() => void handleSubmitCredentials(card)}
                        >
                          Save &amp; Connect
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Inline Action Error / Test Probe Feedback */}
                  {actionError && (
                    <p className="mt-2 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
                      {actionError}
                    </p>
                  )}
                  {testResult && (
                    <p
                      className={`mt-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                        testResult.ok
                          ? 'border-[#3D7A6E]/35 bg-[#3D7A6E]/10 text-[#2A5E54]'
                          : 'border-[#D9822B]/35 bg-[#D9822B]/10 text-[#8A4F14]'
                      }`}
                    >
                      {testResult.ok ? '✓' : '•'} {testResult.message} ({testResult.latencyMs}ms)
                    </p>
                  )}
                </div>

                {/* Card Footer Controls */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#DFD7C7] pt-3">
                  <select
                    value={card.selectedModel}
                    onChange={(e) => void handleSelectModel(card.id, e.target.value)}
                    disabled={card.status !== 'connected'}
                    className="h-8 max-w-[190px] rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-2 text-xs font-medium text-[#1F1C18] outline-none disabled:opacity-50"
                  >
                    {card.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={testingId === card.id}
                      onClick={() => void handleTest(card.id)}
                      title="Probe CLI version, account auth, and MCP wiring"
                    >
                      {testingId === card.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Activity className="h-3 w-3 text-[#5F574C]" />
                      )}
                      Test
                    </Button>

                    {busy ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCancel(card.id)}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    ) : card.status === 'connected' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleDisconnect(card.id)}
                      >
                        <LogOut className="h-3.5 w-3.5" /> Sign Out
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleConnect(card)}
                      >
                        <Plug className="h-3.5 w-3.5 text-[#D95D39]" />
                        Connect
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Local MCP Footer — Dark Roast Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3A332C] bg-[#211D19] px-4 py-3 text-xs text-[#F3EFE6]">
          <div className="flex items-center gap-2 text-[#A69C8E]">
            <span className="font-mono text-[11px] uppercase tracking-wider">Local MCP Bridge</span>
            <code className="rounded border border-[#3A332C] bg-[#2B2621] px-2 py-0.5 font-mono text-[11px] text-[#FAF7F2]">
              {mcpUrl}
            </code>
          </div>
          <div className="flex items-center gap-2">
            {session.connected && (
              <Badge tone="nle" className="border-[#3D7A6E]/50 text-[#8FD1C2]">
                Active: {session.agentName}
                {session.modelName ? ` · ${session.modelName}` : ''}
              </Badge>
            )}
            <Button variant="nle" size="xs" onClick={() => copyText('mcp', mcpUrl)}>
              {copiedKey === 'mcp' ? (
                <Check className="h-3 w-3 text-[#D95D39]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copiedKey === 'mcp' ? 'Copied' : 'Copy URL'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
