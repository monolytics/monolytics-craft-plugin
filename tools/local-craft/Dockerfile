# PHP with the extensions Craft CMS needs, and Composer. sandbox.sh passes the
# PHP image, pinned by digest.
ARG PHP_IMAGE
FROM composer:2.11.3@sha256:faffbcaa22e8687143d4d26d474105f78a9ab13cd2835e3292b52d2768d75e50 AS composer

FROM ${PHP_IMAGE}
RUN apt-get update \
  && apt-get install -y --no-install-recommends libicu-dev libpng-dev libpq-dev libzip-dev unzip \
  && docker-php-ext-install bcmath gd intl pdo_pgsql zip \
  && rm -rf /var/lib/apt/lists/*
COPY --from=composer /usr/bin/composer /usr/bin/composer
