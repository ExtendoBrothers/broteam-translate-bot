# Use Node.js 22 LTS as base image
ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-alpine

# Set working directory
WORKDIR /app

# Install build dependencies for native modules
RUN apk add --no-cache python3 make g++

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install all dependencies (including devDependencies for build)
RUN npm ci

# Copy source code
COPY src ./src
COPY scripts/check-runtime-imports.js ./scripts/check-runtime-imports.js

# Build TypeScript and prune devDependencies
RUN npm run build && npm prune --production

# Create directory for OAuth tokens and logs
RUN mkdir -p /app/data /app/logs

# Set environment variables
ENV NODE_ENV=production \
    LOG_LEVEL=info

# Health check - verify the bot process is running
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD pgrep -f "node dist/src/index.js" || exit 1

# Run the bot
CMD ["node", "dist/src/index.js"]
