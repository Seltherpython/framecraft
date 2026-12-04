import type { CommandBus } from './commandBus.js';
import {
  ProviderAuthService,
  type AgentCardState,
  type AgentConnectionState,
  type AgentProviderId,
  type ProviderAuthResponse,
  type ProviderAuthState
} from './t3AgentConnect/index.js';

export type {
  AgentCardState,
  AgentConnectionState,
  AgentProviderId,
  ProviderAuthResponse,
  ProviderAuthState
};

/**
 * Facade delegating to the extracted T3 Code ProviderAuthService while preserving
 * backwards-compatibility with existing framecraft callers and tests.
 */
export class AgentInstallerService {
  readonly authService: ProviderAuthService;

  constructor(
    bus: CommandBus,
    installSkillFn: (agentId: string) => void,
    port = 4321
  ) {
    this.authService = new ProviderAuthService(bus, port, installSkillFn);
  }

  getSandboxDir(agentId: AgentProviderId): string {
    return this.authService.getSandboxDir(agentId);
  }

  resolveBinaryPath(agentId: string): string | null {
    return this.authService.resolveBinaryPath(agentId);
  }

  listAgentCards(): AgentCardState[] {
    return this.authService.listAgentCards();
  }

  async probeAll(): Promise<AgentCardState[]> {
    return this.authService.probeAll();
  }

  async probeOne(agentId: AgentProviderId) {
    return this.authService.probeOne(agentId);
  }

  async testConnection(agentId: AgentProviderId) {
    return this.authService.testConnection(agentId);
  }

  setModel(agentId: string, modelName: string): AgentCardState[] {
    return this.authService.setModel(agentId as AgentProviderId, modelName);
  }

  async connectAgent(
    agentId: string,
    opts?: { methodId?: string; returnUrl?: string }
  ): Promise<AgentCardState[]> {
    const res = await this.authService.startAuth({
      agentId: agentId as AgentProviderId,
      methodId: opts?.methodId,
      returnUrl: opts?.returnUrl
    });
    return res.cards;
  }

  async respondAuth(opts: {
    agentId: AgentProviderId;
    flowId?: string;
    response: ProviderAuthResponse;
  }) {
    return this.authService.respondAuth(opts);
  }

  async completeAuth(opts: {
    agentId: AgentProviderId;
    flowId?: string;
    callbackUrl: string;
  }) {
    return this.authService.completeAuth(opts);
  }

  async cancelAuth(agentId: AgentProviderId) {
    return this.authService.cancelAuth(agentId);
  }

  sendAuthInput(agentId: string, input: string): boolean {
    return this.authService.sendAuthInput(agentId, input);
  }

  disconnectAgent(agentId: string): AgentCardState[] {
    return this.authService.disconnectSync(agentId as AgentProviderId);
  }

  async logoutAgent(agentId: AgentProviderId): Promise<AgentCardState[]> {
    const res = await this.authService.logout(agentId);
    return res.cards;
  }
}
