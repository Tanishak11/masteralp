import { db } from "../../src/lib/db";

(async () => {
  const u = await db.user.findUnique({
    where: { email: "karan.vazirani@sjsu.edu" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      deletedAt: true,
      preferences: true,
      approvalStatus: true,
      createdAt: true,
      universityId: true,
    },
  });
  console.log("user:", JSON.stringify(u, null, 2));
  const totals = await db.user.groupBy({
    by: ["role"],
    _count: { _all: true },
  });
  console.log("by role:", totals);
  await db.$disconnect();
})();
