import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

(async () => {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const db = new PrismaClient({ adapter });
  const u = await db.user.findUnique({
    where: { email: "student1@demo.edu" },
    select: { preferences: true },
  });
  console.log("Prefs:", JSON.stringify(u, null, 2));
  console.log("REQUIRE_EMAIL_VERIFICATION env:", process.env.REQUIRE_EMAIL_VERIFICATION);
  await db.$disconnect();
})();
