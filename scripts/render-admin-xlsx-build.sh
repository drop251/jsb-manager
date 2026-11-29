#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm install --no-save --no-package-lock --ignore-scripts pg@8.16.3
python3 -m venv --clear .jsb-xlsx
.jsb-xlsx/bin/python -m pip install --disable-pip-version-check --no-input --only-binary=:all: 'openpyxl==3.1.5' 'defusedxml==0.7.1' 'et-xmlfile==2.0.0'
bash scripts/render-admin-xlsx-start.sh --check
