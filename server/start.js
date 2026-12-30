const { execSync } = require('node:child_process');
const path = require('node:path');

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, '..', 'prisma', 'dev.db')}`;
}

execSync('npx prisma db push --skip-generate', {
  stdio: 'inherit',
  env: process.env,
});

require('./index');
