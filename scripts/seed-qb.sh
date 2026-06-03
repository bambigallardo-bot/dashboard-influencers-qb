#!/usr/bin/env bash
# Deja la campaña QB (always-on) andando con la data real de mayo 2026.
# Requiere el dashboard ya desplegado (o corriendo en local) + variables:
#   BASE   -> URL del dashboard (ej. https://qb.vercel.app o http://localhost:3000)
#   ADMIN  -> el ADMIN_SECRET configurado en el deploy
#
# Uso:  BASE=http://localhost:3000 ADMIN=tu_secreto ./scripts/seed-qb.sh
set -euo pipefail

BASE="${BASE:?define BASE, ej. http://localhost:3000}"
ADMIN="${ADMIN:?define ADMIN con tu ADMIN_SECRET}"
MONTH="2026-05"

echo "1) Creando campaña QB always-on + roster de $MONTH…"
RESP=$(curl -s -X POST "$BASE/api/admin/campaigns" \
  -H "Authorization: Bearer $ADMIN" -H "Content-Type: application/json" \
  -d "{\"name\":\"QB Restaurant Bar — Always On\",\"client\":\"QB\",\"periodMonth\":\"$MONTH\",
       \"creators\":[\"nataliabirkner\",\"_latingirl\",\"valentinaelenaaa\",\"valentinafloresvf\"]}")
echo "$RESP"

echo "2) Importando métricas de $MONTH (data/qb_$MONTH.csv)…"
curl -s -X POST "$BASE/api/manual" \
  -H "Content-Type: text/csv" \
  --data-binary "@data/qb_$MONTH.csv"
echo

echo "Listo. El link de cliente es el 'clientUrl' que devolvió el paso 1."
echo "Para agregar el roster de otro mes: POST /api/admin/campaigns con campaignId + periodMonth + creators."
