FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package*.json /app/
RUN npm ci --no-audit --no-fund
COPY . /app
ARG configuration=production
RUN npx ng build --configuration $configuration


FROM nginx:alpine

WORKDIR /usr/share/nginx/html/
COPY --from=build /app/dist/charsheet/browser/ .
COPY docker-entrypoint.sh /docker-entrypoint-aotm.sh
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN chmod 755 /docker-entrypoint-aotm.sh && chmod -R a+rX /usr/share/nginx/html

ENTRYPOINT ["/docker-entrypoint-aotm.sh"]
