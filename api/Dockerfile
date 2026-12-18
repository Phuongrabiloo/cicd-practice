# syntax=docker/dockerfile:1
ARG NODE_VERSION=26

# ---------- Stage 1: cài dependency production ----------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
# Chỉ copy file khai báo dependency TRƯỚC, để layer "npm ci" được cache.
# Sửa code mà không đổi package*.json thì bước này không phải chạy lại.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---------- Stage 2: image chạy thật (nhỏ, sạch) ----------
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
# - apk upgrade: lấy bản vá bảo mật OS mới nhất, kể cả khi image gốc chưa được build lại.
# - Runtime không cần npm/npx: xoá đi để image nhỏ hơn và ít CVE hơn.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY migrations ./migrations
COPY scripts ./scripts
COPY src ./src

# Đặt ARG ở gần cuối: SHA đổi mỗi commit, để sớm thì mọi layer phía sau mất cache.
ARG GIT_SHA=dev
ENV GIT_SHA=${GIT_SHA}

# Không chạy bằng root: lỡ app bị khai thác thì kẻ tấn công cũng không có quyền root.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

# Gọi thẳng node (không qua "npm start") để tín hiệu SIGTERM tới được app.
CMD ["node", "src/server.js"]
