import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/database/generated/prisma/client.js';
import { assertSafeDatabase } from './safety.js';

/**
 * Runs a CLI script with its own client: scripts run outside the Nest app and
 * its PrismaService. The database is validated before connecting, and failures
 * exit non-zero.
 */
export async function runWithSeedClient(
  body: (prisma: PrismaClient) => Promise<void>,
): Promise<void> {
  let prisma: PrismaClient | undefined;
  try {
    const connectionString = assertSafeDatabase(process.env);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    await body(prisma);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await prisma?.$disconnect();
  }
}

/**
 * Empties every application table in one statement, keeping the schema and the
 * migration history. Tables are discovered rather than listed, so tables added
 * by later migrations are reset too.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
  `;
  if (tables.length === 0) {
    throw new Error(
      'No tables to reset. Apply migrations first: pnpm db:deploy',
    );
  }

  const names = tables
    .map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`)
    .join(', ');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`,
  );
  console.log(`Reset ${tables.length} tables.`);
}
