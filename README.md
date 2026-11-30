# Phishing & MFA — Senior Project

**Live showcase:** https://lucaeboss.github.io/phishing-mfa-showcase/
**Try the lab in your browser:** https://lucaeboss.github.io/phishing-mfa-showcase/try/

A study of the modern credential-phishing chain — from rogue access points to
real-time adversary-in-the-middle session theft — and the phishing-resistant
authentication (FIDO2 / passkeys) that defeats it.

## What's in this repository

- **`/` (root)** — the public **showcase site** (`index.html`), deployed with
  GitHub Pages. This is the presentation-facing part of the project.
- **`/try`** — a **browser-only edition of the lab**. Every stage runs entirely
  client-side, so anyone can work through the whole attack-and-defense chain at
  the live URL above with no install. Nothing typed is transmitted; the
  "attacker" is a simulation in your own browser — except the passkey stage,
  which calls your device's real WebAuthn hardware.
- **`/lab`** — the full **training lab** (Python / Flask), with a real backend,
  session store, TOTP, server-verified WebAuthn, and a capture log. Run it
  locally, or open it in GitHub Codespaces (below).

## Three ways to run it

1. **Browser-only** — open [`/try`](https://lucaeboss.github.io/phishing-mfa-showcase/try/). No install, nothing to set up.
2. **Codespaces** — [open the full Python lab in a cloud workspace](https://codespaces.new/lucaeboss/phishing-mfa-showcase?quickstart=1).
   When the container is ready, in the terminal run `cd lab && python app.py`,
   then open the forwarded port **5000**. Seeded login:
   `victim@examplecorp.test` / `Password123!`.
3. **Locally** — `cd lab && pip install -r requirements.txt && python app.py`,
   then browse to `http://localhost:5000`.

> **Passkey-stage note.** The Python lab pins its WebAuthn origin to
> `http://localhost:5000` by default, so the passkey stage (04) is reliable when
> run **locally**. In Codespaces the forwarded origin differs, so use the
> **browser-only** `/try` edition for the passkey demo there — it binds to the
> live `github.io` origin and works out of the box. (The Python lab can be
> pointed at another origin with the `LAB_RP_ID` / `LAB_ORIGIN` env vars.)

## Why the full backend isn't on the public site

GitHub Pages is static and cannot run the Flask backend. Just as importantly,
the lab's credential-capture page must never sit live on the public internet.
So the **browser-only** edition is what's published — it keeps every input
inside the visitor's own browser and sends nothing anywhere — while the
**backend** version runs only on an isolated local or container host.
See [`lab/README.md`](lab/README.md) and
[`lab/docs/scope-and-ethics.md`](lab/docs/scope-and-ethics.md).

## Scope & ethics

Everything targets a fictional service built for the lab. The project never
clones, proxies, or contacts a real website or identity provider, and is for
education and defense only.

---
Author: **Luca Caramihai** · Advisor: **Dr. Stephanos Mavromoustakos** · Field: **Cybersecurity**
