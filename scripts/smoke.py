"""Run against a local MeterFlow stack. Creates two new disposable accounts."""
import json
import os
import secrets
import urllib.error
import urllib.request

BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def call(method, path, expected, token=None, body=None, key=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if key:
        headers["X-API-Key"] = key
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data, headers, method=method)
    try:
        response = HTTP.open(request, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        if response.status != expected:
            raise RuntimeError(f"{method} {path} expected {expected}, got {response.status}")
        return json.loads(response.read() or b"{}")


def register(plan):
    credentials = {
        "email": f"smoke-{secrets.token_hex(8)}@example.com",
        "password": secrets.token_urlsafe(24),
    }
    call("POST", "/api/v1/auth/register", 201,
         body=dict(credentials, organizationName="Smoke " + plan, plan=plan))
    return call("POST", "/api/v1/auth/login", 200, body=credentials)["accessToken"]


def main():
    owner, other = register("FREE"), register("PRO")
    keys = "/api/v1/keys"
    quote = "/gateway/v1/quote"
    key = call("POST", keys, 201, owner, {"name": "Demo"})
    key_path = keys + "/" + key["id"]
    call("POST", keys, 409, owner, {"name": "Over limit"})
    assert "secret" not in call("GET", keys, 200, owner)["items"][0]
    assert call("GET", keys, 200, other)["items"] == []
    call("DELETE", key_path, 404, other)
    call("GET", quote, 401)
    result = call("GET", quote, 200, key=key["secret"])
    assert result["quote"] == "Stay curious."
    call("DELETE", key_path, 204, owner)
    call("GET", quote, 401, key=key["secret"])
    for token, count in [(owner, 1), (other, 0)]:
        assert call("GET", "/api/v1/usage", 200, token)["admitted"] == count
        assert len(call("GET", "/api/v1/requests", 200, token)["items"]) == count
    print("Smoke passed: accounts, isolation, key limits, quote, revocation, metering")


if __name__ == "__main__":
    main()
