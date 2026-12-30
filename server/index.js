require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(__dirname, '..', 'prisma', 'dev.db')}`;
}
const express = require('express');
const cors = require('cors');
const { UPLOAD_DIR } = require('./middleware/upload');
const { startExpireJob } = require('./services/expireService');

const authRoutes = require('./routes/auth');
const publicRoutes = require('./routes/public');
const donorRoutes = require('./routes/donor');
const ngoRoutes = require('./routes/ngo');
const recipientRoutes = require('./routes/recipient');
const adminRoutes = require('./routes/admin');
const sharedRoutes = require('./routes/shared');
const aiRoutes = require('./routes/ai');
const compostingRoutes = require('./routes/composting');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'FoodBridge API' });
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/donor', donorRoutes);
app.use('/api/ngo', ngoRoutes);
app.use('/api/recipient', recipientRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/composting', compostingRoutes);
app.use('/api', sharedRoutes);

const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    return res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again soon.' });
});

app.listen(PORT, () => {
  console.log(`FoodBridge API running on http://localhost:${PORT}`);
  startExpireJob(60000);
});
