#!/usr/bin/env bash
# Turns art/sound/*.wav (earshot) and art/music/*.mp3 (Gemini) into the small files the game ships.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=web/public/sound; mkdir -p "$out"; rm -f "$out"/*.mp3
ff() { ffmpeg -hide_banner -loglevel error -y "$@"; }
for f in art/sound/*.wav; do
  name=$(basename "$f" .wav)
  case $name in
    # A loop gets a little of its own end in front and of its start behind, so the player can loop well inside the file,
    # away from the silence an MP3 adds at both ends.
    bed-*) ff -i "$f" -i "$f" -i "$f" -filter_complex "[0]aresample=44100,asplit[p][q];[p]areverse,atrim=0:0.3,areverse[a];[1]aresample=44100[b];[q]anullsink;[2]aresample=44100,atrim=0:0.3[c];[a][b][c]concat=n=3:v=0:a=1" -ac 1 -b:a 64k "$out/$name.mp3" ;;
    *) ff -i "$f" -af "silenceremove=start_periods=1:start_threshold=-50dB,areverse,afade=t=in:d=0.03,areverse" -ar 44100 -ac 1 -b:a 64k "$out/$name.mp3" ;;
  esac
done
for f in art/music/*.mp3; do
  ff -i "$f" -af "loudnorm=I=-18:TP=-2:LRA=8,afade=t=in:d=1.5,areverse,afade=t=in:d=5,areverse" -ar 44100 -map_metadata -1 -b:a 96k "$out/music-$(basename "$f")"
done
du -sh "$out"
