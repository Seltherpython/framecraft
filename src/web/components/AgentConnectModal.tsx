"use client";

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
  X,
  XCircle
} from 'lucide-react';
import type { AgentSessionInfo } from '../../shared/contracts';
import { SPRING_SNAPPY, SPRING_TRANSITION } from './Primitives';
import { Badge, Button } from './ui';
import { cn } from '../lib/cn';
import { AcpHeadlessPanel } from './AcpHeadlessPanel';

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

export interface ProviderEnvVar {
  name: string;
  value: string;
}

export interface ProviderConnectivitySettings {
  enabled: boolean;
  binaryPath: string;
  configHomePath: string;
  launchArgs: string;
  serverUrl: string;
  runtimeMode: 'approval-required' | 'full-access';
  customModels: string[];
  environment: ProviderEnvVar[];
}

export interface GlobalConnectivitySettings {
  healthCheckIntervalSeconds: number;
  autoWireMcpOnConnect: boolean;
  defaultRuntimeMode: 'approval-required' | 'full-access';
}

export interface ConnectionDiagnosisHop {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'failed' | 'unchecked';
  detail: string;
  remediation?: string;
}

export interface ConnectionDiagnosis {
  providerId: string;
  ok: boolean;
  headline: string;
  checkedAt: string;
  latencyMs: number;
  hops: ConnectionDiagnosisHop[];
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
  settings?: ProviderConnectivitySettings;
  diagnosis?: ConnectionDiagnosis;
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
    tagline: 'ChatGPT OAuth (PKCE) & local @openai/codex CLI with app-server discovery and HyperFrames MCP wiring.',
    npmPackage: '@openai/codex',
    binaryName: 'codex',
    status: 'not_installed',
    statusDetail: 'ChatGPT PKCE OAuth or auto-install login ready.',
    selectedModel: 'gpt-5',
    models: ['gpt-5', 'gpt-5-codex', 'o3', 'o4-mini', 'codex-mini-latest']
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tagline: 'Connects your local Claude CLI account, probes subscription status, and wires ~/.claude.json MCP.',
    npmPackage: '@anthropic-ai/claude-code',
    binaryName: 'claude',
    status: 'not_installed',
    statusDetail: 'Auto-install & browser sign-in ready.',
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
    statusDetail: 'Auto-install & interactive terminal auth ready.',
    selectedModel: 'Provider Default',
    models: ['Provider Default', 'anthropic/claude-sonnet-4-5', 'openai/gpt-5', 'google/gemini-2.5-pro']
  },
  {
    id: 'antigravity',
    name: 'Antigravity (AG)',
    tagline: 'Google Antigravity ACP login + one-click local HyperFrames SKILL.md & MCP bridge.',
    binaryName: 'agy',
    status: 'installed',
    statusDetail: 'Link local Antigravity MCP or sign in via Google.',
    selectedModel: 'Gemini 2.5 Pro',
    models: ['Gemini 2.5 Pro', 'Gemini 2.5 Flash', 'Claude Sonnet (via AG)', 'Any AG Model']
  },
  {
    id: 'cursor',
    name: 'Cursor',
    tagline: 'One-click ~/.cursor/mcp.json & HyperFrames SKILL.md bridge plus Cursor CLI account probing.',
    binaryName: 'cursor',
    status: 'installed',
    statusDetail: 'Wire Cursor MCP config & skill.',
    selectedModel: 'Cursor Auto',
    models: ['Cursor Auto', 'Claude Sonnet', 'GPT-5', 'Gemini Pro']
  },
  {
    id: 'arena',
    name: 'Arena (Cloud)',
    tagline: 'Connects Arena cloud agents to your local HyperFrames studio through a loopback tunnel URL.',
    binaryName: 'cloudflared',
    status: 'installed',
    statusDetail: 'Configure a public tunnel URL forwarding to /mcp.',
    selectedModel: 'Any Arena Agent Model',
    models: ['Any Arena Agent Model']
  }
];

const MCP_PATHS: Record<string, string> = {
  codex: '~/.codex/config.toml',
  claude: '~/.claude.json',
  opencode: '.opencode/opencode.json',
  antigravity: '~/.gemini/antigravity/mcp_config.json',
  cursor: '~/.cursor/mcp.json',
  arena: 'Public HTTPS tunnel → /mcp'
};

function statusDotColor(card: AgentCardState): string {
  const phase = card.authState?.phase;
  if (card.status === 'connected') return 'bg-[#3D7A6E]';
  if (
    card.status === 'installing' ||
    card.status === 'authenticating' ||
    phase === 'starting' ||
    phase === 'waiting' ||
    phase === 'verifying'
  ) {
    return 'bg-[#D9822B] animate-pulse';
  }
  if (card.status === 'error') return 'bg-[#C43C2E]';
  if (card.status === 'installed') return 'bg-[#D95D39]';
  return 'bg-[#B9B0A1]';
}

function statusTone(status: AgentCardState['status']): 'neutral' | 'emerald' | 'amber' | 'red' {
  if (status === 'connected') return 'emerald';
  if (status === 'installing' || status === 'authenticating') return 'amber';
  if (status === 'error') return 'red';
  return 'neutral';
}

function statusLabel(card: AgentCardState): string {
  const phase = card.authState?.phase;
  if (card.status === 'installing') return 'Installing CLI';
  if (phase === 'verifying') return 'Verifying';
  if (card.status === 'authenticating' || phase === 'starting' || phase === 'waiting') {
    return 'Awaiting Sign-In';
  }
  if (card.status === 'connected') return 'Connected';
  if (card.status === 'installed') return 'CLI Ready';
  if (card.status === 'error') return 'Auth Error';
  return 'Not Installed';
}

function formatCountdown(expiresAt: string | null, nowMs: number): string | null {
  if (!expiresAt) return null;
  const remainingSec = Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs) / 1000));
  if (Number.isNaN(remainingSec)) return null;
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AgentConnectModal({
  cards: incomingCards,
  session,
  mcpUrl,
  projectId,
  onUpdateCards,
  onClose
}: {
  cards: AgentCardState[];
  session: AgentSessionInfo;
  mcpUrl: string;
  projectId?: string | null;
  onUpdateCards: (cards: AgentCardState[]) => void;
  onClose: () => void;
}) {
  const cards = incomingCards.length > 0 ? incomingCards : FALLBACK_CARDS;
  const [selectedId, setSelectedId] = useState<AgentCardState['id']>(() => {
    const active = cards.find((c) => c.status === 'authenticating' || c.status === 'connected');
    return active?.id ?? cards[0]!.id;
  });
  const [selectedMethods, setSelectedMethods] = useState<Record<string, string>>({});
  const [callbackUrls, setCallbackUrls] = useState<Record<string, string>>({});
  const [terminalInputs, setTerminalInputs] = useState<Record<string, string>>({});
  const [credInputs, setCredInputs] = useState<Record<string, Record<string, string>>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [actionNotices, setActionNotices] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [wiringId, setWiringId] = useState<string | null>(null);
  const [probingAll, setProbingAll] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailTab, setDetailTab] = useState<'auth' | 'settings' | 'diagnostics' | 'headless'>('auth');

  // T3 Code Connectivity Settings draft & global settings state
  const [globalSettings, setGlobalSettings] = useState<GlobalConnectivitySettings>({
    healthCheckIntervalSeconds: 60,
    autoWireMcpOnConnect: true,
    defaultRuntimeMode: 'full-access'
  });
  const [settingsDraft, setSettingsDraft] = useState<ProviderConnectivitySettings>({
    enabled: true,
    binaryPath: '',
    configHomePath: '',
    launchArgs: '',
    serverUrl: '',
    runtimeMode: 'full-access',
    customModels: [],
    environment: []
  });
  const [newCustomModel, setNewCustomModel] = useState('');
  const [newEnvName, setNewEnvName] = useState('');
  const [newEnvValue, setNewEnvValue] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
  const [diagnoses, setDiagnoses] = useState<Record<string, ConnectionDiagnosis>>({});

  const activeCard = cards.find((c) => c.id === selectedId) ?? cards[0]!;

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Sync per-provider connectivity draft whenever active card changes
  useEffect(() => {
    if (activeCard.settings) {
      setSettingsDraft(activeCard.settings);
    } else {
      setSettingsDraft({
        enabled: activeCard.id === 'codex' || activeCard.id === 'claude',
        binaryPath: '',
        configHomePath: '',
        launchArgs: '',
        serverUrl: '',
        runtimeMode: 'full-access',
        customModels: [],
        environment: []
      });
    }
    if (activeCard.diagnosis) {
      setDiagnoses((prev) => ({ ...prev, [activeCard.id]: activeCard.diagnosis! }));
    }
  }, [activeCard.id, activeCard.settings, activeCard.diagnosis]);

  const loadConnectivitySettings = async () => {
    try {
      const res = await fetch('/api/agents/settings');
      if (res.ok) {
        const data = await res.json();
        if (data.settings?.global) setGlobalSettings(data.settings.global);
        if (data.cards) onUpdateCards(data.cards);
      }
    } catch {
      // non-fatal
    }
  };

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
    void loadConnectivitySettings();
  }, []);

  const handleSaveProviderSettings = async (overrideDraft?: ProviderConnectivitySettings) => {
    const payload = overrideDraft ?? settingsDraft;
    setSavingSettings(true);
    setActionErrors((prev) => ({ ...prev, [activeCard.id]: '' }));
    try {
      const res = await fetch(`/api/agents/${activeCard.id}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to save connectivity settings');
      if (data.cards) onUpdateCards(data.cards);
      if (data.settings) setSettingsDraft(data.settings);
      setActionNotices((prev) => ({
        ...prev,
        [activeCard.id]: 'Saved T3 Code connectivity settings & re-probed provider.'
      }));
    } catch (err) {
      setActionErrors((prev) => ({
        ...prev,
        [activeCard.id]: err instanceof Error ? err.message : String(err)
      }));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetProviderSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch(`/api/agents/${activeCard.id}/settings/reset`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        if (data.cards) onUpdateCards(data.cards);
        if (data.settings) setSettingsDraft(data.settings);
        setActionNotices((prev) => ({
          ...prev,
          [activeCard.id]: 'Reset provider connectivity settings to defaults.'
        }));
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveGlobalSettings = async (patch: Partial<GlobalConnectivitySettings>) => {
    const next = { ...globalSettings, ...patch };
    setGlobalSettings(next);
    const res = await fetch('/api/agents/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next)
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings?.global) setGlobalSettings(data.settings.global);
      if (data.cards) onUpdateCards(data.cards);
    }
  };

  const handleRunDiagnosis = async (agentId: AgentCardState['id']) => {
    setDiagnosingId(agentId);
    try {
      const res = await fetch(`/api/agents/${agentId}/diagnose`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.diagnosis) {
        setDiagnoses((prev) => ({ ...prev, [agentId]: data.diagnosis }));
        if (data.cards) onUpdateCards(data.cards);
      }
    } finally {
      setDiagnosingId(null);
    }
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const handleConnect = async (card: AgentCardState) => {
    setActionErrors((p) => ({ ...p, [card.id]: '' }));
    setActionNotices((p) => ({ ...p, [card.id]: '' }));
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

  const handleWireMcp = async (agentId: string) => {
    setWiringId(agentId);
    try {
      const res = await fetch('/api/agents/mcp-wire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId })
      });
      const data = await res.json();
      if (data.cards) onUpdateCards(data.cards);
      setActionNotices((p) => ({
        ...p,
        [agentId]: data.detail ?? 'Wired HyperFrames SKILL.md & MCP config.'
      }));
    } finally {
      setWiringId(null);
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

  const phase = activeCard.authState?.phase ?? 'idle';
  const busy =
    activeCard.status === 'installing' ||
    activeCard.status === 'authenticating' ||
    phase === 'starting' ||
    phase === 'waiting' ||
    phase === 'verifying';
  const interaction = activeCard.authState?.interaction ?? null;
  const methods = activeCard.methods ?? activeCard.authState?.methods ?? [];
  const activeMethodId = selectedMethods[activeCard.id] ?? methods[0]?.id ?? '';
  const countdown = busy ? formatCountdown(activeCard.authState?.expiresAt ?? null, nowMs) : null;
  const testResult = testResults[activeCard.id];
  const actionError = actionErrors[activeCard.id];
  const actionNotice = actionNotices[activeCard.id];

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      data-lenis-prevent
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/60 p-2.5 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={SPRING_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(92vh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DFD7C7] bg-[#FAF7F2] shadow-[0_24px_80px_rgba(31,28,24,0.32)]"
      >
        {/* Pinned Top Bar */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#DFD7C7] bg-[#F3EFE6] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#867C6E]">
              <span>T3 Code Provider Auth</span>
              <span className="hidden text-[#CEC3AE] sm:inline">·</span>
              <span className="text-[#D95D39]">HyperFrames MCP Bridge</span>
            </div>
            <h2 className="mt-0.5 truncate font-display text-xl font-bold text-[#1F1C18] sm:text-2xl">
              Connect Your AI Agent
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={probingAll}
              onClick={() => void refreshProbes()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probingAll ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{probingAll ? 'Probing...' : 'Refresh Probes'}</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Master-Detail Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left Provider Rail */}
          <aside
            data-lenis-prevent
            className="flex shrink-0 flex-row gap-1.5 overflow-x-auto border-b border-[#DFD7C7] bg-[#F3EFE6]/70 p-2.5 sm:p-3 md:w-64 md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-r md:border-b-0"
          >
            <div className="hidden px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#867C6E] md:block">
              Providers ({cards.length})
            </div>
            {cards.map((card) => {
              const isSelected = card.id === activeCard.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedId(card.id)}
                  className={cn(
                    'relative flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer md:w-full',
                    isSelected
                      ? 'text-[#1F1C18]'
                      : 'text-[#5F574C] hover:bg-[#EAE3D5]/70 hover:text-[#1F1C18]'
                  )}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="t3-provider-rail-active"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] shadow-[0_1px_3px_rgba(31,28,24,0.06)]"
                    />
                  )}
                  <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                    <span className={cn('h-2 w-2 shrink-0 rounded-full', statusDotColor(card))} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{card.name}</div>
                      <div className="truncate font-mono text-[10px] text-[#867C6E]">
                        {card.version ? `v${card.version}` : statusLabel(card)}
                      </div>
                    </div>
                  </div>
                  {card.mcpConfigured && (
                    <span
                      title="HyperFrames MCP wired"
                      className="relative z-10 hidden h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#3D7A6E]/12 text-[#2A5E54] md:inline-flex"
                    >
                      <Link2 className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Right Spacious Auth Workspace */}
          <div data-lenis-prevent className="flex-1 overflow-y-auto p-4 sm:p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeCard.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="space-y-5"
              >
                {/* Provider Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-2xl font-bold text-[#1F1C18]">
                        {activeCard.name}
                      </h3>
                      <Badge tone={statusTone(activeCard.status)} className="whitespace-nowrap">
                        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                        {statusLabel(activeCard)}
                      </Badge>
                    </div>
                    <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-[#5F574C]">
                      {activeCard.tagline}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={testingId === activeCard.id}
                      onClick={() => void handleTest(activeCard.id)}
                    >
                      {testingId === activeCard.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Activity className="h-3 w-3 text-[#D95D39]" />
                      )}
                      Test Probe
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={wiringId === activeCard.id}
                      onClick={() => void handleWireMcp(activeCard.id)}
                    >
                      {wiringId === activeCard.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wrench className="h-3 w-3 text-[#3D7A6E]" />
                      )}
                      Wire HyperFrames MCP
                    </Button>
                  </div>
                </div>

                {/* T3 Code Mode Tabs: Connect & Auth | Connectivity Settings | Diagnostics & MCP */}
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-1">
                  {(
                    [
                      { id: 'auth', label: 'Connect & Auth', icon: Plug },
                      { id: 'settings', label: 'Connectivity Settings', icon: Settings2 },
                      { id: 'diagnostics', label: 'Diagnostics & MCP', icon: Activity },
                      { id: 'headless', label: 'Headless (ACP)', icon: Terminal }
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = detailTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setDetailTab(tab.id);
                          if (tab.id === 'diagnostics' && !diagnoses[activeCard.id]) {
                            void handleRunDiagnosis(activeCard.id);
                          }
                        }}
                        className={cn(
                          'relative inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-mono text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                          active ? 'text-[#1F1C18]' : 'text-[#5F574C] hover:text-[#1F1C18]'
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="t3-detail-tab-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] shadow-xs"
                          />
                        )}
                        <Icon className={cn('relative z-10 h-3.5 w-3.5', active ? 'text-[#D95D39]' : 'text-[#867C6E]')} />
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {detailTab === 'auth' && (
                  <>
                {/* Live Diagnostics Strip */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6]/80 px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      CLI Runtime
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18]">
                      <Cpu className="h-3.5 w-3.5 text-[#D95D39]" />
                      <span className="truncate">
                        {activeCard.version
                          ? `${activeCard.binaryName} v${activeCard.version}`
                          : activeCard.binaryPath
                            ? activeCard.binaryName
                            : 'Auto-install on connect'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6]/80 px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      Account Session
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18]">
                      <ShieldCheck
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          activeCard.auth?.status === 'authenticated'
                            ? 'text-[#3D7A6E]'
                            : 'text-[#867C6E]'
                        )}
                      />
                      <span className="truncate">
                        {activeCard.auth?.email ??
                          activeCard.auth?.label ??
                          'Not signed in'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6]/80 px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#867C6E]">
                      MCP &amp; HyperFrames Skill
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1F1C18]">
                      <Link2
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          activeCard.mcpConfigured ? 'text-[#3D7A6E]' : 'text-[#867C6E]'
                        )}
                      />
                      <span className="truncate">
                        {activeCard.mcpConfigured
                          ? `Wired · ${MCP_PATHS[activeCard.id]}`
                          : MCP_PATHS[activeCard.id]}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Auth Method Radio Cards (when not busy and not already connected) */}
                {methods.length > 0 && activeCard.status !== 'connected' && !busy && (
                  <div className="space-y-2">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#867C6E]">
                      Authentication Method
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {methods.map((method) => {
                        const selected = method.id === activeMethodId;
                        return (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() =>
                              setSelectedMethods((p) => ({ ...p, [activeCard.id]: method.id }))
                            }
                            className={cn(
                              'flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer',
                              selected
                                ? 'border-[#D95D39] bg-[#FCFBF8] shadow-[0_0_0_1px_rgba(217,93,57,0.22)]'
                                : 'border-[#DFD7C7] bg-[#F3EFE6]/60 hover:border-[#CEC3AE]'
                            )}
                          >
                            <span
                              className={cn(
                                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                                selected
                                  ? 'border-[#D95D39] bg-[#D95D39]'
                                  : 'border-[#CEC3AE] bg-[#FAF7F2]'
                              )}
                            >
                              {selected && <span className="h-1.5 w-1.5 rounded-full bg-[#FAF7F2]" />}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#1F1C18]">{method.name}</div>
                              {method.description && (
                                <p className="mt-0.5 text-[11px] leading-relaxed text-[#5F574C]">
                                  {method.description}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Active Interactive Auth Panel: BROWSER (T3 Code PKCE S256 / OAuth) */}
                {busy && interaction?.type === 'browser' && (
                  <div className="space-y-3 rounded-2xl border border-[#D9822B]/40 bg-[#FCFBF8] p-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#B65B1C]">
                        Browser OAuth Handoff Active
                      </span>
                      {countdown && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F3EFE6] px-2.5 py-0.5 font-mono text-[10px] text-[#5F574C]">
                          <Clock className="h-3 w-3 text-[#D95D39]" /> {countdown} remaining
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={interaction.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#D95D39] px-4 text-xs font-semibold text-[#FAF7F2] shadow-xs hover:bg-[#C24D2B] transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open Sign-In in Browser
                      </a>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(`url-${activeCard.id}`, interaction.url)}
                      >
                        {copiedKey === `url-${activeCard.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#3D7A6E]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === `url-${activeCard.id}` ? 'Link Copied' : 'Copy Auth URL'}
                      </Button>
                    </div>

                    {interaction.acceptsCallback && (
                      <div className="space-y-1.5 border-t border-[#EAE3D5] pt-3">
                        <label className="block text-[11px] text-[#5F574C]">
                          Signing in from another browser or remote device? Paste the final{' '}
                          <code className="rounded bg-[#F3EFE6] px-1.5 py-0.5 font-mono text-[10px] text-[#1F1C18]">
                            http://127.0.0.1:.../auth/callback?code=...
                          </code>{' '}
                          redirect URL below:
                        </label>
                        <div className="flex gap-2">
                          <input
                            value={callbackUrls[activeCard.id] ?? ''}
                            onChange={(e) =>
                              setCallbackUrls((p) => ({ ...p, [activeCard.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleCompleteCallback(activeCard);
                            }}
                            placeholder="http://127.0.0.1:.../auth/callback?code=...&state=..."
                            className="h-9 flex-1 rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                          />
                          <Button
                            size="sm"
                            variant="accent"
                            onClick={() => void handleCompleteCallback(activeCard)}
                          >
                            Complete Sign-In
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Active Interactive Auth Panel: DEVICE CODE */}
                {busy && interaction?.type === 'deviceCode' && (
                  <div className="space-y-3 rounded-2xl border border-[#D9822B]/40 bg-[#FCFBF8] p-4">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B65B1C]">
                      One-Time Verification Code
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] px-4 py-3">
                      <span className="font-mono text-xl font-bold tracking-[0.22em] text-[#1F1C18]">
                        {interaction.userCode}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(`code-${activeCard.id}`, interaction.userCode)}
                      >
                        {copiedKey === `code-${activeCard.id}` ? (
                          <Check className="h-3.5 w-3.5 text-[#3D7A6E]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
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

                {/* Active Interactive Auth Panel: DARK ROAST TERMINAL */}
                {interaction?.type === 'terminal' && (busy || activeCard.status === 'error') && (
                  <div className="space-y-2.5 rounded-2xl border border-[#3A332C] bg-[#1E1A16] p-4 text-[#F3EFE6]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A69C8E]">
                        <Terminal className="h-3.5 w-3.5 text-[#D95D39]" /> Live Auth Console
                      </span>
                      {activeCard.authUrl && (
                        <a
                          href={activeCard.authUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#D95D39] underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Sign-In Link
                        </a>
                      )}
                    </div>
                    <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-all rounded-xl border border-[#2F2A24] bg-[#14110F] p-3 font-mono text-[11px] leading-relaxed text-[#E7DFD3]">
                      {interaction.output || 'Launching authentication process...'}
                    </pre>
                    {busy && (
                      <div className="flex gap-2">
                        <input
                          value={terminalInputs[activeCard.id] ?? ''}
                          onChange={(e) =>
                            setTerminalInputs((p) => ({ ...p, [activeCard.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSendTerminal(activeCard);
                          }}
                          placeholder="Type response, paste auth code, or press Enter..."
                          className="h-9 flex-1 rounded-xl border border-[#3A332C] bg-[#28231E] px-3 font-mono text-xs text-[#FAF7F2] outline-none focus:border-[#D95D39]"
                        />
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => void handleSendTerminal(activeCard)}
                        >
                          <Send className="h-3.5 w-3.5" /> Send
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Active Interactive Auth Panel: CREDENTIALS */}
                {busy && interaction?.type === 'credentials' && (
                  <div className="space-y-3 rounded-2xl border border-[#DFD7C7] bg-[#FCFBF8] p-4">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#867C6E]">
                      <KeyRound className="h-3.5 w-3.5 text-[#D95D39]" /> Connection Configuration
                    </div>
                    {interaction.fields.map((field) => (
                      <div key={field.name} className="space-y-1.5">
                        <label className="block text-xs font-medium text-[#5F574C]">
                          {field.label}
                        </label>
                        <input
                          type={field.secret ? 'password' : 'text'}
                          value={credInputs[activeCard.id]?.[field.name] ?? ''}
                          onChange={(e) =>
                            setCredInputs((p) => ({
                              ...p,
                              [activeCard.id]: {
                                ...(p[activeCard.id] ?? {}),
                                [field.name]: e.target.value
                              }
                            }))
                          }
                          placeholder={field.placeholder ?? ''}
                          className="h-9 w-full rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                        />
                      </div>
                    ))}
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => void handleSubmitCredentials(activeCard)}
                      >
                        Save &amp; Connect
                      </Button>
                    </div>
                  </div>
                )}

                {/* Full-Width Model Selection (Never Clipped) */}
                <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6]/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#867C6E]">
                        Active Model for HyperFrames Runs
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5F574C]">
                        Discovered automatically from provider runtime when available.
                      </p>
                    </div>
                    <select
                      value={activeCard.selectedModel}
                      onChange={(e) => void handleSelectModel(activeCard.id, e.target.value)}
                      className="h-9 min-w-[230px] rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] px-3 font-mono text-xs font-medium text-[#1F1C18] outline-none focus:border-[#D95D39]"
                    >
                      {activeCard.models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Inline Feedback Banners */}
                {actionError && (
                  <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {actionError}
                  </div>
                )}
                {actionNotice && (
                  <div className="rounded-xl border border-[#3D7A6E]/35 bg-[#3D7A6E]/10 px-3.5 py-2.5 font-mono text-xs text-[#2A5E54]">
                    ✓ {actionNotice}
                  </div>
                )}
                {testResult && (
                  <div
                    className={cn(
                      'rounded-xl border px-3.5 py-2.5 font-mono text-xs',
                      testResult.ok
                        ? 'border-[#3D7A6E]/35 bg-[#3D7A6E]/10 text-[#2A5E54]'
                        : 'border-[#D9822B]/35 bg-[#D9822B]/10 text-[#8A4F14]'
                    )}
                  >
                    {testResult.ok ? '✓' : '•'} {testResult.message} ({testResult.latencyMs}ms)
                  </div>
                )}

                {/* Primary Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DFD7C7] pt-4">
                  <p className="max-w-md font-mono text-[11px] text-[#867C6E]">
                    {activeCard.statusDetail}
                  </p>
                  <div className="flex items-center gap-2">
                    {busy ? (
                      <Button
                        variant="outline"
                        size="md"
                        onClick={() => void handleCancel(activeCard.id)}
                      >
                        <XCircle className="h-4 w-4" /> Cancel Flow
                      </Button>
                    ) : activeCard.status === 'connected' ? (
                      <Button
                        variant="outline"
                        size="md"
                        onClick={() => void handleDisconnect(activeCard.id)}
                      >
                        <LogOut className="h-4 w-4" /> Sign Out
                      </Button>
                    ) : (
                      <Button
                        variant="accent"
                        size="md"
                        onClick={() => void handleConnect(activeCard)}
                        className="px-5 font-semibold"
                      >
                        <Plug className="h-4 w-4" /> Connect {activeCard.name}
                      </Button>
                    )}
                  </div>
                </div>
                  </>
                )}

                {detailTab === 'settings' && (
                  <div className="space-y-4">
                    {/* Enable Provider Toggle */}
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] px-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#1F1C18]">
                          Enable {activeCard.name}
                        </div>
                        <div className="text-[11px] text-[#5F574C]">
                          Allow Frame Craft to probe, connect, and launch sessions with this provider.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settingsDraft.enabled}
                        onClick={() =>
                          setSettingsDraft((s) => ({ ...s, enabled: !s.enabled }))
                        }
                        className={cn(
                          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer',
                          settingsDraft.enabled
                            ? 'border-[#3D7A6E] bg-[#3D7A6E]'
                            : 'border-[#CEC3AE] bg-[#DFD7C7]'
                        )}
                      >
                        <span
                          className={cn(
                            'inline-block h-4 w-4 rounded-full bg-[#FAF7F2] shadow-xs transition-transform',
                            settingsDraft.enabled ? 'translate-x-5' : 'translate-x-1'
                          )}
                        />
                      </button>
                    </div>

                    {/* Binary Path + Config Home Path (T3 Code ProviderSettingsForm) */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                        <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          Binary Path Override
                        </label>
                        <input
                          value={settingsDraft.binaryPath}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, binaryPath: e.target.value }))
                          }
                          placeholder={activeCard.binaryPath || activeCard.binaryName}
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                        />
                        <p className="mt-1 text-[11px] text-[#867C6E]">
                          Use when nvm/fnm/homebrew keeps `{activeCard.binaryName}` off PATH. Leave blank to auto-detect.
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                        <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          {activeCard.id === 'codex'
                            ? 'CODEX_HOME Path'
                            : activeCard.id === 'claude'
                              ? 'CLAUDE_CONFIG_DIR Path'
                              : 'Provider Config Home'}
                        </label>
                        <input
                          value={settingsDraft.configHomePath}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, configHomePath: e.target.value }))
                          }
                          placeholder={
                            activeCard.id === 'codex'
                              ? '~/.codex'
                              : activeCard.id === 'claude'
                                ? '~/.claude'
                                : 'Default system home'
                          }
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                        />
                        <p className="mt-1 text-[11px] text-[#867C6E]">
                          Custom home directory for credentials, auth state, and provider config.
                        </p>
                      </div>
                    </div>

                    {/* Launch Arguments + Server URL / Runtime Mode */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                        <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          Launch Arguments
                        </label>
                        <input
                          value={settingsDraft.launchArgs}
                          onChange={(e) =>
                            setSettingsDraft((s) => ({ ...s, launchArgs: e.target.value }))
                          }
                          placeholder="e.g. --sandbox workspace-write"
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                        />
                        <p className="mt-1 text-[11px] text-[#867C6E]">
                          Extra CLI flags passed when Frame Craft launches {activeCard.name}.
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                        <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                          {activeCard.id === 'opencode' || activeCard.id === 'cursor' || activeCard.id === 'arena'
                            ? 'Server / Endpoint URL'
                            : 'Session Runtime Mode'}
                        </label>
                        {activeCard.id === 'opencode' || activeCard.id === 'cursor' || activeCard.id === 'arena' ? (
                          <input
                            value={settingsDraft.serverUrl}
                            onChange={(e) =>
                              setSettingsDraft((s) => ({ ...s, serverUrl: e.target.value }))
                            }
                            placeholder={
                              activeCard.id === 'opencode'
                                ? 'http://127.0.0.1:4096'
                                : 'https://api.example.com'
                            }
                            className="mt-1.5 h-9 w-full rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                          />
                        ) : (
                          <div className="mt-1.5 grid h-9 grid-cols-2 rounded-lg border border-[#DFD7C7] bg-[#EAE3D5] p-0.5 font-mono text-[11px]">
                            {(
                              [
                                { id: 'full-access', label: 'Full Access' },
                                { id: 'approval-required', label: 'Ask Approval' }
                              ] as const
                            ).map((mode) => (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() =>
                                  setSettingsDraft((s) => ({ ...s, runtimeMode: mode.id }))
                                }
                                className={cn(
                                  'rounded-md transition-colors cursor-pointer',
                                  settingsDraft.runtimeMode === mode.id
                                    ? 'bg-[#FCFBF8] font-semibold text-[#1F1C18] shadow-xs'
                                    : 'text-[#5F574C]'
                                )}
                              >
                                {mode.label}
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="mt-1 text-[11px] text-[#867C6E]">
                          {activeCard.id === 'opencode'
                            ? 'Leave blank to spawn local OpenCode server automatically.'
                            : 'Controls autonomous HyperFrames MCP execution permissions.'}
                        </p>
                      </div>
                    </div>

                    {/* Custom Models (T3 Code CustomModelEditor) */}
                    <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                        Custom Model Slugs
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#867C6E]">
                        Add custom or gateway model IDs to appear in {activeCard.name}&apos;s model picker.
                      </p>
                      <div className="mt-2 flex gap-2">
                        <input
                          value={newCustomModel}
                          onChange={(e) => setNewCustomModel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const slug = newCustomModel.trim();
                              if (slug && !settingsDraft.customModels.includes(slug)) {
                                setSettingsDraft((s) => ({
                                  ...s,
                                  customModels: [...s.customModels, slug]
                                }));
                                setNewCustomModel('');
                              }
                            }
                          }}
                          placeholder="e.g. claude-opus-4-6 or gpt-5.3-codex"
                          className="h-8 flex-1 rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-3 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const slug = newCustomModel.trim();
                            if (slug && !settingsDraft.customModels.includes(slug)) {
                              setSettingsDraft((s) => ({
                                ...s,
                                customModels: [...s.customModels, slug]
                              }));
                              setNewCustomModel('');
                            }
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </Button>
                      </div>
                      {settingsDraft.customModels.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {settingsDraft.customModels.map((slug) => (
                            <span
                              key={slug}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] px-2.5 py-1 font-mono text-[11px] text-[#1F1C18]"
                            >
                              <span>{slug}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSettingsDraft((s) => ({
                                    ...s,
                                    customModels: s.customModels.filter((m) => m !== slug)
                                  }))
                                }
                                className="text-[#867C6E] hover:text-[#D95D39] cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Provider Environment Variables (T3 Code providers.instances[].environment) */}
                    <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-3.5">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                        Launch Environment Variables
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#867C6E]">
                        Injected when probing or running {activeCard.name} (e.g. gateway URLs, Bedrock/Vertex flags).
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          value={newEnvName}
                          onChange={(e) => setNewEnvName(e.target.value)}
                          placeholder="VAR_NAME"
                          className="h-8 rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-2.5 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39] sm:col-span-5"
                        />
                        <input
                          value={newEnvValue}
                          onChange={(e) => setNewEnvValue(e.target.value)}
                          placeholder="value"
                          className="h-8 rounded-lg border border-[#DFD7C7] bg-[#FAF7F2] px-2.5 font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39] sm:col-span-5"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="sm:col-span-2"
                          onClick={() => {
                            const name = newEnvName.trim();
                            if (!name || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return;
                            setSettingsDraft((s) => ({
                              ...s,
                              environment: [
                                ...s.environment.filter((e) => e.name !== name),
                                { name, value: newEnvValue }
                              ]
                            }));
                            setNewEnvName('');
                            setNewEnvValue('');
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </Button>
                      </div>
                      {settingsDraft.environment.length > 0 && (
                        <div className="mt-2.5 space-y-1.5">
                          {settingsDraft.environment.map((item) => (
                            <div
                              key={item.name}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] px-2.5 py-1.5 font-mono text-[11px]"
                            >
                              <div className="min-w-0 truncate text-[#1F1C18]">
                                <span className="font-semibold">{item.name}</span>=
                                <span className="text-[#5F574C]">
                                  {/KEY|TOKEN|SECRET|PASS/i.test(item.name) ? '••••••••' : item.value}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setSettingsDraft((s) => ({
                                    ...s,
                                    environment: s.environment.filter((e) => e.name !== item.name)
                                  }))
                                }
                                className="shrink-0 text-[#867C6E] hover:text-[#D95D39] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {actionError && (
                      <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                        {actionError}
                      </div>
                    )}
                    {actionNotice && (
                      <div className="rounded-xl border border-[#3D7A6E]/35 bg-[#3D7A6E]/10 px-3.5 py-2.5 font-mono text-xs text-[#2A5E54]">
                        ✓ {actionNotice}
                      </div>
                    )}

                    {/* Save & Reset Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DFD7C7] pt-3.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={savingSettings}
                        onClick={() => void handleResetProviderSettings()}
                        className="gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
                      </Button>
                      <Button
                        type="button"
                        variant="accent"
                        size="md"
                        disabled={savingSettings}
                        onClick={() => void handleSaveProviderSettings()}
                        className="gap-1.5 px-5 font-semibold"
                      >
                        {savingSettings ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        Save Connectivity Settings
                      </Button>
                    </div>
                  </div>
                )}

                {detailTab === 'headless' && (
                  <AcpHeadlessPanel projectId={projectId ?? null} />
                )}

                {detailTab === 'diagnostics' && (
                  <div className="space-y-4">
                    {/* 5-Hop T3 Code Connection Diagnosis */}
                    <div className="rounded-xl border border-[#DFD7C7] bg-[#FCFBF8] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                            T3 Code Multi-Hop Connection Diagnosis
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-[#1F1C18]">
                            {diagnoses[activeCard.id]?.headline ??
                              `Run a 5-hop check on ${activeCard.name} binary, auth, and HyperFrames MCP.`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            disabled={wiringId === activeCard.id}
                            onClick={() => void handleWireMcp(activeCard.id)}
                          >
                            <Wrench className="h-3 w-3 text-[#3D7A6E]" />
                            Re-wire MCP Config
                          </Button>
                          <Button
                            type="button"
                            variant="accent"
                            size="xs"
                            disabled={diagnosingId === activeCard.id}
                            onClick={() => void handleRunDiagnosis(activeCard.id)}
                          >
                            {diagnosingId === activeCard.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Activity className="h-3 w-3" />
                            )}
                            Run Diagnosis
                          </Button>
                        </div>
                      </div>

                      {diagnoses[activeCard.id] && (
                        <div className="mt-3.5 space-y-2">
                          {diagnoses[activeCard.id]!.hops.map((hop) => (
                            <div
                              key={hop.id}
                              className="flex items-start gap-2.5 rounded-lg border border-[#EAE3D5] bg-[#FAF7F2] px-3 py-2 text-xs"
                            >
                              {hop.status === 'ok' ? (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#3D7A6E]" />
                              ) : hop.status === 'failed' ? (
                                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C84327]" />
                              ) : (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9822B]" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[#1F1C18]">{hop.label}</div>
                                <div className="font-mono text-[11px] text-[#5F574C]">{hop.detail}</div>
                                {hop.remediation && (
                                  <div className="mt-1 text-[11px] font-medium text-[#A93C1E]">
                                    Fix: {hop.remediation}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Global Connectivity Preferences */}
                    <div className="rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-4 space-y-3">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5F574C]">
                        Global Agent Connectivity Settings
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold text-[#1F1C18]">
                            Auto-wire HyperFrames MCP on connect
                          </div>
                          <div className="text-[11px] text-[#5F574C]">
                            Automatically registers {mcpUrl} into {MCP_PATHS[activeCard.id] ?? 'native MCP config'}.
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={globalSettings.autoWireMcpOnConnect}
                          onClick={() =>
                            void handleSaveGlobalSettings({
                              autoWireMcpOnConnect: !globalSettings.autoWireMcpOnConnect
                            })
                          }
                          className={cn(
                            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer',
                            globalSettings.autoWireMcpOnConnect
                              ? 'border-[#3D7A6E] bg-[#3D7A6E]'
                              : 'border-[#CEC3AE] bg-[#DFD7C7]'
                          )}
                        >
                          <span
                            className={cn(
                              'inline-block h-4 w-4 rounded-full bg-[#FAF7F2] shadow-xs transition-transform',
                              globalSettings.autoWireMcpOnConnect ? 'translate-x-5' : 'translate-x-1'
                            )}
                          />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DFD7C7] pt-3">
                        <div>
                          <div className="text-xs font-semibold text-[#1F1C18]">
                            Provider Health Probe Interval
                          </div>
                          <div className="text-[11px] text-[#5F574C]">
                            Seconds between background CLI status checks (10–600s).
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={10}
                            max={600}
                            value={globalSettings.healthCheckIntervalSeconds}
                            onChange={(e) =>
                              void handleSaveGlobalSettings({
                                healthCheckIntervalSeconds: Number(e.target.value) || 60
                              })
                            }
                            className="h-8 w-20 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 text-center font-mono text-xs text-[#1F1C18] outline-none focus:border-[#D95D39]"
                          />
                          <span className="font-mono text-xs text-[#5F574C]">sec</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Always-Visible Pinned Dark Roast MCP Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[#3A332C] bg-[#211D19] px-4 py-3 text-xs text-[#F3EFE6] sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[#A69C8E]">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#D95D39]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#3D7A6E]" />
              HyperFrames MCP
            </span>
            <code className="max-w-full truncate rounded-md border border-[#3A332C] bg-[#2B2621] px-2 py-0.5 font-mono text-[11px] text-[#FAF7F2]">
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
              {copiedKey === 'mcp' ? 'Copied' : 'Copy Endpoint'}
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
