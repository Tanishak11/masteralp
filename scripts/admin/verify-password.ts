import { compare } from "bcryptjs";
import { db } from "../../src/lib/db";

(async () => {
  const email = process.argv[2];
  const password = process.argv[3];
  if (!email || !password) {
    console.error("usage: tsx scripts/admin/verify-password.ts <email> <password>");
    process.exit(2);
  }
  const u = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, passwordHash: true },
  });
  if (!u) {
    console.log("NOT FOUND");
    process.exit(1);
  }
  console.log("hash prefix:", u.passwordHash.slice(0, 10));
  const ok = await compare(password, u.passwordHash);
  console.log("compare result:", ok);
  console.log("DATABASE_URL host:", new URL(process.env.DATABASE_URL!).host);
  await db.$disconnect();
})();
