"""Client of the Datick API v3 for Python 3.8 or newer. Nothing to install: copy this file.
Written by scripts/api-kits.js from the routes of the API: do not edit it by hand.

    from datick_client import Datick
    datick = Datick("https://tickets.example.com", os.environ["DATICK_KEY"])
    ticket = datick.open_ticket(requester={"email": "client@example.com"}, subject="Order 1287",
                                message="It has not arrived.", idempotency_key="order-1287")
    for t in datick.all("list_tickets", status="open"):
        print(t["id"], t["subject"])
"""
import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

# What each list answers in, and how it goes on
LISTS = {
    "list_tickets": ("data", "cursor"),
    "list_contacts": ("data", "cursor"),
    "list_assets": ("assets", "offset"),
    "list_organizations": ("organizations", "offset"),
    "list_articles": ("data", "cursor"),
    "list_object_types": ("types", None),
    "list_objects": ("objects", "offset"),
    "list_problems": ("problems", "offset"),
    "list_changes": ("changes", "offset"),
    "list_loans": ("loans", None),
    "list_contracts": ("contracts", "offset"),
    "list_hooks": ("hooks", None),
}


class DatickError(Exception):
    def __init__(self, status, message, body=None):
        super().__init__(f"Datick answered {status}: {message}")
        self.status = status
        self.body = body


class Datick:
    def __init__(self, url, key, attempts=5, timeout=30):
        self.api = url.rstrip("/") + "/api/v3"
        self.key = key
        self.attempts = attempts
        self.timeout = timeout

    def call(self, method, path, query=None, body=None, idempotency_key=None, binary=False):
        """Any route: call("GET", "/tickets", query={"status": "open"})"""
        search = urllib.parse.urlencode({k: v for k, v in (query or {}).items() if v is not None})
        headers = {"Authorization": f"Bearer {self.key}"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        # After a network error or a 5xx, nobody knows whether a write was done: it is sent again only when
        # that cannot do it twice (a read, a PUT, or open_ticket with its key). A 429 was refused before anything.
        repeatable = method in ("GET", "PUT") or (path == "/tickets" and bool(idempotency_key))
        for attempt in range(1, self.attempts + 1):
            wait = 2 ** (attempt - 1)
            request = urllib.request.Request(self.api + path + (f"?{search}" if search else ""), data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    content = response.read()
                    return content if binary else json.loads(content)
            except urllib.error.HTTPError as error:
                text = error.read().decode("utf-8", "replace")
                retry = error.code == 429 or (repeatable and error.code in (502, 503, 504))
                if not retry or attempt == self.attempts:
                    try:
                        parsed = json.loads(text)
                    except ValueError:
                        parsed = None
                    message = parsed.get("error", text) if isinstance(parsed, dict) else text[:300]
                    raise DatickError(error.code, message, parsed) from None
                after = error.headers.get("Retry-After", "")
                wait = int(after) if after.isdigit() else wait
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if not repeatable or attempt == self.attempts:
                    raise
            time.sleep(wait)

    def all(self, name, **query):
        """Every item of a list, page after page: all("list_tickets", status="open")"""
        key, paging = LISTS[name]
        while True:
            page = getattr(self, name)(**query)
            yield from page[key]
            offset = int(query.get("offset") or 0) + len(page[key])
            if paging == "cursor" and page.get("next_cursor"):
                query["cursor"] = page["next_cursor"]
            elif paging == "offset" and page[key] and offset < page["total"]:
                query["offset"] = offset
            else:
                return

    def get_space(self):
        """GET /space"""
        return self.call("GET", "/space")

    def list_tickets(self, **query):
        """GET /tickets (read_tickets). Filters: status, contact_id, limit, cursor"""
        return self.call("GET", "/tickets", query=query)

    def get_ticket(self, id):
        """GET /tickets/{id} (read_tickets)"""
        return self.call("GET", f"/tickets/{int(id)}")

    def download_attachment(self, id, file_id):
        """GET /tickets/{id}/attachments/{fileId} (read_tickets)"""
        return self.call("GET", f"/tickets/{int(id)}/attachments/{int(file_id)}", binary=True)

    def close_ticket(self, id, **body):
        """POST /tickets/{id}/close (close_tickets)"""
        return self.call("POST", f"/tickets/{int(id)}/close", body=body)

    def list_contacts(self, **query):
        """GET /contacts (read_contacts). Filters: q, limit, cursor"""
        return self.call("GET", "/contacts", query=query)

    def get_contact(self, id):
        """GET /contacts/{id} (read_contacts)"""
        return self.call("GET", f"/contacts/{int(id)}")

    def get_stats(self):
        """GET /stats (read_stats)"""
        return self.call("GET", "/stats")

    def open_ticket(self, idempotency_key=None, **body):
        """POST /tickets (create_tickets). Fields: requester, type, subject, message, priority, tags, cc, fields, notify"""
        return self.call("POST", "/tickets", body=body, idempotency_key=idempotency_key)

    def reply_to_ticket(self, id, **body):
        """POST /tickets/{id}/reply (reply_tickets). Fields: message, anonymous"""
        return self.call("POST", f"/tickets/{int(id)}/reply", body=body)

    def add_note(self, id, **body):
        """POST /tickets/{id}/notes (reply_tickets). Fields: message"""
        return self.call("POST", f"/tickets/{int(id)}/notes", body=body)

    def resolve_ticket(self, id, **body):
        """POST /tickets/{id}/resolve (update_tickets). Fields: solution"""
        return self.call("POST", f"/tickets/{int(id)}/resolve", body=body)

    def update_ticket(self, id, **body):
        """PATCH /tickets/{id} (update_tickets). Fields: type, priority, stage, team_id, assignees_add, tags_add, fields, cc_add"""
        return self.call("PATCH", f"/tickets/{int(id)}", body=body)

    def link_ticket(self, id, **body):
        """POST /tickets/{id}/links (update_tickets). Fields: ticket_id, relation"""
        return self.call("POST", f"/tickets/{int(id)}/links", body=body)

    def unlink_ticket(self, id, other):
        """DELETE /tickets/{id}/links/{other} (update_tickets)"""
        return self.call("DELETE", f"/tickets/{int(id)}/links/{int(other)}")

    def list_assets(self, **query):
        """GET /assets (read_assets). Filters: type, status, serial, q, offset"""
        return self.call("GET", "/assets", query=query)

    def get_asset(self, id):
        """GET /assets/{id} (read_assets)"""
        return self.call("GET", f"/assets/{int(id)}")

    def put_asset(self, **body):
        """PUT /assets (write_assets). Fields: type, name, serial, status, location, organization, fields"""
        return self.call("PUT", "/assets", body=body)

    def list_organizations(self, **query):
        """GET /organizations (read_contacts). Filters: q, domain, offset"""
        return self.call("GET", "/organizations", query=query)

    def get_organization(self, id):
        """GET /organizations/{id} (read_contacts)"""
        return self.call("GET", f"/organizations/{int(id)}")

    def create_organization(self, **body):
        """POST /organizations (write_contacts). Fields: name, domains, team_id, fields, notes"""
        return self.call("POST", "/organizations", body=body)

    def update_organization(self, id, **body):
        """PATCH /organizations/{id} (write_contacts). Fields: team_id, fields"""
        return self.call("PATCH", f"/organizations/{int(id)}", body=body)

    def create_contact(self, **body):
        """POST /contacts (write_contacts). Fields: email, name, organization_id"""
        return self.call("POST", "/contacts", body=body)

    def update_contact(self, id, **body):
        """PATCH /contacts/{id} (write_contacts). Fields: name, organization_id"""
        return self.call("PATCH", f"/contacts/{int(id)}", body=body)

    def list_articles(self, **query):
        """GET /articles (read_articles). Filters: q, status, visibility, lang, limit, cursor"""
        return self.call("GET", "/articles", query=query)

    def get_article(self, id):
        """GET /articles/{id} (read_articles)"""
        return self.call("GET", f"/articles/{int(id)}")

    def create_article(self, **body):
        """POST /articles (write_articles). Fields: title, content, category, visibility, status, lang"""
        return self.call("POST", "/articles", body=body)

    def update_article(self, id, **body):
        """PATCH /articles/{id} (write_articles). Fields: content"""
        return self.call("PATCH", f"/articles/{int(id)}", body=body)

    def list_object_types(self):
        """GET /object-types (read_objects)"""
        return self.call("GET", "/object-types")

    def list_objects(self, **query):
        """GET /objects (read_objects). Filters: type_id, contact_id, organization_id, ticket_id, offset, q"""
        return self.call("GET", "/objects", query=query)

    def get_object(self, id):
        """GET /objects/{id} (read_objects)"""
        return self.call("GET", f"/objects/{int(id)}")

    def create_object(self, **body):
        """POST /objects (write_objects). Fields: type_id, name, contact_id, fields"""
        return self.call("POST", "/objects", body=body)

    def update_object(self, id, **body):
        """PATCH /objects/{id} (write_objects). Fields: fields"""
        return self.call("PATCH", f"/objects/{int(id)}", body=body)

    def list_problems(self, **query):
        """GET /problems (read_itsm). Filters: status, offset"""
        return self.call("GET", "/problems", query=query)

    def get_problem(self, id):
        """GET /problems/{id} (read_itsm)"""
        return self.call("GET", f"/problems/{int(id)}")

    def create_problem(self, **body):
        """POST /problems (write_itsm). Fields: title, symptoms, team_id"""
        return self.call("POST", "/problems", body=body)

    def update_problem(self, id, **body):
        """PATCH /problems/{id} (write_itsm). Fields: status, workaround"""
        return self.call("PATCH", f"/problems/{int(id)}", body=body)

    def add_ticket_to_problem(self, id, **body):
        """POST /problems/{id}/tickets (write_itsm). Fields: ticket_id"""
        return self.call("POST", f"/problems/{int(id)}/tickets", body=body)

    def resolve_problem(self, id, **body):
        """POST /problems/{id}/resolve (write_itsm). Fields: solution, resolve_tickets"""
        return self.call("POST", f"/problems/{int(id)}/resolve", body=body)

    def list_changes(self, **query):
        """GET /changes (read_itsm). Filters: status, offset"""
        return self.call("GET", "/changes", query=query)

    def get_change(self, id):
        """GET /changes/{id} (read_itsm)"""
        return self.call("GET", f"/changes/{int(id)}")

    def create_change(self, **body):
        """POST /changes (write_itsm). Fields: title, risk, starts_at, ends_at, deploy_plan, rollback_plan"""
        return self.call("POST", "/changes", body=body)

    def update_change(self, id, **body):
        """PATCH /changes/{id} (write_itsm). Fields: impact"""
        return self.call("PATCH", f"/changes/{int(id)}", body=body)

    def set_change_status(self, id, **body):
        """POST /changes/{id}/status (write_itsm). Fields: status"""
        return self.call("POST", f"/changes/{int(id)}/status", body=body)

    def list_loans(self, **query):
        """GET /loans (read_itsm). Filters: view, asset_id"""
        return self.call("GET", "/loans", query=query)

    def create_loan(self, **body):
        """POST /loans (write_itsm). Fields: asset_id, contact_id, starts_on, due_on, hand_over, ticket_id"""
        return self.call("POST", "/loans", body=body)

    def set_loan_status(self, id, **body):
        """POST /loans/{id}/status (write_itsm). Fields: action, maintenance, note"""
        return self.call("POST", f"/loans/{int(id)}/status", body=body)

    def list_contracts(self, **query):
        """GET /contracts (read_itsm). Filters: organization_id, offset"""
        return self.call("GET", "/contracts", query=query)

    def create_contract(self, **body):
        """POST /contracts (write_itsm). Fields: organization_id, name, kind, quota, starts_on, ends_on, auto_renew"""
        return self.call("POST", "/contracts", body=body)

    def update_contract(self, id, **body):
        """PATCH /contracts/{id} (write_itsm). Fields: quota"""
        return self.call("PATCH", f"/contracts/{int(id)}", body=body)

    def list_hooks(self):
        """GET /hooks (manage_hooks)"""
        return self.call("GET", "/hooks")

    def subscribe(self, **body):
        """POST /hooks (manage_hooks). Fields: event, url"""
        return self.call("POST", "/hooks", body=body)

    def unsubscribe(self, id):
        """DELETE /hooks/{id} (manage_hooks)"""
        return self.call("DELETE", f"/hooks/{int(id)}")


def verify_webhook(secret, header, body, max_age=300):
    """Checks the X-Datick-Signature header of a webhook. body: the raw bytes received, before any parsing."""
    match = re.fullmatch(r"t=(\d{1,12}),v1=([0-9a-f]{64})", header or "", re.ASCII)
    if not match:
        return False
    expected = hmac.new(secret.encode(), match[1].encode() + b"." + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, match[2]) and abs(time.time() - int(match[1])) <= max_age
