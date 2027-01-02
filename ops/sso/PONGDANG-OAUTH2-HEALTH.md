# Pongdang login proxy readiness

The separate `pongdang-domain` stack uses a pinned OAuth2 Proxy image without a
shell. Its read-only probe calls `GET /ready` on the container loopback address
(port 4180) and accepts HTTP 200 only. It reads no credentials and emits no
response data. This check does not exercise a user login.

Use the production host architecture and the account that owns the domain stack.
Run from the repository root. Keep the private Compose file outside the repository
and save a private copy before editing it.

```sh
dir="$HOME/.config/pongdang-domain"
python3 -B -m unittest discover -s ops/sso -p test_pongdang_oauth2_ready.py
cc -static -Os -s -Wall -Wextra -Werror ops/sso/pongdang-oauth2-ready.c -o "$dir/oauth2-ready.new"
chmod 0555 "$dir/oauth2-ready.new"
mv "$dir/oauth2-ready.new" "$dir/oauth2-ready"
install -m 0644 ops/sso/pongdang-oauth2-health.compose.yml "$dir/"
```

Add the following key under the existing `services.oauth2` in `compose.yml`,
keeping the pinned image, confidential mounts, and all other services intact.

```yaml
    extends:
      file: ./pongdang-oauth2-health.compose.yml
      service: oauth2
```

Under the portfolio deployment lock, validate and recreate only this proxy.
Recreate it again after replacing the probe binary to refresh its bind mount.

```sh
docker compose -f "$dir/compose.yml" config --quiet
docker compose -f "$dir/compose.yml" up -d --no-deps --pull never --force-recreate --wait --wait-timeout 90 oauth2
curl -fsS -o /dev/null http://127.0.0.1:4188/ready
```

For rollback restore the private Compose copy and recreate the same service.
