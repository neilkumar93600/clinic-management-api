FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY database ./database
COPY docs ./docs
RUN mkdir -p storage/reports && chown -R node:node storage

USER node
EXPOSE 4000
# Update the database, then replace the shell with the server so it receives stop signals
CMD ["sh", "-c", "node database/migrate.js && exec node src/server.js"]
