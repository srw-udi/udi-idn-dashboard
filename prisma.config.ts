import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // migrations use the direct (unpooled) connection
    url: process.env.DIRECT_URL,
  },
  migrations: { path: "prisma/migrations" },
});
