"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Plug,
  Send,
  X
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
}

const FALLBACK_CARDS: AgentCardState[] = [
  {
    id: 'codex',
    name: 'OpenAI Codex',
    tagline: 'Auto-installs @openai/codex in private sandbox & signs in with ChatGPT/OpenAI OAuth.',
    npmPackage: '@openai/codex',
    binaryName: 'codex',
    status: 'not_installed',
    statusDetail: '1-click silent auto-install & browser sign-in',
    selectedModel: 'gpt-5',
    models: ['gpt-5', 'o3', 'o4-mini', 'codex-mini-latest']
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Auto-installs @anthropic-ai/claude-code in private sandbox & signs in via browser OAuth.',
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
    tagline: 'Auto-installs opencode-ai in private sandbox with multi-provider account login.',
    npmPackage: 'opencode-ai',
    binaryName: 'opencode',
    status: 'not_installed',
    statusDetail: '1-click silent auto-install & login',
    selectedModel: 'Provider Default',
    models: ['Provider Default', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'antigravity',
    name: 'Antigravity (AG)',
    tagline: 'One-click local skill & MCP bridge for your signed-in Antigravity workspace.',
    binaryName: 'agy',
    status: 'installed',
    statusDetail: 'Click Connect to link Antigravity',
    selectedModel: 'Gemini Pro',
    models: ['Gemini Pro', 'Gemini Flash', 'Claude Sonnet (via AG)', 'Any AG Model']
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'One-click local MCP & skill setup for your signed-in Cursor editor.',
    binaryName: 'cursor',
    status: 'installed',
    statusDetail: 'Click Connect to link Cursor',
    selectedModel: 'Cursor Auto',
    models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'arena',
    name: 'Arena (Cloud Sandbox)',
    tagline: 'Connects Arena cloud agents to your local studio through a loopback tunnel.',
    binaryName: 'cloudflared',
    status: 'installed',
    statusDetail: 'Requires tunnel for 127.0.0.1 MCP',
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

function statusLabel(status: AgentCardState['status']): string {
  if (status === 'not_installed') return 'Not Installed';
  if (status === 'installed') return 'Ready';
  if (status === 'installing') return 'Installing...';
  if (status === 'authenticating') return 'Waiting for Sign-In...';
  if (status === 'connected') return 'Connected';
  return 'Error';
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
  const [authCodes, setAuthCodes] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  const handleConnect = async (agentId: string) => {
    const res = await fetch('/api/agents/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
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

  const handleSendCode = async (agentId: string) => {
    const input = authCodes[agentId] ?? '';
    await fetch('/api/agents/auth-input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId, input })
    });
    setAuthCodes((prev) => ({ ...prev, [agentId]: '' }));
  };

  const copyMcp = () => {
    void navigator.clipboard.writeText(mcpUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/35 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-stone-200 bg-[#FAF8F5] p-6 shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-stone-200 pb-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-stone-500">
              Zero-Setup Agent Sandbox
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-zinc-900">
              Connect Your AI Agent Account
            </h2>
            <p className="mt-1 text-xs text-stone-600">
              No terminal required. Click Connect to silently install the agent runtime in a private sandbox and sign in with your browser account.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Agent Connection Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {cards.map((card) => {
            const busy = card.status === 'installing' || card.status === 'authenticating';
            return (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-stone-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(24,24,27,0.03)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-zinc-900">{card.name}</h3>
                    <Badge tone={statusTone(card.status)}>
                      {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {statusLabel(card.status)}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-600">{card.tagline}</p>
                  <p className="mt-2 font-mono text-[11px] text-stone-500">{card.statusDetail}</p>

                  {/* Intercepted OAuth Sign-In URL + Stdin Code Input */}
                  {card.status === 'authenticating' && (
                    <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      {card.authUrl && (
                        <a
                          href={card.authUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Browser Sign-In Page
                        </a>
                      )}
                      {card.needsCodeInput && (
                        <div className="flex gap-1.5">
                          <input
                            value={authCodes[card.id] ?? ''}
                            onChange={(e) => setAuthCodes((p) => ({ ...p, [card.id]: e.target.value }))}
                            placeholder="Paste code or press Send for Enter..."
                            className="h-8 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-zinc-900 outline-none focus:border-emerald-600"
                          />
                          <Button size="xs" variant="primary" onClick={() => void handleSendCode(card.id)}>
                            <Send className="h-3 w-3" /> Send
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <select
                    value={card.selectedModel}
                    onChange={(e) => void handleSelectModel(card.id, e.target.value)}
                    disabled={card.status !== 'connected'}
                    className="h-8 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 text-xs font-medium text-zinc-800 outline-none disabled:opacity-50"
                  >
                    {card.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5">
                    {card.status === 'connected' ? (
                      <Button variant="outline" size="sm" onClick={() => void handleDisconnect(card.id)}>
                        <LogOut className="h-3.5 w-3.5" /> Disconnect
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleConnect(card.id)}
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                        {card.status === 'installing'
                          ? 'Installing...'
                          : card.status === 'authenticating'
                            ? 'Signing In...'
                            : 'Connect'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Local MCP Footer */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-stone-600">
            <span className="font-mono text-[11px] uppercase tracking-wider text-stone-500">Local MCP Bridge</span>
            <code className="rounded bg-[#F3F0EA] px-2 py-0.5 font-mono text-[11px] text-zinc-800">{mcpUrl}</code>
          </div>
          <div className="flex items-center gap-2">
            {session.connected && (
              <Badge tone="emerald">
                Active: {session.agentName}
                {session.modelName ? ` · ${session.modelName}` : ''}
              </Badge>
            )}
            <Button variant="secondary" size="xs" onClick={copyMcp}>
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy URL'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
