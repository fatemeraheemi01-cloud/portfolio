# ARCHITECTURE DECISIONS (ADR)

Every significant architectural decision should be recorded here.

---

## ADR-001

Decision

Use a desktop operating system metaphor instead of a traditional scrolling website.

Reason

Creates a memorable experience and better showcases interaction design skills.

---

## ADR-002

Decision

Separate Desktop Manager from Window Manager.

Reason

Single responsibility.

Better scalability.

Cleaner architecture.

---

## ADR-003

Decision

Use an App Registry instead of manually connecting applications.

Reason

Future plugin support.

Easy scalability.

---

## ADR-004

Decision

Use Design Tokens as the single source of truth.

Reason

Theme switching without rewriting components.

---

## ADR-005

Decision

Separate content from application logic.

Reason

Easy maintenance.

Future CMS compatibility.

---

## ADR-006

Decision

Applications communicate through shared managers and events instead of directly.

Reason

Loose coupling.

Better maintainability.

---

## ADR-007

Decision

Every application behaves like a native desktop application.

Reason

Consistent operating system experience.

---

## ADR-008

Decision

Prefer reusable components over feature-specific implementations.

Reason

Cleaner codebase.

Lower maintenance cost.

---

## ADR-009

Decision

Motion exists to communicate relationships, not to decorate the interface.

Reason

Better usability.

Higher perceived quality.

---

## ADR-010

Decision

The project prioritizes long-term maintainability over rapid implementation.

Reason

The portfolio should evolve for years without architectural rewrites.

---

# Rule

Whenever a major technical or design decision changes, create a new ADR instead of editing previous ones.

Architecture history should remain transparent.