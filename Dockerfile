FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY public ./public
ENV NODE_ENV=production DATA_DIR=/data DASHBOARD_PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/me >/dev/null 2>&1 || [ $? -eq 8 ]
CMD ["node", "server/app.js"]
