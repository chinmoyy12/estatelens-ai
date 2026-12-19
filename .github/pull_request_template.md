## Summary
Describe the changes made and which components (`apps/web`, `apps/api`, `apps/extension`, `ml/`) are affected.

## Verification Checklist
- [ ] `ruff check apps/api ml tests` & `mypy apps/api ml` passed
- [ ] `bandit -r apps/api/app ml -ll -q` & `pytest -v` passed
- [ ] `pnpm typecheck`, `pnpm --filter @estatelens/web lint`, `pnpm test`, & `pnpm build` passed
- [ ] No secrets, `.env`, or local `.db` artifacts included
