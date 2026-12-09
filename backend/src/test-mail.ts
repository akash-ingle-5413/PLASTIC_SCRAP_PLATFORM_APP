import 'dotenv/config';
import { sendOtpEmail, sendPinChangedEmail } from './mailer';

async function main() {
  await sendOtpEmail('akashingle5413@gmail.com', '123456');
  await sendPinChangedEmail('akashingle5413@gmail.com');
  console.log('Done');
}

main().catch((err) => console.error('Mail test failed:', err));