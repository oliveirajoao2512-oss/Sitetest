export interface Env {
  DB: D1Database;
  REALTIME: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Token de instalação (secret). Só é usado na tela de primeiro acesso. */
  SETUP_TOKEN?: string;
  /** Repetições do hash de senha (wrangler.jsonc > vars). */
  PBKDF2_ITERATIONS?: string;
}

export interface AppUser {
  id: string;
  family_id: string;
  name: string;
  login: string;
  color: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { user: AppUser; sessionHash: string };
};

export const FAMILY_ID = 'familia';
