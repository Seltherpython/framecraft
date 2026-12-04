import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from '../config.js';
import type { AgentProviderId } from './contracts.js';

export interface StoredOAuthCredentials {
  providerId: AgentProviderId;
  clientId?: string;
  accessToken: string;
  refreshToken?: string | null;
  idToken?: string;
  issuer?: string;
  expiresAt: number;
  scopes: string[];
  subject?: string;
  email?: string | null;
  planLabel?: string;
  updatedAt: string;
}

export interface StoredRegistrationProfile {
  clientId: string;
  subject?: string;
  email?: string | null;
  redirectUri?: string;
  sharingEnabled?: boolean;
}

export interface StoredProviderMetadata {
  connected?: boolean;
  selectedModel?: string;
  customEndpoint?: string;
  tunnelUrl?: string;
  registrationProfiles?: StoredRegistrationProfile[];
  lastClientId?: string | null;
}

/**
 * Local 0o600 credential & profile store adapted from T3 Code's ProviderCredentialStore.
 * Credentials stay strictly on local disk and are never serialized to web clients.
 */
export class ProviderCredentialStore {
  private dir: string;
  private metaPath: string;

  constructor(baseDir?: string) {
    this.dir = path.join(baseDir ?? path.join(getDataDir(), 'agents'), 'credentials');
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.metaPath = path.join(this.dir, 'metadata.json');
  }

  private credFile(providerId: AgentProviderId): string {
    return path.join(this.dir, `${providerId}.oauth.json`);
  }

  readCredentials(providerId: AgentProviderId): StoredOAuthCredentials | null {
    const file = this.credFile(providerId);
    if (!fs.existsSync(file)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as StoredOAuthCredentials;
      if (!parsed || typeof parsed.accessToken !== 'string') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  writeCredentials(creds: StoredOAuthCredentials): void {
    const file = this.credFile(creds.providerId);
    fs.writeFileSync(file, JSON.stringify(creds, null, 2), { mode: 0o600 });
  }

  clearCredentials(providerId: AgentProviderId): void {
    const file = this.credFile(providerId);
    if (fs.existsSync(file)) {
      try {
        fs.unlinkSync(file);
      } catch {
        // Ignore cleanup race
      }
    }
  }

  readAllMetadata(): Record<string, StoredProviderMetadata> {
    if (!fs.existsSync(this.metaPath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.metaPath, 'utf8')) as Record<string, StoredProviderMetadata>;
    } catch {
      return {};
    }
  }

  readMetadata(providerId: AgentProviderId): StoredProviderMetadata {
    return this.readAllMetadata()[providerId] ?? {};
  }

  updateMetadata(providerId: AgentProviderId, patch: Partial<StoredProviderMetadata>): StoredProviderMetadata {
    const all = this.readAllMetadata();
    const next: StoredProviderMetadata = { ...all[providerId], ...patch };
    all[providerId] = next;
    fs.writeFileSync(this.metaPath, JSON.stringify(all, null, 2), { mode: 0o600 });
    return next;
  }
}
