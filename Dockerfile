FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
# No dependency needs an install script, and one of them (@scarf/scarf) only sends usage data
RUN npm ci --omit=dev --ignore-scripts

COPY src ./src
COPY database ./database
COPY docs ./docs
RUN mkdir -p storage/reports && chown -R node:node storage

USER node
EXPOSE 4000
# Update the database, then replace the shell with the server so it receives stop signals
CMD ["sh", "-c", "node database/migrate.js && exec node src/server.js"]
