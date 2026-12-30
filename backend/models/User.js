/**
 * User Model (MongoDB / Mongoose)
 *
 * Defines the schema and validation rules for all EliteX accounts:
 * STUDENT, VENDOR, and ADMIN.
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const BCRYPT_SALT_ROUNDS = 12;
const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$.{53}$/;

const isBcryptHash = (value) => typeof value === 'string' && BCRYPT_HASH_REGEX.test(value);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },

    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters long'],
      // Exclude password hash from default queries so it is never leaked
      select: false,
    },

    role: {
      type: String,
      enum: {
        values: ['STUDENT', 'VENDOR', 'ADMIN'],
        message: 'Role must be STUDENT, VENDOR, or ADMIN',
      },
      default: 'STUDENT',
    },

    phone: {
      type: String,
      trim: true,
      default: '',
      match: [/^[0-9+\-\s()]{7,20}$|^$/, 'Please provide a valid phone number'],
    },

    college: {
      type: String,
      trim: true,
      default: '',
    },

    branch: {
      type: String,
      trim: true,
      default: '',
    },

    year: {
      type: String,
      trim: true,
      default: '',
    },

    avatar: {
      type: String,
      trim: true,
      default: '👤',
    },

    profileImage: {
      type: String,
      trim: true,
      default: '',
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },

    // Incremented on password change so previously issued JWTs are immediately invalidated
    tokenVersion: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        return ret;
      },
    },
  }
);

// Guard against accidental plaintext persistence via .create() / .save() without double-hashing
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  if (!isBcryptHash(this.password)) {
    this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);
  }
});

// Guard against accidental plaintext persistence via findOneAndUpdate / findByIdAndUpdate
userSchema.pre('findOneAndUpdate', async function () {
  const update = this.getUpdate();
  if (!update) return;

  const rawPassword = update.password ?? update.$set?.password;
  if (typeof rawPassword === 'string' && !isBcryptHash(rawPassword)) {
    const hashed = await bcrypt.hash(rawPassword, BCRYPT_SALT_ROUNDS);
    if (update.password !== undefined) update.password = hashed;
    if (update.$set && update.$set.password !== undefined) update.$set.password = hashed;
    if (update.$set) {
      update.$set.passwordChangedAt = new Date();
    } else {
      update.passwordChangedAt = new Date();
    }
    update.$inc = { ...(update.$inc || {}), tokenVersion: 1 };
  }
});

// Consistent bcrypt comparison helper used across authentication controllers
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (typeof candidatePassword !== 'string' || !this.password) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);
User.BCRYPT_SALT_ROUNDS = BCRYPT_SALT_ROUNDS;
User.isBcryptHash = isBcryptHash;

module.exports = User;
