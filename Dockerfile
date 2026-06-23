FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src/ ./src/
COPY public/ ./public/
COPY config.json ./

# Cloud Run Service: web sunucusu (Express) port 8080'de dinler.
ENV PORT=8080
EXPOSE 8080
CMD ["node", "src/server.js"]
