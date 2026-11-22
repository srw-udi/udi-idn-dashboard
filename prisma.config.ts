import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Same files as Next.js: .env.local first (local, not committed), then .env.
// A value found in the first file wins; variables already set in the shell win over both.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // migrations use the direct (unpooled) connection
    url: process.env.DIRECT_URL,
  },
  migrations: { path: "prisma/migrations" },
});
