# Contributing

Steward is at the design stage. The most useful contributions right now are:

- real-world task traces (with secrets removed);
- critiques of the domain model and routing assumptions;
- platform adapter research;
- small, focused implementations of one layer.

## Before you code

Open an issue describing:

- the problem;
- the layer you want to change;
- the smallest acceptable implementation;
- what is explicitly out of scope.

This keeps the architecture coherent and avoids parallel reinvention.

## Ground rules

- Do not commit credentials, tokens, private chat logs, or customer data.
- Do not add a new channel or agent adapter without a test or a reproducible manual check.
- Keep the core channel-neutral. Platform-specific rendering belongs in adapters.
- Do not make irreversible actions automatic by default. Approvals are a feature.
- Preserve the user's original request in any task brief.
- Use hard budgets; do not rely on prompt instructions to stop runaway loops.

## Commit style

- One logical change per commit.
- Write a short imperative subject.
- Explain the "why" in the body when it is not obvious.
- Do not add AI attribution or generated-by trailers.

## Pull requests

- Describe the problem and the chosen approach.
- List what you tested and what you did not.
- Note any security or cost implications.
- Keep the diff small enough to review.

## License

By contributing, you agree that your contribution is licensed under the MIT License.