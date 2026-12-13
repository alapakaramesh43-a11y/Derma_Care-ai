---
milestone: v1.0 — AI Skin Screening & Care Platform
version: 1.0.0
updated: 2026-12-13T10:25:00+05:30
---

# Roadmap

> **Current Phase:** 1 - Project Foundation & Screening Engine
> **Status:** planning

## Must-Haves (from SPEC)
- [ ] Real image decoding, $224\times 224$ preprocessing, quality gate, and dermatological visual biomarker extraction
- [ ] Multimodal Hybrid CNN+ViT-inspired image + symptom (`itching`, `redness`, `pain`, `swelling`, `duration`) classifier with uncertainty flagging
- [ ] Personalized skin-care, nutrition, and dermatologist triage recommendations + medical disclaimer
- [ ] Interactive web UI with upload/webcam/sample capture, attention heatmap overlay, explainability, and IEEE 2026 base paper reference
- [ ] Passing unit/API tests, production build, live browser verification, and CodeRabbit review

---

## Phases

### Phase 1: Project Foundation & Multimodal Screening Engine
**Status:** ⬜ Not Started
**Objective:** Scaffold the TypeScript monorepo/app (`client` + `server` + shared schemas), implement deterministic skin image decoding, $224\times 224$ preprocessing, visual feature + 4×4 patch attention extraction, symptom fusion classifier, confidence/uncertainty calibration, and personalized skin-care/nutrition/triage knowledge engine with comprehensive unit tests.
**Requirements:** REQ-02, REQ-03, REQ-04, REQ-05, REQ-06

### Phase 2: Backend API & Synthetic Clinical Validation Suite
**Status:** ⬜ Not Started
**Objective:** Expose Express API endpoints (`/api/health`, `/api/screen`, `/api/conditions`, `/api/samples`), add deterministic synthetic skin-lesion test fixtures (for Eczema, Psoriasis, Acne, Tinea, Pigmented Lesion, Healthy, and Low-Quality Blurry), and verify API endpoints with integration tests.
**Requirements:** REQ-01, REQ-02, REQ-03, REQ-04, REQ-07

### Phase 3: Interactive Clinical Web UI & Visualization
**Status:** ⬜ Not Started
**Objective:** Build the responsive React + Tailwind web application featuring the multimodal intake workflow (upload, webcam capture, sample presets, symptom sliders/duration), interactive 4×4 patch attention heatmap overlay on the preprocessed image, confidence/uncertainty banner, skin-care & nutrition recommendation cards, triage guidance, printable summary report, IEEE 2026 research gap comparison, and prominent medical disclaimer.
**Requirements:** REQ-01, REQ-04, REQ-05, REQ-06

### Phase 4: Ralph Loop Verification, Browser E2E & CodeRabbit Review
**Status:** ⬜ Not Started
**Objective:** Run iterative Ralph Loop verification (`typecheck`, `vitest`, production `build`, live server HTTP & browser UI verification) and CodeRabbit review (`code-reviewer` / CLI check), fixing any discovered defects until every gate passes.
**Requirements:** REQ-07

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 | ⬜ | 0/2 | — |
| 2 | ⬜ | 0/1 | — |
| 3 | ⬜ | 0/2 | — |
| 4 | ⬜ | 0/1 | — |
