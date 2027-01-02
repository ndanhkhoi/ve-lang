#!/usr/bin/env bash
# Packs public/characters and its light copies for phones into characters.enc, the only form in which they may enter the repository.
# The key lives in the macOS keychain here and in the repository secret CHARACTERS_KEY on GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."
key() { security find-generic-password -s ve-lang-characters -w 2>/dev/null; }
if ! key >/dev/null; then
  security add-generic-password -a ve-lang -s ve-lang-characters -w "$(openssl rand -hex 32)"
fi
CHARACTERS_KEY="$(key)"
export CHARACTERS_KEY
COPYFILE_DISABLE=1 tar -c -C public characters characters-nhe | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -out characters.enc -pass env:CHARACTERS_KEY
if [ "${1:-}" = "--set-secret" ]; then
  printf %s "$CHARACTERS_KEY" | gh secret set CHARACTERS_KEY --repo "$2"
fi
ls -la characters.enc
