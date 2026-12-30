/**
 * Safe, Idempotent One-Time Password Migration Script
 *
 * Inspects existing MongoDB User documents and hashes ONLY non-bcrypt (plaintext) passwords
 * using bcryptjs with salt rounds = 12. Existing bcrypt hashes ($2a$/$2b$/$2y$) are untouched.
 *
 * Usage:
 *   cd EliteX/backend
 *   node config/migratePasswords.js --dry-run
 *   npm run migrate-passwords
 *
 * Never logs plaintext passwords or password hashes.
 */

const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./db');
const User = require('../models/User');

dotenv.config();

const migratePlaintextPasswords = async ({ dryRun = false, userIds = null } = {}) => {
  const query = userIds ? { _id: { $in: userIds } } : {};
  const users = await User.find(query).select('_id email role password').lean();

  let alreadyHashed = 0;
  let migratedCount = 0;
  let skippedEmpty = 0;
  const affectedUsers = [];

  for (const user of users) {
    const stored = user.password;
    if (typeof stored !== 'string' || stored.length === 0) {
      skippedEmpty += 1;
      continue;
    }

    if (User.isBcryptHash(stored)) {
      alreadyHashed += 1;
      continue;
    }

    affectedUsers.push({ id: user._id.toString(), email: user.email, role: user.role });

    if (!dryRun) {
      const hashedPassword = await bcrypt.hash(stored, User.BCRYPT_SALT_ROUNDS);
      // Update ONLY the password field via collection updateOne to preserve account metadata cleanly
      await User.collection.updateOne(
        { _id: user._id },
        { $set: { password: hashedPassword, passwordChangedAt: new Date() } }
      );
      migratedCount += 1;
    }
  }

  return {
    totalScanned: users.length,
    alreadyHashed,
    plaintextFound: affectedUsers.length,
    migratedCount,
    skippedEmpty,
    dryRun,
    affectedEmails: affectedUsers.map((u) => u.email),
  };
};

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  (async () => {
    try {
      await connectDB();
      const summary = await migratePlaintextPasswords({ dryRun });
      console.log('Password migration summary (no credentials exposed):', {
        totalScanned: summary.totalScanned,
        alreadyHashed: summary.alreadyHashed,
        plaintextFound: summary.plaintextFound,
        migratedCount: summary.migratedCount,
        skippedEmpty: summary.skippedEmpty,
        dryRun: summary.dryRun,
      });
      await mongoose.disconnect();
      process.exit(0);
    } catch (error) {
      console.error('Password migration failed:', error.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    }
  })();
}

module.exports = { migratePlaintextPasswords };
