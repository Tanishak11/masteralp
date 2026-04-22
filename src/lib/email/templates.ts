const BRAND = "MasterAlp";
const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";

function layout(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #18181b; margin: 0; padding: 0; background: #fafafa; }
    .container { max-width: 560px; margin: 0 auto; padding: 32px 24px; }
    .card { background: #fff; border-radius: 12px; border: 1px solid #e4e4e7; padding: 32px; }
    .logo { font-size: 20px; font-weight: 700; color: #09090b; margin-bottom: 24px; }
    .btn { display: inline-block; padding: 10px 24px; background: #09090b; color: #fafafa; border-radius: 8px; text-decoration: none; font-weight: 500; font-size: 14px; }
    .footer { text-align: center; font-size: 12px; color: #a1a1aa; margin-top: 24px; }
    h2 { margin: 0 0 16px; font-size: 18px; }
    p { margin: 0 0 16px; color: #3f3f46; font-size: 14px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="logo">${BRAND}</div>
      ${content}
    </div>
    <div class="footer">
      <p>${BRAND} &mdash; Adaptive Learning Platform</p>
    </div>
  </div>
</body>
</html>`.trim();
}

export function interventionEmail(params: {
  studentName: string;
  professorName: string;
  courseCode: string;
  title: string;
  message?: string;
}) {
  const html = layout(`
    <h2>New message from your professor</h2>
    <p>Hi ${params.studentName},</p>
    <p><strong>${params.professorName}</strong> sent you a message in <strong>${params.courseCode}</strong>:</p>
    <p style="background: #f4f4f5; padding: 16px; border-radius: 8px; color: #18181b;">
      <strong>${params.title}</strong><br/>
      ${params.message || ""}
    </p>
    <p><a href="${BASE_URL}/student/messages" class="btn">View message</a></p>
  `);

  return {
    subject: `[${params.courseCode}] ${params.title}`,
    html,
    text: `${params.professorName} sent you a message in ${params.courseCode}: ${params.title}. ${params.message || ""}`,
  };
}

export function retakeApprovedEmail(params: {
  studentName: string;
  assessmentTitle: string;
  courseCode: string;
}) {
  const html = layout(`
    <h2>Retake approved</h2>
    <p>Hi ${params.studentName},</p>
    <p>Your retake request for <strong>${params.assessmentTitle}</strong> in <strong>${params.courseCode}</strong> has been approved.</p>
    <p><a href="${BASE_URL}/student/retakes" class="btn">Start retake</a></p>
  `);

  return {
    subject: `Retake approved: ${params.assessmentTitle}`,
    html,
    text: `Your retake for ${params.assessmentTitle} in ${params.courseCode} has been approved.`,
  };
}

export function weeklyDigestEmail(params: {
  studentName: string;
  streakDays: number;
  missionsCompleted: number;
  assessmentsTaken: number;
}) {
  const html = layout(`
    <h2>Your weekly summary</h2>
    <p>Hi ${params.studentName}, here's what you accomplished this week:</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr>
        <td style="padding: 12px; background: #f4f4f5; border-radius: 8px 0 0 8px; text-align: center;">
          <div style="font-size: 24px; font-weight: 700;">${params.streakDays}</div>
          <div style="font-size: 12px; color: #71717a;">Day streak</div>
        </td>
        <td style="padding: 12px; background: #f4f4f5; text-align: center;">
          <div style="font-size: 24px; font-weight: 700;">${params.missionsCompleted}</div>
          <div style="font-size: 12px; color: #71717a;">Missions</div>
        </td>
        <td style="padding: 12px; background: #f4f4f5; border-radius: 0 8px 8px 0; text-align: center;">
          <div style="font-size: 24px; font-weight: 700;">${params.assessmentsTaken}</div>
          <div style="font-size: 12px; color: #71717a;">Assessments</div>
        </td>
      </tr>
    </table>
    <p><a href="${BASE_URL}/student/dashboard" class="btn">Continue learning</a></p>
  `);

  return {
    subject: `Your week in review — ${params.streakDays} day streak`,
    html,
    text: `Hi ${params.studentName}, this week: ${params.streakDays} day streak, ${params.missionsCompleted} missions completed, ${params.assessmentsTaken} assessments taken.`,
  };
}

export function verifyEmailEmail(name: string, verifyUrl: string) {
  const html = layout(`
    <h2>Verify your email address</h2>
    <p>Hi ${name},</p>
    <p>Welcome to ${BRAND}! Please confirm your email address so we know it&rsquo;s really you. This link expires in 24 hours.</p>
    <p style="text-align: center; margin: 24px 0;">
      <a href="${verifyUrl}" class="btn">Verify email</a>
    </p>
    <p style="font-size: 12px; color: #71717a;">If you didn&rsquo;t create an account, you can safely ignore this email.</p>
    <p style="font-size: 12px; color: #a1a1aa; word-break: break-all;">Or copy this link: ${verifyUrl}</p>
  `);

  return {
    subject: `Verify your ${BRAND} email`,
    html,
    text: `Hi ${name}, please verify your email by visiting: ${verifyUrl} — This link expires in 24 hours. If you didn't create an account, ignore this email.`,
  };
}

export function passwordResetEmail(name: string, resetUrl: string) {
  const html = layout(`
    <h2>Reset your password</h2>
    <p>Hi ${name},</p>
    <p>We received a request to reset your password. Click the button below to choose a new one. This link expires in 1 hour.</p>
    <p style="text-align: center; margin: 24px 0;">
      <a href="${resetUrl}" class="btn">Reset password</a>
    </p>
    <p style="font-size: 12px; color: #71717a;">If you didn't request this, you can safely ignore this email. Your password won't change until you create a new one.</p>
    <p style="font-size: 12px; color: #a1a1aa; word-break: break-all;">Or copy this link: ${resetUrl}</p>
  `);

  return {
    subject: "Reset your password",
    html,
    text: `Hi ${name}, reset your password using this link: ${resetUrl} — This link expires in 1 hour. If you didn't request this, ignore this email.`,
  };
}

export function assessmentGradedEmail(params: {
  studentName: string;
  assessmentTitle: string;
  courseCode: string;
  percentage: number;
}) {
  const html = layout(`
    <h2>Assessment graded</h2>
    <p>Hi ${params.studentName},</p>
    <p>Your submission for <strong>${params.assessmentTitle}</strong> in <strong>${params.courseCode}</strong> has been graded.</p>
    <p style="background: #f4f4f5; padding: 16px; border-radius: 8px; text-align: center;">
      <span style="font-size: 32px; font-weight: 700;">${Math.round(params.percentage)}%</span>
    </p>
    <p><a href="${BASE_URL}/student/assessments" class="btn">View results</a></p>
  `);

  return {
    subject: `Graded: ${params.assessmentTitle} — ${Math.round(params.percentage)}%`,
    html,
    text: `Your assessment ${params.assessmentTitle} in ${params.courseCode} has been graded: ${Math.round(params.percentage)}%.`,
  };
}

export function professorApprovedEmail(name: string) {
  const html = layout(`
    <h2>You're approved</h2>
    <p>Hi ${name},</p>
    <p>Welcome aboard. Your MasterAlp professor account has been approved by an administrator. You can now sign in, subscribe, and start building your courses.</p>
    <p><a href="${BASE_URL}/login" class="btn">Sign in</a></p>
  `);

  return {
    subject: "Your MasterAlp professor account is approved",
    html,
    text: `Hi ${name}, your MasterAlp professor account has been approved. Sign in at ${BASE_URL}/login to continue.`,
  };
}

export function professorRejectedEmail(name: string, reason?: string) {
  const reasonBlock = reason
    ? `<p style="background: #fef2f2; padding: 16px; border-radius: 8px; color: #7f1d1d; border: 1px solid #fecaca;"><strong>Reason:</strong> ${reason}</p>`
    : "";
  const html = layout(`
    <h2>About your MasterAlp application</h2>
    <p>Hi ${name},</p>
    <p>Thanks for your interest in MasterAlp. After review, an administrator was not able to approve your professor account at this time.</p>
    ${reasonBlock}
    <p>If you believe this is in error, reply to this email or contact <a href="mailto:support@masteralp.com">support@masteralp.com</a>.</p>
  `);

  return {
    subject: "About your MasterAlp application",
    html,
    text: `Hi ${name}, your MasterAlp professor account was not approved.${reason ? ` Reason: ${reason}.` : ""} Contact support@masteralp.com if you believe this is in error.`,
  };
}

export function newProfessorPendingAdminEmail(params: {
  adminName: string;
  professorName: string;
  professorEmail: string;
}) {
  const html = layout(`
    <h2>A new professor is awaiting review</h2>
    <p>Hi ${params.adminName},</p>
    <p><strong>${params.professorName}</strong> (${params.professorEmail}) just registered as a professor and is waiting for admin approval before they can access the platform.</p>
    <p><a href="${BASE_URL}/admin/professor-approvals" class="btn">Review pending approvals</a></p>
  `);

  return {
    subject: `New professor pending review: ${params.professorName}`,
    html,
    text: `${params.professorName} (${params.professorEmail}) registered as a professor and is awaiting approval. Review at ${BASE_URL}/admin/professor-approvals`,
  };
}
