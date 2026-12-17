#!/usr/bin/env python3
"""Receives the webhooks of Datick in Python: checks the signature, ignores a repeat, handles the event.
Python 3.8 or newer, nothing to install.

  export DATICK_WEBHOOK_SECRET=...    # the secret typed in Settings -> Connected services -> Outgoing webhooks
  PORT=8080 python3 webhook.py

Datick only calls a public https address: put this behind your reverse proxy (nginx, Caddy, Traefik).
"""
import hashlib
import hmac
import json
import os
import re
import sys
import time
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

MAX_AGE = 300  # seconds: an older call is refused, so a stolen one cannot be played again later
MAX_BODY = 1024 * 1024


def verify(secret, header, body, now=None):
    """header: X-Datick-Signature, « t=<unix time>,v1=<hex> »; body: the raw bytes, before any parsing"""
    match = re.fullmatch(r"t=(\d{1,12}),v1=([0-9a-f]{64})", header or "")
    if not match:
        return False
    sent_at, signature = match.groups()
    expected = hmac.new(secret.encode(), sent_at.encode() + b"." + body, hashlib.sha256).hexdigest()
    fresh = abs((time.time() if now is None else now) - int(sent_at)) <= MAX_AGE
    return hmac.compare_digest(signature, expected) and fresh


def handle(event):
    """Your code. Under 5 seconds: Datick waits no longer. If it raises, Datick sends the event again."""
    print(event["event"], event.get("ticketId"), event.get("subject") or "", flush=True)


seen = OrderedDict()  # the last deliveries handled; keep them in your database if several processes run
lock = Lock()


class Receiver(BaseHTTPRequestHandler):
    def do_POST(self):
        length = self.headers.get("Content-Length", "")
        if not length.isdigit() or int(length) > MAX_BODY:
            return self.answer(413)
        body = self.rfile.read(int(length))
        if not verify(SECRET, self.headers.get("X-Datick-Signature"), body):
            return self.answer(401)
        delivery = self.headers.get("X-Datick-Delivery", "")
        with lock:  # the same delivery twice at once: the second waits, then finds it handled
            if delivery not in seen:
                try:
                    handle(json.loads(body))
                except Exception as error:
                    print(f"delivery {delivery}: {error}", file=sys.stderr, flush=True)
                    return self.answer(500)
                seen[delivery] = True
                if len(seen) > 10000:
                    seen.popitem(last=False)
        self.answer(204)

    def answer(self, status):
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    SECRET = os.environ.get("DATICK_WEBHOOK_SECRET") or sys.exit("set DATICK_WEBHOOK_SECRET")
    server = ThreadingHTTPServer((os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8080"))), Receiver)
    print(f"listening on {server.server_address[0]}:{server.server_address[1]}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
