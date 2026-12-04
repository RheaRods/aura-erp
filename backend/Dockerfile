# The backend as it runs online (Vercel builds this; see vercel.json and DEPLOY.md).
# Settings and passwords come from the host's environment variables, never from this image.
FROM composer:2 AS vendor
WORKDIR /app
COPY . .
RUN mkdir -p bootstrap/cache storage/framework/views storage/framework/cache storage/logs \
    && composer install --no-dev --optimize-autoloader --no-interaction --no-progress --ignore-platform-reqs

FROM dunglas/frankenphp:1-php8.3
RUN install-php-extensions pdo_pgsql opcache
# The program asks for a special right to open port 80, which some hosts refuse. Root does not need it.
RUN setcap -r /usr/local/bin/frankenphp
WORKDIR /app
COPY --from=vendor /app /app

# The AI service may have to start first, so it gets more time than locally.
ENV AGENTS_HEALTH_TIMEOUT=10 AGENTS_CALL_TIMEOUT=60

# Only /tmp is sure to be writable. Nothing there is kept: all data is in the database.
ENV APP_ENV=production APP_DEBUG=false LOG_CHANNEL=stderr SESSION_DRIVER=array CACHE_STORE=file \
    LARAVEL_STORAGE_PATH=/tmp/storage XDG_DATA_HOME=/tmp/caddy XDG_CONFIG_HOME=/tmp/caddy PORT=80

CMD ["sh", "-c", "mkdir -p /tmp/storage/logs /tmp/storage/framework/cache/data /tmp/storage/framework/views && SERVER_NAME=:${PORT} exec frankenphp run --config /etc/frankenphp/Caddyfile"]
