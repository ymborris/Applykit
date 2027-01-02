#!/usr/bin/env bash
# One Page Day - rebuild the whole product, then prove it is shippable.
#   ./build.sh          build + verify
#   ./build.sh --shots  also re-render previews and storefront images
set -euo pipefail
cd "$(dirname "$0")"

LIBS="${PYTHONPATH:-$(cd ../.. && pwd)/.pylibs}"
if [ ! -d "$LIBS" ]; then
  echo "installing build deps into $LIBS"
  python3 -m pip install --quiet --target "$LIBS" -r requirements.txt
fi
export PYTHONPATH="$LIBS"

python3 build.py
python3 verify.py

if [ "${1:-}" = "--shots" ]; then
  python3 shots.py
  python3 poster.py
fi
