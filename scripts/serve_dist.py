#!/usr/bin/env python3
"""Раздаёт собранный `dist/` с правильным кэшированием (замена `python3 -m http.server` для проверки на телефоне, в том числе через туннель).

- `assets/*` (файлы с хешем в имени) — кэш на год, `immutable`;
- `art/*` и шрифты — кэш на час с проверкой по `Last-Modified` (имена арта без хеша, поэтому не навсегда);
- `index.html` — всегда перепроверяется, чтобы новая сборка подхватывалась сразу, без `?_=` в адресе.
Сжатия нет намеренно: туннели (tunnelmole) ломались на сжатых ответах `vite preview`.
Запуск из корня проекта: python3 scripts/serve_dist.py [порт]
"""
from __future__ import annotations

import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "dist"


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        path = self.path.split("?", 1)[0]
        if path.startswith("/assets/"):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif path.startswith("/art/") or path.endswith((".woff", ".woff2", ".ico")):
            self.send_header("Cache-Control", "public, max-age=3600, must-revalidate")
        else:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:  # тише: каждый арт в консоль не нужен
        if not self.path.startswith(("/art/", "/assets/")):
            super().log_message(fmt, *args)


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
    if not ROOT.is_dir():
        print("Нет dist/: сначала pnpm build", file=sys.stderr)
        return 1
    handler = functools.partial(Handler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"dist/ на http://127.0.0.1:{port}/ (Ctrl+C — остановить)")
        server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
