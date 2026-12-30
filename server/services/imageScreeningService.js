const fs = require('node:fs');
const prisma = require('../prisma');

let phashFn = null;
try {
  phashFn = require('sharp-phash');
} catch {
  phashFn = null;
}

function hammingDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Number.MAX_SAFE_INTEGER;
  let dist = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) dist += 1;
  }
  return dist;
}

async function computePerceptualHash(buffer) {
  if (!phashFn) {
    throw new Error('sharp-phash is not available');
  }
  return phashFn(buffer);
}

async function checkSightengineAi(buffer, mimeType = 'image/jpeg', filename = 'photo.jpg') {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;
  if (!apiUser || !apiSecret) {
    return { ok: false, aiScore: null, reason: 'Sightengine API keys not configured' };
  }

  try {
    const form = new FormData();
    form.append('media', new Blob([buffer], { type: mimeType }), filename);
    form.append('models', 'genai');
    form.append('api_user', apiUser);
    form.append('api_secret', apiSecret);

    const res = await fetch('https://api.sightengine.com/1.0/check.json', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      return { ok: false, aiScore: null, reason: `Sightengine HTTP ${res.status}` };
    }
    const data = await res.json();
    const score = data?.type?.ai_generated;
    if (typeof score !== 'number') {
      return { ok: false, aiScore: null, reason: 'Sightengine response missing type.ai_generated' };
    }
    return { ok: true, aiScore: Number(score.toFixed(3)) };
  } catch (err) {
    return { ok: false, aiScore: null, reason: err.message || 'Sightengine check failed' };
  }
}

async function checkGoogleWebDetection(buffer) {
  const apiKey = process.env.GOOGLE_CLOUD_VISION_API_KEY;
  if (!apiKey) {
    return { ok: false, webMatch: null, reason: 'Google Cloud Vision API key not configured' };
  }

  try {
    const res = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              image: { content: buffer.toString('base64') },
              features: [{ type: 'WEB_DETECTION', maxResults: 5 }],
            },
          ],
        }),
      }
    );
    if (!res.ok) {
      return { ok: false, webMatch: null, reason: `Google Vision HTTP ${res.status}` };
    }
    const data = await res.json();
    const web = data?.responses?.[0]?.webDetection;
    if (!web) {
      return { ok: true, webMatch: 'none' };
    }
    if (Array.isArray(web.fullMatchingImages) && web.fullMatchingImages.length > 0) {
      return { ok: true, webMatch: 'full', matchedUrl: web.fullMatchingImages[0].url };
    }
    if (Array.isArray(web.partialMatchingImages) && web.partialMatchingImages.length > 0) {
      return { ok: true, webMatch: 'partial', matchedUrl: web.partialMatchingImages[0].url };
    }
    return { ok: true, webMatch: 'none' };
  } catch (err) {
    return { ok: false, webMatch: null, reason: err.message || 'Google Web Detection failed' };
  }
}

function inspectBufferAndFilename(buffer, filename = '') {
  const lowerName = String(filename || '').toLowerCase();
  const isWhatsApp = /whatsapp|wa\d{4}|img-\d{8}-wa/i.test(lowerName);
  const snapMarkers = ['snapchat', 'snap-', 'snap_', 'sc_'].filter((kw) => lowerName.includes(kw));
  const aiOrWebPatterns = [
    'midjourney', 'dalle', 'dall-e', 'stable', 'firefly', 'chatgpt', 'openai',
    'gemini', 'imagen', 'ai-generated', 'ai_generated', 'ai_', 'ai-', 'generated',
    'google', 'encrypted-tbn', 'download', 'images', 'shutterstock', 'istock',
    'getty', 'alamy', 'freepik', 'unsplash', 'pexels', 'pixabay', 'dreamstime',
    '123rf', 'depositphotos', 'vecteezy', 'stock', 'screenshot', 'screen shot',
  ];
  const aiMarkers = aiOrWebPatterns.filter((kw) => lowerName.includes(kw));

  let hasCameraExif = false;
  try {
    const ascii = buffer.subarray(0, 131072).toString('latin1');
    const lowerAscii = ascii.toLowerCase();
    const hasExifHeader = ascii.includes('Exif\0\0');
    const hasExifDate = /\b20[12]\d[:\-]\d{2}[:\-]\d{2}\s+\d{2}:\d{2}:\d{2}/.test(ascii);
    const hasCameraTag = /(apple|iphone|ipad|samsung|pixel|xiaomi|redmi|oneplus|vivo|oppo|realme|motorola|sony|canon|nikon|fujifilm|huawei|nokia|sm-|moto |make|model)/i.test(ascii);
    if (hasExifHeader && (hasExifDate || hasCameraTag)) {
      hasCameraExif = true;
    }
    ['snapchat', 'snap inc', 'com.snapchat'].forEach((sig) => {
      if (lowerAscii.includes(sig) && !snapMarkers.includes(sig)) snapMarkers.push(sig);
    });
    [
      'midjourney', 'dall-e', 'dall·e', 'stable diffusion', 'comfyui', 'automatic1111',
      'firefly', 'adobe firefly', 'imagen', 'c2pa', 'trainedalgorithmicmedia',
      'dreamstudio', 'leonardo.ai', 'bing image creator', 'openai', 'chatgpt',
      'google ai', 'generative', 'ai generated', 'photoshop', 'canva',
    ].forEach((sig) => {
      if (lowerAscii.includes(sig) && !aiMarkers.includes(sig)) aiMarkers.push(sig);
    });
  } catch {
    // Ignore binary parse errors
  }

  return { hasCameraExif, isWhatsApp, snapMarkers, aiMarkers };
}

async function screenDonationPhoto({ filePath, mimeType, filename, photoSource }) {
  const normalizedSource = photoSource === 'Live photo' ? 'Live photo' : 'Uploaded photo';
  const buffer = fs.readFileSync(filePath);
  const localInspect = inspectBufferAndFilename(buffer, filename);

  if (normalizedSource !== 'Live photo') {
    if (localInspect.snapMarkers.length > 0) {
      return {
        photoSource: normalizedSource,
        aiScore: null,
        webMatch: 'none',
        photoHash: null,
        screeningStatus: 'rejected',
        screeningReason: 'Photo rejected: Snapchat photos are not allowed. Please use Open Camera or upload a real camera / WhatsApp photo.',
      };
    }
    if (localInspect.aiMarkers.length > 0) {
      return {
        photoSource: normalizedSource,
        aiScore: null,
        webMatch: 'full',
        photoHash: null,
        screeningStatus: 'rejected',
        screeningReason: `Photo rejected: AI or web/Google image signature detected (${localInspect.aiMarkers.join(', ')}).`,
      };
    }
    if (!localInspect.hasCameraExif && !localInspect.isWhatsApp) {
      return {
        photoSource: normalizedSource,
        aiScore: null,
        webMatch: 'none',
        photoHash: null,
        screeningStatus: 'rejected',
        screeningReason: 'Photo rejected: No camera EXIF metadata found (typical of Google Images or AI-generated images). Use Open Camera or upload an original camera / WhatsApp photo.',
      };
    }
  }

  let photoHash = null;
  let duplicateOf = null;
  let hashCheckFailed = false;

  try {
    photoHash = await computePerceptualHash(buffer);
    const earlier = await prisma.donation.findMany({
      where: {
        photoHash: { not: null },
        screeningStatus: { not: 'rejected' },
      },
      select: { id: true, code: true, photoHash: true },
    });

    for (const post of earlier) {
      if (hammingDistance(photoHash, post.photoHash) <= 6) {
        duplicateOf = post.code;
        break;
      }
    }
  } catch {
    hashCheckFailed = true;
  }

  const [aiRes, webRes] = await Promise.all([
    checkSightengineAi(buffer, mimeType, filename),
    checkGoogleWebDetection(buffer),
  ]);

  const aiScore = aiRes.aiScore;
  const webMatch = webRes.webMatch || 'none';

  // 1. Reject rules
  if (aiScore !== null && aiScore > 0.8) {
    return {
      photoSource: normalizedSource,
      aiScore,
      webMatch,
      photoHash,
      screeningStatus: 'rejected',
      screeningReason: `Photo rejected: AI-generated probability is ${(aiScore * 100).toFixed(0)}% (above 80% threshold). Please capture a real live photo of the food.`,
    };
  }

  if (duplicateOf) {
    return {
      photoSource: normalizedSource,
      aiScore,
      webMatch,
      photoHash,
      screeningStatus: 'rejected',
      screeningReason: `Photo rejected: duplicate of an earlier donation post (${duplicateOf}). Please take a fresh photo of this food.`,
    };
  }

  // 2. NGO Review rules
  const reviewReasons = [];
  if (aiScore !== null && aiScore >= 0.5 && aiScore <= 0.8) {
    reviewReasons.push(`moderate AI score (${(aiScore * 100).toFixed(0)}%)`);
  }
  if (webMatch === 'full') {
    reviewReasons.push('full web image match found');
  }
  if (normalizedSource === 'Uploaded photo') {
    reviewReasons.push('uploaded photo (not live camera)');
  }
  if (!aiRes.ok || !webRes.ok || hashCheckFailed) {
    const failedChecks = [
      !aiRes.ok ? `AI check (${aiRes.reason})` : null,
      !webRes.ok ? `Web check (${webRes.reason})` : null,
      hashCheckFailed ? 'perceptual hash check failed' : null,
    ].filter(Boolean);
    reviewReasons.push(`verification check incomplete: ${failedChecks.join(', ')}`);
  }

  if (reviewReasons.length > 0) {
    return {
      photoSource: normalizedSource,
      aiScore,
      webMatch,
      photoHash,
      screeningStatus: 'pending_review',
      screeningReason: `Sent to NGO review: ${reviewReasons.join('; ')}.`,
    };
  }

  // 3. Approve
  return {
    photoSource: normalizedSource,
    aiScore,
    webMatch,
    photoHash,
    screeningStatus: 'approved',
    screeningReason: 'Live photo verified and approved.',
  };
}

module.exports = { screenDonationPhoto, checkSightengineAi, hammingDistance };
