#!/bin/zsh
set -eu
cd -- "${0:A:h}"
python3 -u local-tools/serve-phone.py
