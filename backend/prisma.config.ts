import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const databaseUrl = process.env.DATABASE_URL;
// Only needed where the user cannot CREATE DATABASE (managed hosts, `prisma dev`);
// otherwise `migrate dev` creates and drops a temporary shadow database itself.
const shadowDatabaseUrl = process.env.SHADOW_DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // `prisma db seed` runs this. Prisma 7 no longer seeds after `migrate dev`
    // or `migrate reset`; run `pnpm db:seed` (or `pnpm db:reseed`) instead.
    seed: 'tsx prisma/seed/seed.ts',
  },
  // `prisma generate` needs no database, so installs and CI builds without
  // DATABASE_URL still work; migrate commands report the missing URL themselves.
  ...(databaseUrl && { datasource: { url: databaseUrl, shadowDatabaseUrl } }),
});
