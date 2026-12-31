const express = require('express');
const prisma = require('../prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { expireOverdueDonations } = require('../services/expireService');

const router = express.Router();

const AREA_COORDS = {
  indiranagar: [12.9784, 77.6408],
  koramangala: [12.9352, 77.6245],
  jayanagar: [12.9308, 77.5838],
  whitefield: [12.9698, 77.75],
  'hsr layout': [12.9116, 77.6389],
  malleshwaram: [13.0031, 77.5643],
  basavanagudi: [12.9406, 77.5738],
  yelahanka: [13.1007, 77.5963],
};

function resolveCoords(lat, lng, area = '') {
  if (lat != null && lng != null && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))) {
    return { lat: Number(lat), lng: Number(lng) };
  }
  const key = String(area || '').trim().toLowerCase();
  const hit = Object.entries(AREA_COORDS).find(([k]) => key.includes(k));
  if (hit) return { lat: hit[1][0], lng: hit[1][1] };
  return { lat: 12.9716, lng: 77.5946 };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v == null || Number.isNaN(Number(v)))) return null;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

const COMPOST_HUBS = [
  {
    id: 'hub-1',
    name: 'GreenEarth Community Compost Hub',
    area: 'Indiranagar',
    hours: '7:00 AM – 7:00 PM',
    accepts: 'Fruit & vegetable scraps, stale bread, cooked rice/grains, coffee grounds',
    output: 'Organic garden compost for urban farms',
  },
  {
    id: 'hub-2',
    name: 'Koramangala Bio-Gas & Soil Center',
    area: 'Koramangala',
    hours: '8:00 AM – 8:00 PM',
    accepts: 'Spoiled cooked meals, dairy waste, bulk catering leftovers',
    output: 'Clean bio-gas & nutrient-rich fertilizer',
  },
  {
    id: 'hub-3',
    name: 'Malleshwaram Zero-Waste Pit',
    area: 'Malleshwaram',
    hours: '6:30 AM – 6:30 PM',
    accepts: 'Vegetable peels, spoiled produce, dry leaves & bakery waste',
    output: 'Community park mulch & soil conditioner',
  },
];

// GET /api/composting
router.get('/', async (_req, res) => {
  try {
    const [requests, agg, expiredDonations] = await Promise.all([
      prisma.compostRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      prisma.compostRequest.aggregate({
        _sum: { weightKg: true },
        _count: { id: true },
      }),
      prisma.donation.findMany({
        where: { status: 'Expired' },
        select: { id: true, code: true, foodName: true, quantity: true, unit: true, pickupArea: true },
        take: 5,
      }),
    ]);

    res.json({
      hubs: COMPOST_HUBS,
      requests,
      expiredSuggestions: expiredDonations,
      stats: {
        totalBatches: agg._count.id || 0,
        totalKgDiverted: Number((agg._sum.weightKg || 0).toFixed(1)),
      },
    });
  } catch (err) {
    console.error('Composting fetch error:', err);
    res.status(500).json({ error: 'Could not load composting data.' });
  }
});

// POST /api/composting
router.post('/', async (req, res) => {
  try {
    const {
      foodDescription = '',
      weightKg,
      area = '',
      method = 'Drop-off at Composting Hub',
      contactName = '',
      contactPhone = '',
    } = req.body || {};

    if (!foodDescription.trim()) {
      return res.status(400).json({ error: 'Please describe the food scraps or spoiled food.' });
    }
    const kg = Number(weightKg);
    if (!kg || kg <= 0) {
      return res.status(400).json({ error: 'Please enter a valid estimated weight in kg.' });
    }
    if (!area.trim()) {
      return res.status(400).json({ error: 'Please enter your area or neighbourhood.' });
    }
    if (!contactName.trim() || !contactPhone.trim()) {
      return res.status(400).json({ error: 'Please provide a contact name and phone number.' });
    }

    const count = await prisma.compostRequest.count();
    const batchCode = `COMP-${1001 + count}`;
    const coords = resolveCoords(req.body.latitude, req.body.longitude, area);

    const created = await prisma.compostRequest.create({
      data: {
        batchCode,
        foodDescription: foodDescription.trim(),
        weightKg: kg,
        area: area.trim(),
        latitude: coords.lat,
        longitude: coords.lng,
        method,
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        status: method.includes('Pickup') ? 'Pickup Scheduled' : 'Ready for Drop-off',
      },
    });

    res.status(201).json({
      message: `Composting batch ${created.batchCode} logged (${created.weightKg} kg diverted from landfill).`,
      request: created,
    });
  } catch (err) {
    console.error('Composting create error:', err);
    res.status(500).json({ error: 'Could not submit composting request.' });
  }
});

// GET /api/composting/composter/dashboard
router.get('/composter/dashboard', authenticate, requireRole('composter'), async (req, res) => {
  try {
    await expireOverdueDonations();
    const qLat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
    const qLng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;
    const userCoords = resolveCoords(qLat ?? req.user.latitude, qLng ?? req.user.longitude, req.user.area);

    const [availableRaw, myRaw, notifications] = await Promise.all([
      prisma.compostRequest.findMany({
        where: {
          composterId: null,
          status: { not: 'Collected for Composting' },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.compostRequest.findMany({
        where: { composterId: req.user.id },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.notification.findMany({
        where: { userId: req.user.id, relatedType: 'compost' },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const enrichBatch = (b) => {
      const bCoords = resolveCoords(b.latitude, b.longitude, b.area);
      return {
        ...b,
        latitude: bCoords.lat,
        longitude: bCoords.lng,
        distanceKm: haversineKm(userCoords.lat, userCoords.lng, bCoords.lat, bCoords.lng),
      };
    };

    const availableBatches = availableRaw
      .map(enrichBatch)
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    const myBatches = myRaw.map(enrichBatch);

    const collectedCount = myBatches.filter((b) => b.status === 'Collected for Composting').length;
    const totalKgCollected = Number(
      myBatches
        .filter((b) => b.status === 'Collected for Composting')
        .reduce((sum, b) => sum + (Number(b.weightKg) || 0), 0)
        .toFixed(1)
    );

    res.json({
      composterCoords: userCoords,
      availableBatches,
      myBatches,
      notifications,
      summary: {
        availableCount: availableBatches.length,
        claimedCount: myBatches.filter((b) => b.status !== 'Collected for Composting').length,
        collectedCount,
        totalKgCollected,
      },
    });
  } catch (err) {
    console.error('Composter dashboard error:', err);
    res.status(500).json({ error: 'Could not load composter dashboard.' });
  }
});

// POST /api/composting/:id/claim
router.post('/:id/claim', authenticate, requireRole('composter'), async (req, res) => {
  try {
    const updated = await prisma.compostRequest.updateMany({
      where: {
        id: req.params.id,
        composterId: null,
      },
      data: {
        composterId: req.user.id,
        composterName: req.user.fullName,
        status: 'Accepted for Composting',
      },
    });
    if (updated.count === 0) {
      return res.status(409).json({ error: 'This composting batch was already claimed.' });
    }
    const batch = await prisma.compostRequest.findUnique({ where: { id: req.params.id } });
    res.json({ message: `Accepted ${batch.batchCode} for composting pickup.`, batch });
  } catch (err) {
    console.error('Compost claim error:', err);
    res.status(500).json({ error: 'Could not accept composting batch.' });
  }
});

// POST /api/composting/:id/collect
router.post('/:id/collect', authenticate, requireRole('composter'), async (req, res) => {
  try {
    const existing = await prisma.compostRequest.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.composterId !== req.user.id) {
      return res.status(404).json({ error: 'Composting batch not found in your pickups.' });
    }
    const batch = await prisma.compostRequest.update({
      where: { id: existing.id },
      data: {
        status: 'Collected for Composting',
        collectedAt: new Date(),
      },
    });
    res.json({ message: `Marked ${batch.batchCode} as collected for composting.`, batch });
  } catch (err) {
    console.error('Compost collect error:', err);
    res.status(500).json({ error: 'Could not mark batch as collected.' });
  }
});

module.exports = router;
