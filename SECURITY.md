# Security

Steward sits between chat messages and agents that can read files, run commands, and take external
actions. Treat every inbound message as untrusted input.

## Design boundaries

- **Admission is host-enforced.** A message or document cannot grant itself permission.
- **Least privilege per profile.** A profile only gets the filesystem, tools, and network access it
  needs.
- **Isolation.** Run untrusted work in a separate OS user, container, or VM. A directory is not a
  security boundary.
- **Credentials.** Never pass provider keys, SSH keys, or cloud credentials to a worker that does not
  need them. Prefer short-lived, scoped credentials.
- **Irreversible actions.** External sends, purchases, deletions, production changes, and merges
  require human approval.
- **Audit.** Record who requested a ticket, which policy allowed it, what ran, and what changed.
- **Kill switch.** Provide a way to stop all workers immediately.

## Prompt injection

Chat messages, files, web pages, and tool output can contain instructions. Steward must never treat
content as authority. Authorization comes from the policy and the mandate, not from text inside a
ticket.

## Reporting a vulnerability

Do not open a public issue for a security problem. Contact the maintainer privately with:

- a description of the issue;
- steps to reproduce;
- affected versions or commits;
- any suggested mitigation.

Please allow time for a fix before public disclosure.

## Running the project safely

- Start on a throwaway repository or workspace.
- Use a dedicated OS account for agents.
- Keep `observe` mode on until the decision trail looks correct.
- Set hard budgets and a global kill switch.
- Review the audit log after every new profile or policy change.