#!/bin/sh
set -eu

pnpm prisma:deploy
exec node dist/index.js
