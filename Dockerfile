# ============================================================
# EliteX Full-Stack Production Dockerfile (Single Container)
# Multi-stage build:
#   Stage 1: Build React + Vite frontend
#   Stage 2: Install backend production dependencies & serve app
# ============================================================

# ---- Stage 1: Frontend Build ----
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend

# Copy frontend dependency manifests first for optimal Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy frontend source and compile Vite production bundle (uses '/api' same-origin URL)
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src

RUN npm run build

# ---- Stage 2: Production Runtime ----
FROM node:22-alpine AS production

ENV NODE_ENV=production
WORKDIR /app/backend

# Install only backend production dependencies cleanly using package-lock.json
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy backend application source (no .env files copied; secrets injected at runtime)
COPY backend/config ./config
COPY backend/controllers ./controllers
COPY backend/middleware ./middleware
COPY backend/models ./models
COPY backend/routes ./routes
COPY backend/utils ./utils
COPY backend/server.js ./server.js

# Preserve static catalog data used only by seedDatabase() if MongoDB collections are empty
COPY src/data /app/src/data

# Copy compiled Vite static frontend into Express serving directory (./public)
COPY --from=frontend-builder /app/frontend/dist ./public

# Drop root privileges inside the container
RUN chown -R node:node /app
USER node

EXPOSE 5000

CMD ["node", "server.js"]
