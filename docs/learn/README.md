# Learn this product

You did not write this code by hand, so this folder explains it two ways: **what the product is for** (the quality and regulatory side) and **how it is built** (the technical side). Read in this order.

| # | File | Read it to understand | Time |
|---|---|---|---|
| 1 | [01-domain-primer.md](01-domain-primer.md) | Why a QMS exists, what ISO 13485 asks for, and every term used on screen | 20 min |
| 2 | [02-how-it-is-built.md](02-how-it-is-built.md) | The architecture, the rules the code follows, and where things live | 25 min |
| 3 | [03-module-guide.md](03-module-guide.md) | Each module: purpose, ISO clause, who does what, the states a record goes through | 40 min |
| 4 | [04-field-reference.md](04-field-reference.md) | Every field on every screen and what it means | reference |
| 5 | [05-hands-on-exercises.md](05-hands-on-exercises.md) | Short exercises that make the ideas stick | 1 hour |

Also useful: the PDF user guide (`docs/user-guide/QMS-User-Guide.pdf`) shows each screen with a screenshot, and `docs/requirements/*.md` lists what each module must do (the "requirement IDs" such as DOC-REQ-012 you see in tests).

## Honest limits of these notes

- The domain notes explain the standard in plain words. They are **not** legal or regulatory advice, and several company-specific rules are still open questions for the Head of Quality (kept locally, not in the repository, because the company material is confidential).
- Field meanings in file 4 were written from the screen labels. Some common labels (such as "Scope" or "Kind") have a general meaning; the module guide gives the specific one.
- Demo values are marked "(demo)" in the app. They are examples, not Reach Global's real limits.
