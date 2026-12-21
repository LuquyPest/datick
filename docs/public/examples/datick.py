#!/usr/bin/env python3
"""Datick API v3 from Python: open a ticket, add an internal note, list the open tickets.
Python 3.8 or newer, nothing to install.

  export DATICK_URL=https://tickets.example.com
  export DATICK_KEY=tb_...            # permissions: create_tickets, reply_tickets, read_tickets
  python3 datick.py open client@example.com "Order 1287" "It has not arrived." order-1287
  python3 datick.py note 42 "The carrier confirms a delivery tomorrow."
  python3 datick.py list

The last argument of « open » is the Idempotency-Key: the same key within 24 hours gives back the
same ticket instead of a second one. Without it, a new one is drawn at each run.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


class DatickError(Exception):
    def __init__(self, status, message):
        super().__init__(f"Datick answered {status}: {message}")
        self.status = status


class Datick:
    def __init__(self, url, key, attempts=5):
        self.api = url.rstrip("/") + "/api/v3"
        self.key = key
        self.attempts = attempts

    def call(self, method, path, body=None, idempotency_key=None):
        headers = {"Authorization": f"Bearer {self.key}", "Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        # After a network error or a 5xx, nobody knows whether the write was done: it is sent again
        # only when that cannot do it twice. A 429 was refused before doing anything.
        repeatable = method == "GET" or idempotency_key is not None
        for attempt in range(1, self.attempts + 1):
            request = urllib.request.Request(self.api + path, data=data, headers=headers, method=method)
            wait = 2 ** (attempt - 1)
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                text = error.read().decode("utf-8", "replace")
                retry = error.code == 429 or (repeatable and error.code in (502, 503, 504))
                if not retry or attempt == self.attempts:
                    try:
                        text = json.loads(text)["error"]
                    except (ValueError, KeyError, TypeError):
                        pass
                    raise DatickError(error.code, text) from None
                after = error.headers.get("Retry-After", "")
                wait = int(after) if after.isdigit() else wait
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if not repeatable or attempt == self.attempts:
                    raise
            time.sleep(wait)

    def open_ticket(self, email, subject, message, idempotency_key=None, **more):
        """more: priority, tags, cc, fields, type, notify"""
        body = {"requester": {"email": email}, "subject": subject, "message": message, **more}
        return self.call("POST", "/tickets", body, idempotency_key or str(uuid.uuid4()))

    def add_note(self, ticket_id, message):
        return self.call("POST", f"/tickets/{int(ticket_id)}/notes", {"message": message})

    def tickets(self, **filters):
        """Every ticket, page after page. filters: status, contact_id"""
        query = {"limit": 100, **filters}
        while True:
            page = self.call("GET", "/tickets?" + urllib.parse.urlencode(query))
            yield from page["data"]
            if not page["next_cursor"]:
                return
            query["cursor"] = page["next_cursor"]


def main(args):
    datick = Datick(os.environ["DATICK_URL"], os.environ["DATICK_KEY"])
    if args[:1] == ["open"] and len(args) in (4, 5):
        print(datick.open_ticket(*args[1:])["id"])
    elif args[:1] == ["note"] and len(args) == 3:
        print(datick.add_note(args[1], args[2])["note_id"])
    elif args == ["list"]:
        for t in datick.tickets(status="open"):
            print(t["id"], t["priority"], t["owner"]["tag"], t["subject"] or "", sep="\t")
    else:
        sys.exit("usage: datick.py open EMAIL SUBJECT MESSAGE [IDEMPOTENCY_KEY] | note TICKET MESSAGE | list")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except KeyError as missing:
        sys.exit(f"set {missing}")
    except (DatickError, OSError) as error:
        sys.exit(str(error))
