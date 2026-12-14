#!/usr/bin/env python3
"""Mock providers for the zen-failover test.

Port 18081 (mockgo): every paid chat completion returns HTTP 429 with a
transient rate-limit wording (a plan with quota left can answer like this).
A free model — or the billed `spark` with a per-model override — returns HTTP
503 "Upstream request failed" when the prompt contains "upstream" (scenarios
9d, 9f) — or only on its first request when the prompt contains
"upstream-blip" (scenario 9e).
Port 18083 (mockai): HTTP 429 with an exhausted-quota wording — or the
transient wording when the prompt contains "transient" (scenario 5).
Port 18082 (mockds): streams a minimal OpenAI-compatible completion.

Every request is appended to $MOCK_LOG (JSON lines).
"""
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG = os.environ.get("MOCK_LOG", "/tmp/opencode/zen-failover-test/mock.jsonl")
lock = threading.Lock()
BLIP = {"seen": False}
UPSTREAM_UNAVAILABLE = {
    "type": "error",
    "status": 503,
    "code": "server_error",
    "message": "Upstream request failed: Endpoint is unavailable.",
    "error": {
        "type": "server_error",
        "code": "server_error",
        "message": "Upstream request failed: Endpoint is unavailable.",
        "param": None,
    },
}


def record(port, path, body):
    entry = {
        "ts": time.time(),
        "port": port,
        "path": path,
        "model": body.get("model"),
        "stream": body.get("stream"),
        "messages": len(body.get("messages") or []),
        "last": ((body.get("messages") or [{}])[-1].get("content") or "")[:120]
        if body.get("messages")
        else "",
    }
    with lock, open(LOG, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False) + "\n")


def chunk(payload):
    return f"data: {json.dumps(payload)}\n\n".encode()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *args):
        pass

    def flipped(self):
        """18083 answers successfully once $MOCK_FLIP exists (plan restored)."""
        flip = os.environ.get("MOCK_FLIP")
        return bool(flip and os.path.exists(flip))

    def first_blip(self):
        """Only the first request of scenario 9e fails; the retry succeeds."""
        with lock:
            if BLIP["seen"]:
                return False
            BLIP["seen"] = True
            return True

    def _send(self, status, payload, headers=None):
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.endswith("/models"):
            self._send(200, {"object": "list", "data": [{"id": "deepseek-flash", "object": "model"}]})
            return
        self._send(404, {"error": {"message": "not found"}})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except Exception:
            body = {}
        port = self.server.server_address[1]
        record(port, self.path, body)
        model = str(body.get("model") or "")
        free = model.endswith("-free")
        messages = [m for m in (body.get("messages") or []) if isinstance(m, dict)]

        # Scenario 9d/9e/9f: the upstream is unavailable. A plain "upstream"
        # prompt always fails; "upstream-blip" fails only once, so the runtime's
        # retry succeeds and no outage is recorded. `spark` is billed: it fails
        # only through its per-model override (scenario 9f).
        if port == 18081 and (free or model == "spark"):
            text = "\n".join(str(m.get("content") or "") for m in messages)
            if "upstream" in text and ("upstream-blip" not in text or self.first_blip()):
                self._send(503, UPSTREAM_UNAVAILABLE)
                return

        # Scenario 9h: the real gateway sends the daily cap's retry-after inside
        # the JSON body (`headers.retry-after`) with no HTTP Retry-After header,
        # so the runtime reports no `retryAfterMs` and the plugin has to read it
        # from the body. Checked first: "freecap-body" also contains "freecap".
        if port == 18081 and free and any("freecap-body" in str(m.get("content") or "") for m in messages):
            self._send(
                429,
                {
                    "type": "error",
                    "status": 429,
                    "code": "rate_limit_error",
                    "message": "Rate limit exceeded. Please try again later.",
                    "error": {
                        "type": "rate_limit_error",
                        "code": "rate_limit_error",
                        "message": "Rate limit exceeded. Please try again later.",
                    },
                    "headers": {"retry-after": "2"},
                },
            )
            return

        # Scenario 9: the free pool itself is capped. Any free model that sees a
        # "freecap" prompt answers 429 and asks for a two-second reset, so the
        # plugin records a cap and moves the session to the fallback. Here the
        # reset arrives as a real HTTP Retry-After header.
        if port == 18081 and free and any("freecap" in str(m.get("content") or "") for m in messages):
            self._send(
                429,
                {"error": {"message": "Rate limit exceeded. Please try again later.", "type": "server_error"}},
                {"Retry-After": "2"},
            )
            return

        if (port == 18081 and not free) or (port == 18083 and not self.flipped()):
            messages = [m for m in (body.get("messages") or []) if isinstance(m, dict)]
            transient = any("transient" in str(m.get("content") or "") for m in messages)
            if port == 18083 and not transient:
                payload = {
                    "error": {
                        "message": "You have hit your usage limit for gpt-6.1-sol.",
                        "type": "usage_limit_reached",
                        "code": "usage_limit_reached",
                    }
                }
            else:
                payload = {
                    "error": {
                        "message": "Rate limit reached for requests per min (RPM)",
                        "type": "rate_limit_error",
                        "code": "rate_limit_exceeded",
                    }
                }
            self._send(429, payload)
            return

        answer = "OK-PRIMARY" if port == 18083 else "OK-FALLBACK"
        if port == 18081 and free:
            answer = "OK-FREE"

        if not body.get("stream"):
            self._send(
                200,
                {
                    "id": "chatcmpl-mock",
                    "object": "chat.completion",
                    "created": int(time.time()),
                    "model": body.get("model") or "deepseek-flash",
                    "choices": [
                        {
                            "index": 0,
                            "message": {"role": "assistant", "content": answer},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 12},
                },
            )
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        model = body.get("model") or "deepseek-flash"
        base = {
            "id": "chatcmpl-mock",
            "object": "chat.completion.chunk",
            "created": int(time.time()),
            "model": model,
        }
        self.wfile.write(chunk({**base, "choices": [{"index": 0, "delta": {"role": "assistant"}, "finish_reason": None}]}))
        self.wfile.write(chunk({**base, "choices": [{"index": 0, "delta": {"content": answer}, "finish_reason": None}]}))
        self.wfile.write(
            chunk(
                {
                    **base,
                    "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 2, "total_tokens": 12},
                }
            )
        )
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()


def serve(port):
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    open(LOG, "w").close()
    threading.Thread(target=serve, args=(18082,), daemon=True).start()
    threading.Thread(target=serve, args=(18083,), daemon=True).start()
    serve(18081)
