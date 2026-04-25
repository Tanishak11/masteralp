#!/bin/bash
# Regenerates docs/DEVELOPER_ONBOARDING.pdf from the markdown source.
#
# Usage: ./scripts/build-onboarding-pdf.sh
#
# Requires (one-time setup):
#   brew install pandoc weasyprint
#
# Pipeline: pandoc renders the markdown to standalone HTML with our custom
# print stylesheet, then weasyprint converts that HTML to a paginated PDF
# with table of contents and page numbers.
#
# Both tools are installed via Homebrew formulas (no sudo). If you don't
# have them: `brew install pandoc weasyprint`.

set -euo pipefail

cd "$(dirname "$0")/.."

INPUT="docs/DEVELOPER_ONBOARDING.md"
OUTPUT="docs/DEVELOPER_ONBOARDING.pdf"
CSS="scripts/onboarding-pdf.css"

if ! command -v pandoc >/dev/null 2>&1; then
  echo "ERROR: pandoc not found. Install with: brew install pandoc" >&2
  exit 1
fi
if ! command -v weasyprint >/dev/null 2>&1; then
  echo "ERROR: weasyprint not found. Install with: brew install weasyprint" >&2
  exit 1
fi

echo "==> Generating $OUTPUT"

pandoc "$INPUT" \
  --from=markdown+raw_attribute+yaml_metadata_block \
  --to=html5 \
  --standalone \
  --toc --toc-depth=2 \
  --section-divs \
  --css="$CSS" \
  --metadata=lang:en \
  --pdf-engine=weasyprint \
  --output="$OUTPUT"

PAGES=$(weasyprint --version >/dev/null 2>&1 && python3 -c "
import sys
try:
    from pypdf import PdfReader
    print(len(PdfReader('$OUTPUT').pages))
except Exception:
    print('?')
" 2>/dev/null || echo "?")

SIZE=$(du -h "$OUTPUT" | cut -f1)

echo "    Wrote $OUTPUT (${SIZE}, ~${PAGES} pages)"
echo ""
echo "Open with: open $OUTPUT"
