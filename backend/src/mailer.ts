import nodemailer from 'nodemailer';

// Settings are read when an email is sent, so .env is always loaded by then
function getTransporter() {
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  if (!user || !pass) return null;

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

function fromAddress(): string {
  return process.env.SMTP_FROM || process.env.SMTP_USER || '';
}

// Email 1: the OTP code
export async function sendOtpEmail(to: string, otp: string): Promise<void> {
  const transporter = getTransporter();

  // No Gmail settings in .env: print the OTP in the backend window (for testing)
  if (!transporter) {
    console.log(`[DEV] SMTP not set. OTP for ${to}: ${otp}`);
    return;
  }

  await transporter.sendMail({
    from: fromAddress(),
    to,
    subject: 'Your PIN reset code',
    text:
      `Your OTP to reset your PIN is ${otp}.\n\n` +
      `It is valid for 10 minutes and can be used only once.\n` +
      `Do not share this code with anyone.\n\n` +
      `If you did not ask for this, you can ignore this email.`,
  });
}

// Email 2: confirmation after the PIN is changed
export async function sendPinChangedEmail(to: string): Promise<void> {
  const transporter = getTransporter();

  if (!transporter) {
    console.log(`[DEV] SMTP not set. PIN changed email for ${to}`);
    return;
  }

  await transporter.sendMail({
    from: fromAddress(),
    to,
    subject: 'Your PIN was changed',
    text:
      `Your Plastic Scrap Platform PIN was changed just now.\n\n` +
      `If this was you, no action is needed.\n` +
      `If this was not you, please contact support right away.`,
  });
}