import { hash } from "bcryptjs";
import { db } from "../../src/lib/db";

(async () => {
  const email = process.argv[2];
  const newPassword = process.argv[3];
  if (!email || !newPassword) {
    console.error("usage: tsx scripts/admin/reset-password.ts <email> <new-password>");
    process.exit(2);
  }
  const passwordHash = await hash(newPassword, 12);
  const updated = await db.user.update({
    where: { email },
    data: { passwordHash },
    select: { id: true, email: true, role: true },
  });
  console.log("reset:", updated);
  await db.$disconnect();
})();
