import { db } from "../../src/lib/db";
(async () => {
  const r = await db.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_name='users' AND column_name='handle'
  `;
  console.log("handle column present:", r.length > 0);
  // Also: does findUnique without select (the auth.ts shape) work now?
  const u = await db.user.findUnique({ where: { email: "karan.vazirani@sjsu.edu" } });
  console.log("findUnique no-select OK; user role:", u?.role, "handle:", u?.handle);
  await db.$disconnect();
})();
