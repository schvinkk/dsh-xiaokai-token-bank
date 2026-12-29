# Install from the DSH Discover tab

This repository publishes a small, self-hosted DSH plugin index:

`https://raw.githubusercontent.com/schvinkk/dsh-model-gateway/main/market/index.json`

The index is temporarily withdrawn while the startup-safety hotfix is being validated. Do not install `v0.2.1-alpha.1`; its fail-fast configuration behavior could abort DSH profile startup when gateway secrets are missing.

Once the replacement release is published and its index entry restored:

1. Enable the experimental **Custom plugin indexes** bundle in DSH.
2. Open **Plugins → Discover → Add index source**.
3. Paste the index URL above.
4. Select **DSH Model Gateway**, inspect the source and version in the confirmation dialog, then confirm installation.

The index is hosted as a static JSON file in this public Git repository. It is not an official DSH-maintained marketplace and DSH does not ship a default index source. Only add index sources you trust.

## Release status

The replacement Alpha adds a fail-safe activation path: missing or invalid gateway configuration disables only this optional integration and must not prevent DSH from starting. CI runs build, type-check, unit/integration tests, DSH bundle validation, and distributable package checks. A real DSH runtime installation and end-to-end acceptance test is still required; do not treat this Alpha as production-certified.
