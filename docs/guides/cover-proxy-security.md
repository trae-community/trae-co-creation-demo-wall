# Cover image proxy rollout

The cover proxy keeps the existing `url` input and `data:image/...;base64,...` output used by poster composition. It accepts HTTPS images from exact trusted hosts, checks all resolved addresses, pins the connection to a checked public address, and never follows redirects. It does not forward client cookies or authorization.

## Image sources

The existing public COS host is supported by default. The host derived from `COS_BUCKET` and `COS_REGION` is also accepted. Add other approved image/CDN hosts through the server-only `COVER_PROXY_ALLOWED_HOSTS` setting (comma-separated hostnames, no scheme, path, port or wildcard). Inventory legacy images, including Supabase, before rollout. Configure only hosts the maintainers approve; a whole provider wildcard is not an equivalent policy.

## Limits and compatibility

- PNG, JPEG, GIF and WebP use the existing upload-image MIME, file-format and dimension checks. SVG, non-image responses, HTTP URLs and non-default ports are rejected.
- The total DNS/request deadline is 8 seconds, with a 5 MiB body cap. Responses are not shared-cacheable.
- Each application process allows at most 8 active reads and 120 proxy calls per minute. Monitor legitimate poster traffic and review these limits before rollout.
- The public endpoint remains available without login, preserving anonymous poster detail previews and downloads. A rejected image uses the existing dark-background fallback; the poster text and QR code remain.

## Release checks

1. Confirm approved hosts from current and representative legacy covers. Convert approved HTTP sources to HTTPS or replace the material; review redirected sources rather than broadly enabling redirects.
2. Run `npm run test:cover-proxy`, lint, type checking and a production build. On the test deployment, compare poster preview/download with current behavior and check missing/oversized/unsupported images.
3. Verify rejection of disallowed destinations and redirects in a controlled test environment. Do not replay internal-network probes against production as a unit test.
4. Purge any previously cached `/api/cover-proxy` responses during rollout. Monitor rejected images, timeouts and rate limits; fix approved source configuration or materials without reopening arbitrary URLs.
5. A recovery must preserve destination filtering. If necessary, disable image fetching temporarily and communicate the poster-background fallback; do not restore the vulnerable proxy.
