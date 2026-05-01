import { db } from "../../src/lib/db";
(async () => {
  const email = process.argv[2];
  const role = process.argv[3] as "STUDENT" | "PROFESSOR" | "MASTERALP_STAFF";
  if (!email || !role) { console.error("usage: tsx flip-role.ts <email> <role>"); process.exit(2); }
  const u = await db.user.update({ where: { email }, data: { role }, select: { id: true, role: true } });
  console.log("flipped:", u);
  await db.$disconnect();
})();
