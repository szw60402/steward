# Research notebook

This folder is Steward's scratchpad. It is intentionally temporary.

Use it for:

- requirements we think we want;
- pain points we hit;
- small ideas worth trying;
- prior art and inspiration;
- open questions and decisions.

## Lifecycle

```text
inbox → candidate → exploring → promoted → removed
```

- **inbox:** raw capture, no structure required.
- **candidate:** worth discussing, not yet accepted.
- **exploring:** actively researching or prototyping.
- **promoted:** moved into `docs/`, an issue, or code.
- **removed:** shipped or dropped; delete the entry.

When an item ships, move the durable part into `docs/` or code, then delete it from this folder.
This folder should shrink over time. It is not a second documentation site.

## Files

| File | Use |
|---|---|
| [inbox.md](inbox.md) | Quick capture. Drop thoughts here first. |
| [requirements.md](requirements.md) | Requirements and user stories we are considering. |
| [pain-points.md](pain-points.md) | Things that hurt; workarounds; possible fixes. |
| [ideas.md](ideas.md) | Small features and product ideas. |
| [prior-art.md](prior-art.md) | Similar projects, highlights, and lessons. |
| [sources.md](sources.md) | Links and references. |
| [decisions.md](decisions.md) | Decisions made and the reasoning. |

## Rules

- Add a date to new entries.
- Link the source when you cite a capability or a number.
- Mark status: `seed`, `exploring`, `accepted`, `shipped`, `dropped`.
- Never put tokens, private chat logs, customer data, or credentials here.
- Prefer one line per idea. If it needs a document, it is no longer a small idea.

## Cleanup

Before a release, review this folder:

1. Promote anything that describes shipped behavior.
2. Close or drop stale items.
3. Delete resolved entries.
4. Keep the folder small enough to read in one sitting.