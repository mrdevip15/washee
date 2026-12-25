import { defineConfig } from 'prisma/config';

// DATABASE_URL dibaca dari environment. Skrip lokal memuatnya dari .env lewat `node --env-file`.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
