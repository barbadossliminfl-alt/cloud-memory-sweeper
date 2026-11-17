# Twinly roadmap
- [x] Retain populated libraries independently when switching between OneDrive and iCloud; regression tests verify no repeated loading
- [x] Distinguish Microsoft permission failures from app login in the OneDrive error message
- [x] Fix OneDrive sign-in loading error; verified card opens Microsoft and email advances to Authenticator
- [x] Duplicate engine (exact + look-alike, photos + videos), best-pick, review, confirm, delete
- [x] iCloud Photos via iCloud for Windows folder, with folder tree
- [x] Sample photo demo
- [x] OneDrive card opens the owner's linked OneDrive (folder tree, scan, Recycle Bin delete)
- [ ] Verify OneDrive consent and folder access end-to-end — blocked: Microsoft connection returns a token-exchange failure; updated credentials still need successful consent
- [ ] Google Photos — blocked by Google: no full-library access or deletion for outside apps
