"""Run from the project root against the local Compose database only."""
from concurrent.futures import ThreadPoolExecutor
import subprocess
from uuid import UUID
from threading import Barrier
import urllib.error
import urllib.request
import json
from smoke import BASE, HTTP, register, call


def main():
    if BASE not in ("http://127.0.0.1:3000", "http://localhost:3000"):
        raise ValueError("Use the local Compose dashboard")
    owner = register("PRO")
    keys = [call("POST", "/api/v1/keys", 201, owner, {"name": label})
            for label in ("Alpha", "Beta")]
    # Seed only the brand-new test tenant. No existing counter can be overwritten.
    sql = f"""
        INSERT INTO monthly_usage (organization_id, month_start, used)
        SELECT organization_id, date_trunc('month', now() AT TIME ZONE 'UTC')::date, 49999
        FROM api_key WHERE id = '{UUID(keys[0]["id"])}'
    """
    subprocess.run(["docker", "compose", "exec", "-T", "postgres", "psql",
                    "-U", "meterflow", "-d", "meterflow", "-v", "ON_ERROR_STOP=1", "-c", sql],
                   check=True)
    assert call("GET", "/api/v1/usage", 200, owner)["remaining"] == 1
    start = Barrier(20, timeout=15)

    def attempt(index):
        request = urllib.request.Request(BASE + "/gateway/v1/quote",
                                         headers={"X-API-Key": keys[index % 2]["secret"]})
        start.wait()
        try:
            with HTTP.open(request, timeout=15) as response:
                return response.status
        except urllib.error.HTTPError as error:
            assert error.code == 429 and json.load(error)["code"] == "MONTHLY_QUOTA_EXCEEDED"
            return error.code

    with ThreadPoolExecutor(max_workers=20) as pool:
        results = list(pool.map(attempt, range(20)))
    assert results.count(200) == 1 and results.count(429) == 19, results
    assert call("GET", "/api/v1/usage", 200, owner)["admitted"] == 50000
    assert len(call("GET", "/api/v1/requests", 200, owner)["items"]) == 1
    print("Monthly quota passed across two keys: 1 success, 19 rejections, 1 event")


if __name__ == "__main__":
    main()
