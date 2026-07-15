import { AuthError, type RayfinClient } from '@microsoft/rayfin-client';

import type { CraftAppSchema } from '../../rayfin/data/schema';

import { type AuthUser, type IAuthService, toAuthUser } from './IAuthService';

// Local-dev fixture credentials. The bundled local backend ships without
// Fabric/Entra, so this auth service signs in with a shared dev account.
// These values only ever reach a developer's local machine — never use
// them in production.
const MOCK_EMAIL = 'dev@contoso.com';
const MOCK_PASSWORD = 'LocalDev!Pass123';

/**
 * Local-development auth service. Used when the API URL targets localhost.
 *
 * Signs into the bundled local backend with a fixed email/password — no
 * Fabric/Entra wiring required. If the dev account does not exist yet on
 * the local backend, it is created on first sign-in.
 */
export class MockAuthService implements IAuthService {
  readonly fabricAuthEnabled = false;

  constructor(private readonly client: RayfinClient<CraftAppSchema>) {}

  async signIn(): Promise<AuthUser> {
    const auth = this.client.auth;

    // Try sign-in. If the credentials are rejected (also how the backend
    // reports "user does not exist") create the account and retry. When no
    // local backend is running at all (e.g. Docker unavailable), fall back
    // to a fully offline dev identity — the local sandbox game mode doesn't
    // need a backend.
    try {
      await auth.signIn({ email: MOCK_EMAIL, password: MOCK_PASSWORD });
    } catch (err) {
      if (err instanceof AuthError && err.code === 'INVALID_GRANT') {
        await auth.signUp({ email: MOCK_EMAIL, password: MOCK_PASSWORD });
        await auth.signIn({ email: MOCK_EMAIL, password: MOCK_PASSWORD });
      } else if (err instanceof AuthError) {
        throw err;
      } else {
        console.warn(
          'Local backend unreachable — using offline dev identity.',
          err
        );
        this.offlineUser = {
          id: 'offline-dev',
          email: MOCK_EMAIL,
          name: 'dev',
        };
        return this.offlineUser;
      }
    }

    const session = auth.getSession();
    if (!session.isAuthenticated || !session.user) {
      throw new Error('Local mock sign-in failed to establish a session.');
    }
    return toAuthUser(session.user);
  }

  private offlineUser: AuthUser | null = null;

  async signOut(): Promise<void> {
    this.offlineUser = null;
    try {
      await this.client.auth.signOut();
    } catch {
      // Offline mode — nothing to clean up server-side.
    }
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    if (this.offlineUser) return this.offlineUser;
    const session = this.client.auth.getSession();
    if (!session.isAuthenticated || !session.user) return null;
    return toAuthUser(session.user);
  }

  async initEmbeddedAuth(): Promise<AuthUser | null> {
    // Embedded Fabric flow is not used in local-dev mode.
    return null;
  }
}
