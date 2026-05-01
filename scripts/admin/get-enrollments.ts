import { db } from "../../src/lib/db";
(async () => {
  const u = await db.user.findUnique({
    where: { email: "karan.vazirani@sjsu.edu" },
    select: { id: true },
  });
  if (!u) { console.log("no user"); return; }
  const e = await db.enrollment.findMany({
    where: { studentId: u.id },
    select: { courseId: true, course: { select: { code: true, title: true } } },
  });
  console.log(JSON.stringify(e, null, 2));
  await db.$disconnect();
})();
