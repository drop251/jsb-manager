#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export JSB_XLSX_PYTHON="$PWD/.jsb-xlsx/bin/python"
"$JSB_XLSX_PYTHON" -I -B -c 'from importlib.metadata import version; import openpyxl, defusedxml, et_xmlfile; assert version("openpyxl") == "3.1.5"; assert version("defusedxml") == "0.7.1"; assert version("et-xmlfile") == "2.0.0"'
if [[ "${1:-}" == "--check" ]]; then
  echo "Lecteur Excel JSB : dépendances vérifiées."
  exit 0
fi
if [[ "${JSB_APP:-}" != "admin" ]]; then
  echo "Démarrage du lecteur Excel réservé à Admin." >&2
  exit 1
fi
exec node backend/render-preproduction.cjs
