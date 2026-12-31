const prisma = require('../prisma');
const { createNotification } = require('./notificationService');
const { sendDonationInactiveEmail } = require('./emailService');

function estimateWeightKg(quantity, unit) {
  const num = parseFloat(quantity);
  if (!num || Number.isNaN(num) || num <= 0) return 2;
  const u = String(unit || '').toLowerCase();
  if (u === 'kg' || u === 'litres') return Number(num.toFixed(1));
  if (u === 'meals') return Number(Math.max(1, num * 0.35).toFixed(1));
  if (u === 'packets' || u === 'pieces') return Number(Math.max(1, num * 0.25).toFixed(1));
  return Number(Math.max(1, num * 0.5).toFixed(1));
}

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
  if (lat != null && lng != null) return { latitude: Number(lat), longitude: Number(lng) };
  const key = String(area || '').trim().toLowerCase();
  const hit = Object.entries(AREA_COORDS).find(([k]) => key.includes(k));
  if (hit) return { latitude: hit[1][0], longitude: hit[1][1] };
  return { latitude: 12.9716, longitude: 77.5946 };
}

function pickNearestCompostHub(area = '') {
  const a = String(area).toLowerCase();
  if (a.includes('koramangala') || a.includes('hsr') || a.includes('btm')) {
    return 'Koramangala Bio-Gas & Soil Center';
  }
  if (a.includes('malleshwaram') || a.includes('yeshwanthpur') || a.includes('yelahanka')) {
    return 'Malleshwaram Zero-Waste Pit';
  }
  return 'GreenEarth Community Compost Hub';
}

async function notifyCompostersForBatch(donation, compostBatch) {
  const composters = await prisma.user.findMany({
    where: { role: 'composter', status: 'active' },
    select: { id: true },
  });
  await Promise.all(
    composters.map((c) =>
      createNotification({
        userId: c.id,
        title: `Expired food ready for composting (${compostBatch.batchCode})`,
        message: `${donation.foodName} (${compostBatch.weightKg} kg) in ${donation.pickupArea || 'Local Hub'} expired before pickup and needs composter pickup.`,
        relatedType: 'compost',
        relatedId: compostBatch.id,
      })
    )
  );
}

async function autoRouteToComposting(donation) {
  const batchCode = `COMP-${donation.code}`;
  const hubName = pickNearestCompostHub(donation.pickupArea);
  const coords = resolveCoords(donation.latitude, donation.longitude, donation.pickupArea);
  const existing = await prisma.compostRequest.findUnique({ where: { batchCode } });
  if (existing) {
    if (existing.status === 'Auto-Scheduled for Composting' || existing.latitude == null) {
      const updated = await prisma.compostRequest.update({
        where: { id: existing.id },
        data: {
          method: existing.status === 'Auto-Scheduled for Composting' ? `Auto Composting Pickup — ${hubName}` : existing.method,
          status: existing.status === 'Auto-Scheduled for Composting' ? 'Ready for Composter Pickup' : existing.status,
          latitude: existing.latitude ?? coords.latitude,
          longitude: existing.longitude ?? coords.longitude,
        },
      });
      return { batch: updated, isNew: false };
    }
    return { batch: existing, isNew: false };
  }

  const created = await prisma.compostRequest.create({
    data: {
      batchCode,
      foodDescription: `${donation.foodName} (Expired before pickup — ${donation.code})`,
      weightKg: estimateWeightKg(donation.quantity, donation.unit),
      area: donation.pickupArea || 'Local Hub',
      latitude: coords.latitude,
      longitude: coords.longitude,
      method: `Auto Composting Pickup — ${hubName}`,
      contactName: donation.contactPerson || donation.donor?.fullName || 'Donor',
      contactPhone: donation.contactPhone || donation.donor?.phone || 'N/A',
      status: 'Ready for Composter Pickup',
    },
  });
  return { batch: created, isNew: true };
}

async function expireOverdueDonations() {
  const now = new Date();
  const overdue = await prisma.donation.findMany({
    where: {
      isDraft: false,
      status: { in: ['Pending', 'Accepted', 'On the Way'] },
      safeToEatUntil: { lt: now },
    },
    include: {
      donor: true,
    },
  });

  let count = 0;
  for (const donation of overdue) {
    const hubName = pickNearestCompostHub(donation.pickupArea);
    const updated = await prisma.donation.updateMany({
      where: {
        id: donation.id,
        status: donation.status,
      },
      data: {
        status: 'Expired',
        expiredAt: now,
        statusNote: `Expired before pickup — composters notified for pickup (${hubName})`,
      },
    });

    if (updated.count > 0) {
      count += 1;
      const { batch: compostBatch } = await autoRouteToComposting(donation);

      await createNotification({
        userId: donation.donorId,
        title: `Donation ${donation.code} expired & sent to composters`,
        message: `Your donation ${donation.code} expired before pickup and was automatically routed to composters (${compostBatch.batchCode}, ${compostBatch.weightKg} kg) — no manual action needed.`,
        relatedType: 'donation',
        relatedId: donation.id,
      });

      await notifyCompostersForBatch(donation, compostBatch);
      if (donation.donor?.email) {
        await sendDonationInactiveEmail({
          toEmail: donation.donor.email,
          code: donation.code,
          reasonType: 'expired',
        });
      }
    }
  }

  // Ensure any already-expired donations are also auto-routed to composting if not yet logged
  const expiredUnrouted = await prisma.donation.findMany({
    where: { isDraft: false, status: 'Expired' },
    include: { donor: true },
  });
  for (const d of expiredUnrouted) {
    const { batch, isNew } = await autoRouteToComposting(d);
    if (isNew) {
      await notifyCompostersForBatch(d, batch);
    }
  }

  return count;
}

function startExpireJob(intervalMs = 60000) {
  expireOverdueDonations().catch((err) => console.error('[ExpireJob] Initial run error:', err));
  return setInterval(() => {
    expireOverdueDonations().catch((err) => console.error('[ExpireJob] Run error:', err));
  }, intervalMs);
}

module.exports = { expireOverdueDonations, startExpireJob };
