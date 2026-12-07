FROM node:22-alpine

# Install FFmpeg, fontconfig, and Arabic/Latin font support (Cairo / Noto Arabic fallback)
RUN apk add --no-cache ffmpeg fontconfig ttf-dejavu font-noto-arabic curl \
  && mkdir -p /usr/share/fonts/cairo \
  && fc-cache -fv

WORKDIR /app
COPY package.json ./
COPY src ./src
COPY examples ./examples

RUN chmod +x /app/src/cli.mjs

USER node

ENTRYPOINT ["node", "/app/src/cli.mjs"]
CMD ["--help"]
