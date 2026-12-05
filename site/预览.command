#!/bin/sh
set -eu

cd "$(dirname "$0")"
port="${EVERFOREST_PREVIEW_PORT:-1313}"

if [ -x ./.tools/hugo ]; then
    exec ./.tools/hugo server --bind 127.0.0.1 --port "$port" --disableFastRender --openBrowser
fi

if command -v hugo >/dev/null 2>&1; then
    exec hugo server --bind 127.0.0.1 --port "$port" --disableFastRender --openBrowser
fi

if [ -f public/index.html ]; then
    /usr/bin/open "http://127.0.0.1:$port/"
    exec /usr/bin/python3 -m http.server --bind 127.0.0.1 --directory public "$port"
fi

printf '%s\n' '需要 Hugo 0.171 或更新版本才能构建预览。' >&2
exit 1
