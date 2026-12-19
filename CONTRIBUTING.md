# Contributing to EstateLens AI

Thank you for contributing to **EstateLens AI**! Every improvement to valuation accuracy, geospatial/climate adapters, explainability, UI polish, or extension compatibility helps make open real-estate intelligence stronger.

## Development Workflow

1. Fork the repository and create a topic branch from `main` (`git checkout -b feat/your-feature`).
2. Set up the Python virtual environment and Node workspace:
   ```bash
   python -m venv .venv
   # Windows: .\.venv\Scripts\pip.exe install -r requirements.txt
   # Linux/macOS: source .venv/bin/activate && pip install -r requirements.txt
   pnpm install
   ```
3. Ingest verified open datasets and train/register the active ML bundle locally:
   ```bash
   python -m ml.ingestion.run_ingestion
   python -m ml.training.train
   ```

## Quality Gates (Required Before Opening a PR)

All PRs are checked by CI and must pass cleanly:

```bash
# Python static analysis, typing, security & tests
ruff check apps/api ml tests
mypy apps/api ml
bandit -r apps/api/app ml -ll -q
pytest -v

# TypeScript, ESLint, Vitest, Web & Browser Extension builds
pnpm typecheck
pnpm --filter @estatelens/web lint
pnpm test
pnpm build
pnpm build:ext:edge
pnpm build:ext:firefox
```

## Non-Negotiable Data & ML Integrity Rules

- **No fabricated data or scores:** Never generate synthetic property transactions, comparable records, or climate risk scores and label them as real-world data.
- **Keep price categories separate:** `verified_transaction`, `asking_price`, and `rental_price` must never be mixed into a single training target.
- **Leakage-free evaluation:** Group splits and out-of-fold validation must prevent property/locality leakage between train and untouched test partitions.
- **No silent secrets:** Never commit `.env`, API tokens, private keys, or SQLite `.db` files.
