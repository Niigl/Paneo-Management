FROM alpine:3.24.3
WORKDIR /seeder

COPY . .

RUN apk add --no-cache curl jq >/dev/null

CMD ["/bin/sh", "/seeder/seed-paneo.sh"]