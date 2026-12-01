FROM node:22-alpine

# tzdata para logs no fuso local. O app não depende dele (datas usam offset fixo -03:00
# em src/lib/format.ts), então a build não falha se o repositório apk estiver inacessível.
RUN apk add --no-cache tzdata || echo "aviso: tzdata indisponível; seguindo sem (datas do app usam -03:00 fixo)"
ENV TZ=America/Sao_Paulo

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

EXPOSE 3000
CMD ["npx", "tsx", "src/main.ts"]
