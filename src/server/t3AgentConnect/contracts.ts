export type AgentProviderId =
  | 'codex'
  | 'claude'
  | 'opencode'
  | 'antigravity'
  | 'cursor'
  | 'arena';

export type ProviderAuthPhase =
  | 'idle'
  | 'starting'
  | 'waiting'
  | 'verifying'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export interface ProviderAuthMethod {
  id: string;
  name: string;
  description: string | null;
  type: 'agent' | 'terminal' | 'credentials';
  accountEmail?: string;
  canRemove?: boolean;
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
      outputOffset?: number;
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

export type ProviderAuthResponse =
  | {
      type: 'browser';
      action: 'accept' | 'decline';
    }
  | {
      type: 'terminal';
      data: string;
    }
  | {
      type: 'credentials';
      values: Record<string, string>;
    };

export interface ProviderAuthState {
  instanceId: AgentProviderId;
  phase: ProviderAuthPhase;
  flowId: string | null;
  authorizationUrl: string | null;
  expiresAt: string | null;
  message: string | null;
  methods?: ProviderAuthMethod[];
  interaction?: ProviderAuthInteraction | null;
  credentialOwner?: 'provider' | 'framecraft';
}

export interface ProviderAuthInfo {
  status: 'authenticated' | 'unauthenticated' | 'unknown';
  type?: string;
  label?: string;
  email?: string;
  endpoint?: string;
}

export interface ProviderProbeSnapshot {
  providerId: AgentProviderId;
  installed: boolean;
  binaryPath: string | null;
  version: string | null;
  status: 'ready' | 'warning' | 'error';
  auth: ProviderAuthInfo;
  models: string[];
  checkedAt: string;
  message?: string;
  mcpConfigured: boolean;
  latencyMs?: number;
}

export type AgentConnectionState =
  | 'not_installed'
  | 'installed'
  | 'installing'
  | 'authenticating'
  | 'connected'
  | 'error';

export type ProviderRuntimeMode = 'approval-required' | 'full-access';

export interface ProviderEnvVar {
  name: string;
  value: string;
}

// Per-provider agent connectivity settings extracted from T3 Code's
// ProviderSettingsForm & packages/provider-*/src/settings.ts.
export interface ProviderConnectivitySettings {
  enabled: boolean;
  binaryPath: string;
  configHomePath: string;
  launchArgs: string;
  serverUrl: string;
  runtimeMode: ProviderRuntimeMode;
  customModels: string[];
  environment: ProviderEnvVar[];
}

export interface GlobalConnectivitySettings {
  healthCheckIntervalSeconds: number;
  autoWireMcpOnConnect: boolean;
  defaultRuntimeMode: ProviderRuntimeMode;
}

export interface ConnectivitySettingsBundle {
  global: GlobalConnectivitySettings;
  providers: Record<AgentProviderId, ProviderConnectivitySettings>;
}

export interface ConnectionDiagnosisHop {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'failed' | 'unchecked';
  detail: string;
  remediation?: string;
}

export interface ConnectionDiagnosis {
  providerId: AgentProviderId;
  ok: boolean;
  headline: string;
  checkedAt: string;
  latencyMs: number;
  hops: ConnectionDiagnosisHop[];
}

export interface AgentCardState {
  id: AgentProviderId;
  name: string;
  tagline: string;
  npmPackage?: string;
  binaryName: string;
  status: AgentConnectionState;
  statusDetail: string;
  authUrl?: string;
  needsCodeInput?: boolean;
  selectedModel: string;
  models: string[];
  // Enriched T3 Code connection & connectivity settings fields
  version?: string | null;
  binaryPath?: string | null;
  auth?: ProviderAuthInfo;
  authState?: ProviderAuthState;
  methods?: ProviderAuthMethod[];
  mcpConfigured?: boolean;
  checkedAt?: string;
  settings?: ProviderConnectivitySettings;
  diagnosis?: ConnectionDiagnosis;
}
