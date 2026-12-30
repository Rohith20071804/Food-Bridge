const { execSync } = require('node:child_process');
const path = require('node:path');

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, '..', 'prisma', 'dev.db')}`;
}

execSync('npx prisma db push --skip-generate', {
  stdio: 'inherit',
  env: process.env,
});

async function ensureSeededAndStart() {
  const prisma = require('./prisma');
  try {
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      console.log('Empty database detected — seeding FoodBridge demo data...');
      execSync('node prisma/seed.js', {
        stdio: 'inherit',
        env: process.env,
      });
    }
  } catch (err) {
    console.error('Auto-seed check failed:', err);
  } finally {
    await prisma.$disconnect();
  }

  require('./index');
}

ensureSeededAndStart();
