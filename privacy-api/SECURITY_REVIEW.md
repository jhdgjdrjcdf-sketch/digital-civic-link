# Security design review — DCL Privacy Shield

Status: proposed implementation baseline; not independently audited or production verified.

| Threat | Design control | Remaining requirement |
|---|---|---|
| Public frontend compromise | No identity payload or KMS key in frontend; dedicated service and DB | Complete frontend cutover and review CSP/dependencies |
| Privacy DB snapshot theft | AES-256-GCM ciphertext; per-record data key wrapped by KMS | Private network, TLS, encrypted backups, restricted DB roles |
| App DB compromise | Identity data lives in a separate database | Ensure the two databases use separate credentials and network boundaries |
| QR enumeration | 256-bit random tokens; only SHA-256 hashes stored | Edge rate limiting and token revocation monitoring |
| Admin account compromise | Private admin allowlist plus Supabase `aal2` check | Enforce MFA enrollment and hardware-backed admin access where possible |
| Sensitive log leakage | No PII in audit events; verification token path redacted in service trace span | Configure proxies/APM not to log Authorization headers, bodies, or QR paths |
| Over-retention | Optional purge worker | Set retention only after legal/policy approval and test restore/deletion |
| Malformed uploads | MIME allowlist, magic-byte checks, size cap | Add malware scanning/CDR if the threat model requires it |
| Service abuse | Request body cap and bounded upstream timeout | Configure WAF/ingress rate limits and alerting |

## Release blockers

- Compile, test, lint, dependency audit, and inspect generated SBOM.
- Review AWS KMS key policy and workload IAM role.
- Create separate DB roles: migration owner and restricted runtime user.
- Verify the private database has no public Data API and is reachable only from the service network.
- Run tests for cross-user access, admin MFA, token revocation, duplicate submissions, failed KMS calls, retention behavior, and backup restore.
- Review the complete frontend and proxy logging path before accepting real identity data.
