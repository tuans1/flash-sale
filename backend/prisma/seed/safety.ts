const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
export const ALLOW_REMOTE_FLAG = 'SEED_ALLOW_REMOTE_DATABASE';

/**
 * Refuses to touch anything but a local development or test database, and
 * returns its URL. Reset deletes every row, so a wrong DATABASE_URL must fail
 * here rather than wipe real data. Error messages never include the URL: it
 * holds credentials.
 */
export function assertSafeDatabase(env: NodeJS.ProcessEnv): string {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed or reset: NODE_ENV is "production"');
  }

  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('DATABASE_URL must be a valid URL');
  }

  if (!LOCAL_HOSTS.has(host) && env[ALLOW_REMOTE_FLAG] !== 'true') {
    throw new Error(
      'Refusing to seed or reset a non-local database host. For a disposable ' +
        `dev/test database (e.g. a Docker service), set ${ALLOW_REMOTE_FLAG}=true`,
    );
  }

  return url;
}
