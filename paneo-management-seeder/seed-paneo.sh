#!/bin/sh

HOST="http://${GARAGE_CONTAINER_NAME}:3903"
API="$HOST/v2"
AUTH="Authorization: Bearer ${GARAGE_ADMIN_TOKEN}"

api_get()  { curl -sf -H "$AUTH" "$API/$1"; }
api_post() { curl -sf -H "$AUTH" -H "Content-Type: application/json" -d "$2" "$API/$1"; }

echo "Warte auf Garage Admin-API ..."
until STATUS=$(api_get GetClusterStatus 2>/dev/null); do sleep 1; done

if [ "$(echo "$STATUS" | jq -r '.layoutVersion')" = "0" ]; then
  NODE_ID=$(echo "$STATUS" | jq -r '.nodes[0].id')
  echo "Erstelle Layout fuer Node $NODE_ID ..."
  api_post UpdateClusterLayout \
    "{\"roles\":[{\"id\":\"$NODE_ID\",\"zone\":\"dc1\",\"capacity\":${GARAGE_CAPACITY_BYTES},\"tags\":[]}]}" >/dev/null
  api_post ApplyClusterLayout '{"version":1}' >/dev/null
fi

echo "Warte, bis das Cluster bereit ist ..."
until curl -sf "$HOST/health" >/dev/null; do sleep 1; done

if BUCKET_INFO=$(curl -sf -H "$AUTH" "$API/GetBucketInfo?globalAlias=${GARAGE_BUCKET}"); then
  echo "Bucket '${GARAGE_BUCKET}' existiert bereits."
else
  echo "Erstelle Bucket '${GARAGE_BUCKET}' ..."
  BUCKET_INFO=$(api_post CreateBucket "{\"globalAlias\":\"${GARAGE_BUCKET}\"}")
fi
BUCKET_ID=$(echo "$BUCKET_INFO" | jq -r '.id')

api_post ImportKey \
  "{\"name\":\"app-key\",\"accessKeyId\":\"${GARAGE_ACCESS_KEY_ID}\",\"secretAccessKey\":\"${GARAGE_SECRET_ACCESS_KEY}\"}" >/dev/null 2>&1 \
  && echo "Access Key importiert." || echo "Access Key existiert bereits."

api_post AllowBucketKey \
  "{\"bucketId\":\"${BUCKET_ID}\",\"accessKeyId\":\"${GARAGE_ACCESS_KEY_ID}\",\"permissions\":{\"read\":true,\"write\":true,\"owner\":true}}" >/dev/null

echo "Fertig. Bucket '${GARAGE_BUCKET}' ist einsatzbereit."
