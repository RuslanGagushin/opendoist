#!/bin/sh
set -eu

pid=$1
directory=$2
bundle=$3
replacement=$4
original_inode=$5

attempts=0
while kill -0 "$pid" 2>/dev/null; do
  attempts=$((attempts + 1))
  if [ "$attempts" -ge 120 ]; then
    echo 'Timed out waiting for OpenDoist to quit.'
    exit 1
  fi
  sleep 1
done

if [ "$(/usr/bin/stat -f '%i' "$bundle")" != "$original_inode" ]; then
  echo 'The installed bundle changed during the update.'
  exit 1
fi

backup="$directory/previous.app"
mv "$bundle" "$backup"
if mv "$replacement" "$bundle" && /usr/bin/open "$bundle"; then
  rm -rf "$directory"
else
  echo 'Could not install or launch the update. Restoring the previous version.'
  if [ -e "$bundle" ]; then
    mv "$bundle" "$replacement"
  fi
  mv "$backup" "$bundle"
  /usr/bin/open "$bundle"
  rm -rf "$directory"
  exit 1
fi
