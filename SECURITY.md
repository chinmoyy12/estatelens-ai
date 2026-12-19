# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **EstateLens AI**, please report it responsibly rather than opening a public issue:

1. Use GitHub's **Private Vulnerability Reporting** ("Security" -> "Advisories" -> "Report a vulnerability") on this repository, or contact `@chinmoyy12` directly.
2. Include reproduction steps, affected files/endpoints, and potential impact.

## Implemented Security Controls

- **Authentication & Passwords:** Argon2id password hashing (`argon2-cffi`), short-lived HS256 JWT access tokens, and rotating revocable refresh tokens stored in SQL.
- **Authorization & Privacy:** Strict user-ownership validation across saved properties, prediction history, portfolios, and valuation reviews; never exposes private user data across accounts.
- **Browser Extension Least Privilege:** Only reads visible listing / JSON-LD metadata on explicit user action or opt-in listing detection; never stores passwords in extension storage.
- **API Hardening:** Pydantic input validation, SQLAlchemy ORM parameterized queries, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), CORS allow-lists, and per-IP rate limiting.
- **Static Security Scanning:** `bandit` (`-ll`) runs continuously in local checks and GitHub Actions CI.
