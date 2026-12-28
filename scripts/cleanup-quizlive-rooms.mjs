import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';

const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const databaseURL = process.env.FIREBASE_DATABASE_URL;
const maxAgeHours = Number(process.env.MAX_AGE_HOURS || '24');
const dryRun = String(process.env.DRY_RUN || 'false').toLowerCase() === 'true';

if (!serviceAccountRaw || !databaseURL) {
  console.error('Mangler FIREBASE_SERVICE_ACCOUNT_JSON eller FIREBASE_DATABASE_URL i secrets.');
  process.exit(1);
}

const serviceAccount = JSON.parse(serviceAccountRaw);

const app = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount),
      databaseURL,
    });

const db = getDatabase(app);
const roomsRef = db.ref('quizlive/rooms');
const cutoffMs = Date.now() - maxAgeHours * 60 * 60 * 1000;

const snapshot = await roomsRef.once('value');
if (!snapshot.exists()) {
  console.log('Ingen rum fundet under quizlive/rooms.');
  process.exit(0);
}

const rooms = snapshot.val() || {};
const updates = {};
let inspected = 0;
let markedForDelete = 0;

for (const [roomCode, roomData] of Object.entries(rooms)) {
  inspected += 1;

  const createdAt = typeof roomData?.createdAt === 'number' ? roomData.createdAt : null;
  const isExpired = createdAt === null || createdAt < cutoffMs;

  if (isExpired) {
    updates[roomCode] = null;
    markedForDelete += 1;
    console.log(
      `${dryRun ? '[DRY-RUN] Vil slette' : 'Sletter'} rum ${roomCode} (createdAt=${createdAt ?? 'mangler'})`
    );
  }
}

if (markedForDelete === 0) {
  console.log(`Tjekkede ${inspected} rum – ingen var ældre end ${maxAgeHours} timer.`);
  process.exit(0);
}

if (!dryRun) {
  await roomsRef.update(updates);
  console.log(`Slettede ${markedForDelete} ud af ${inspected} rum (grænse: ${maxAgeHours} timer).`);
} else {
  console.log(`Dry-run færdig: ${markedForDelete} ud af ${inspected} rum ville blive slettet.`);
}
