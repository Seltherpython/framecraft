"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Terminal,
  Wrench
} from 'lucide-react';
import { cn } from '../lib/cn';

type PermissionMode = 'supervised' | 'auto-accept-edits' | 'auto' | 'full-access';

type AcpProviderStatus = {
  id: string;
  name: string;
  tagline: string;
  transport: 'acp-stdio' | 'codex-app-server';
  installed: boolean;
  source: 'override' | 'managed' | 'path' | 'none';
  binaryPath: string | null;
  version: string | null;
  npmPackage: string;
  helpUrl: string;
  error?: string;
};

type AcpSessionSummary = {
  projectId: string;
  providerId: string;
  transport: string;
  agentName: string;
  startedAt: string;
  sessionId: string | null;
  authMethods: Array<{ id: string; name: string; description?: string }>;
  authStatus?: 'unknown' | 'logged-in' | 'logged-out';
};

const PERMISSION_MODES: Array<{ id: PermissionMode; label: string; hint: string }> = [
  { id: 'supervised', label: 'Supervised', hint: 'Every tool call needs your approval.' },
  { id: 'auto-accept-edits', label: 'Auto-accept edits', hint: 'File edits run freely, everything else asks.' },
  { id: 'auto', label: 'Auto', hint: 'Runs tools without prompting, blocks destructive ones.' },
  { id: 'full-access', label: 'Full access', hint: 'No prompts at all. Use only in trusted repos.' }
];

const SOURCE_LABEL: Record<AcpProviderStatus['source'], string> = {
  override: 'Custom path',
  managed: 'Managed install',
  path: 'On PATH',
  none: 'Not installed'
};

/**
 * Live headless-agent console. Unlike the auth tab, everything here talks to a
 * real ACP process: connecting spawns the adapter, prompting streams actual
 * `session/update` traffic, and permission requests block on your answer.
 */
export function AcpHeadlessPanel({
  projectId,
  onActivity
}: {
  projectId: string | null;
  onActivity?: () => void;
}) {
  const [providers, setProviders] = useState<AcpProviderStatus[]>([]);
  const [sessions, setSessions] = useState<AcpSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [permissionMode, setPermissionMode] = useState<PermissionMode>('supervised');
  const [promptText, setPromptText] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/acp/providers');
      if (!res.ok) throw new Error(`Provider probe failed (${res.status})`);
      const body = (await res.json()) as { providers: AcpProviderStatus[]; sessions: AcpSessionSummary[] };
      setProviders(body.providers);
      setSessions(body.sessions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeSession = useMemo(
    () => (projectId ? sessions.find((s) => s.projectId === projectId) ?? null : null),
    [projectId, sessions]
  );

  const connectedProvider = useMemo(
    () => (activeSession ? providers.find((p) => p.id === activeSession.providerId) ?? null : null),
    [activeSession, providers]
  );

  const install = async (provider: AcpProviderStatus) => {
    setBusyId(provider.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/acp/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: provider.id })
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; version?: string };
      if (!res.ok || !body.ok) throw new Error(body.error ?? `Install failed (${res.status})`);
      setNotice(`Installed ${provider.name}${body.version ? ` ${body.version}` : ''}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const connect = async (provider: AcpProviderStatus) => {
    if (!projectId) {
      setError('Open a project first — headless sessions attach per project.');
      return;
    }
    setConnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/acp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, providerId: provider.id, permissionMode })
      });
      const body = (await res.json()) as { error?: string; agentName?: string; sessionId?: string };
      if (!res.ok) throw new Error(body.error ?? `Connect failed (${res.status})`);
      setNotice(`${body.agentName ?? provider.name} connected (session ${body.sessionId ?? 'n/a'}).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    if (!projectId) return;
    setConnecting(true);
    try {
      const res = await fetch('/api/acp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId })
      });
      if (!res.ok) throw new Error(`Disconnect failed (${res.status})`);
      setNotice('Session closed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const signedOut = activeSession?.authStatus === 'logged-out';

  const sendPrompt = async () => {
    if (!projectId || !promptText.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/acp/prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, prompt: promptText.trim() })
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Prompt failed (${res.status})`);
      setPromptText('');
      onActivity?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const cancelTurn = async () => {
    if (!projectId) return;
    try {
      await fetch('/api/acp/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId })
      });
    } catch {
      // Cancelling is best-effort; the turn also settles on its own.
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[#D95D39]" />
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5F574C]">
            Headless ACP agents
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-1.5 font-mono text-[10px] font-semibold text-[#5F574C] transition-colors hover:text-[#1F1C18] disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
          Re-probe
        </button>
      </div>

      <p className="font-mono text-[10.5px] leading-relaxed text-[#867C6E]">
        Each agent runs as a real subprocess speaking the Agent Client Protocol over stdio. FrameCraft mounts a
        local MCP server into the session, so the agent edits your project through the same tools the web UI uses.
      </p>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E8B4A0] bg-[#FBEDE7] px-3 py-2 font-mono text-[10.5px] text-[#8C3A1E]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-[#BFD8B8] bg-[#EEF6EA] px-3 py-2 font-mono text-[10.5px] text-[#3F6B33]">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-1.5">
        {providers.map((provider) => {
          const isActive = activeSession?.providerId === provider.id;
          return (
            <div
              key={provider.id}
              className={cn(
                'rounded-xl border px-3 py-2.5 transition-colors',
                isActive ? 'border-[#D95D39]/40 bg-[#FBEDE7]' : 'border-[#DFD7C7] bg-[#FCFBF8]'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-mono text-[11.5px] font-semibold text-[#1F1C18]">
                      {provider.name}
                    </span>
                    {isActive && (
                      <span className="rounded-full bg-[#D95D39] px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-wide text-[#FCFBF8]">
                        live
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-[#867C6E]">{provider.tagline}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[9.5px] text-[#A69A88]">
                    <span>{provider.transport}</span>
                    <span>·</span>
                    <span className={provider.installed ? 'text-[#3F6B33]' : undefined}>
                      {SOURCE_LABEL[provider.source]}
                    </span>
                    {provider.version && (
                      <>
                        <span>·</span>
                        <span>v{provider.version}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {!provider.installed && provider.npmPackage && (
                    <button
                      type="button"
                      onClick={() => void install(provider)}
                      disabled={busyId === provider.id}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DFD7C7] bg-[#F3EFE6] px-2 py-1 font-mono text-[10px] font-semibold text-[#5F574C] transition-colors hover:text-[#1F1C18] disabled:opacity-50"
                    >
                      {busyId === provider.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wrench className="h-3 w-3" />
                      )}
                      Install
                    </button>
                  )}
                  {provider.installed && !isActive && (
                    <button
                      type="button"
                      onClick={() => void connect(provider)}
                      disabled={connecting || !projectId}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#1F1C18] px-2 py-1 font-mono text-[10px] font-semibold text-[#FCFBF8] transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      {connecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                      Connect
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!projectId && (
        <div className="rounded-lg border border-dashed border-[#DFD7C7] px-3 py-2 font-mono text-[10px] text-[#867C6E]">
          Open a project to attach a headless session.
        </div>
      )}

      {activeSession && (
        <div className="space-y-2 rounded-xl border border-[#DFD7C7] bg-[#F3EFE6] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F574C]">
              {connectedProvider?.name ?? activeSession.providerId} · session
            </div>
            <button
              type="button"
              onClick={() => void disconnect()}
              className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] font-semibold text-[#8C3A1E] hover:underline"
            >
              <Square className="h-3 w-3" />
              Close
            </button>
          </div>

          <div className="font-mono text-[9.5px] text-[#A69A88]">
            {activeSession.sessionId ?? 'no session id yet'} · started{' '}
            {new Date(activeSession.startedAt).toLocaleTimeString()}
          </div>

          {signedOut && (
            <div className="flex items-start gap-2 rounded-lg border border-[#E8C79A] bg-[#FBF3E6] px-2.5 py-2 font-mono text-[10px] text-[#8C5A1E]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                This agent reports no credentials. Sign in with its own CLI, then reconnect — prompts are blocked
                until then.
              </span>
            </div>
          )}

          <textarea
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void sendPrompt();
              }
            }}
            rows={3}
            placeholder="Ask the agent to build or revise the video…"
            className="w-full resize-none rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2.5 py-2 font-mono text-[11px] text-[#1F1C18] outline-none placeholder:text-[#A69A88] focus:border-[#D95D39]/50"
          />

          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] text-[#A69A88]">⌘/Ctrl + Enter to send</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void cancelTurn()}
                className="cursor-pointer rounded-lg border border-[#DFD7C7] bg-[#FCFBF8] px-2 py-1 font-mono text-[10px] font-semibold text-[#5F574C] hover:text-[#1F1C18]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void sendPrompt()}
                disabled={sending || !promptText.trim() || signedOut}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#D95D39] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#FCFBF8] transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                Send
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5F574C]">
          Permission mode
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PERMISSION_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              title={mode.hint}
              onClick={() => setPermissionMode(mode.id)}
              className={cn(
                'cursor-pointer rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors',
                permissionMode === mode.id
                  ? 'border-[#D95D39]/50 bg-[#FBEDE7] text-[#8C3A1E]'
                  : 'border-[#DFD7C7] bg-[#FCFBF8] text-[#5F574C] hover:text-[#1F1C18]'
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <p className="font-mono text-[9.5px] leading-relaxed text-[#A69A88]">
          {PERMISSION_MODES.find((m) => m.id === permissionMode)?.hint} Applies the next time you connect.
        </p>
      </div>
    </div>
  );
}
