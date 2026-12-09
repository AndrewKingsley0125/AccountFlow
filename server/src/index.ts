import { config } from './config';
import { createApp } from './app';
import { prisma } from './lib/prisma';
import { bootstrap } from './lib/bootstrap';

async function main() {
  try {
    await prisma.$connect();
  } catch (err) {
    console.error('❌ Could not connect to MySQL. Check DATABASE_URL in server/.env and that MySQL is running.');
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }

  try {
    await bootstrap();
  } catch (err) {
    console.error('Bootstrap failed:', err instanceof Error ? err.message : err);
    if (config.isProd) {
      await prisma.$disconnect();
      process.exit(1);
    }
  }

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    console.log(`✅ AccountFlow API listening on http://localhost:${config.PORT}`);
    if (config.emailDevMode) console.log('   EMAIL_DEV_MODE is on – verification codes are returned in API responses.');
  });

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
