# SPEC.md — Project Specification

> **Status**: `FINALIZED`
>
> ⚠️ **Planning Lock**: No code may be written until this spec is marked `FINALIZED`.

## Vision
Build an integrated, explainable **AI-Based Skin Disease Screening Web Application** (Velammal Institute of Technology, Dept. of CSE, 2026–2027) that bridges the research gaps of the 2026 IEEE base paper (*"Skin Disease Detection using a Hybrid CNN and Vision Transformer Model"*, Namasivayam et al., ICCMC 2026, DOI: `10.1109/ICCMC69250.2026.11625204`) by fusing skin-image computer vision analysis with user-reported symptoms (`itching`, `redness`, `pain`, `swelling`, `duration`), displaying calibrated confidence and uncertainty flags, and delivering personalized skin-care, nutrition, and dermatologist consultation guidance in a single platform.

## Goals
1. **Multimodal Screening Pipeline** — Capture or upload a skin image, preprocess and extract real dermatological visual features (erythema, pigmentation, border irregularity, asymmetry, texture/scaling, local CNN-style edge/patch features, and global 4×4 ViT-style patch attention), and fuse them with user symptoms (`itching`, `redness`, `pain`, `swelling`, `duration`).
2. **Calibrated Confidence & Explainability** — Output top condition probabilities, confidence percentage, prediction entropy/margin, automatic low-confidence / uncertain case flagging, visual attention map overlay, and feature-contribution breakdown.
3. **Personalized Care, Nutrition & Triage Guidance** — Deliver condition- and symptom-tailored skin-care routines, evidence-informed nutrition recommendations, and clear professional consultation guidance (Routine / Recommended Visit / Prompt Evaluation).
4. **Medical Safety & Academic Traceability** — Prominently display the preliminary-screening disclaimer across the interface and reports, and document the 2026 IEEE base paper comparison and research gaps addressed.

## Non-Goals (Out of Scope)
- Replacing certified clinical dermatological diagnosis, biopsy, or prescription prescribing.
- External cloud PHI storage or user account/HIPAA authentication database in v1.0 (all screening runs locally/statelessly in-session with optional local JSON/printable report export).
- Training large multi-gigabyte GPU neural networks from scratch inside the web runtime.

## Users
- **Individuals / Patients** seeking preliminary skin-health screening, educational skin-care routines, general nutrition guidance, and help deciding when to consult a dermatologist.
- **Academic Evaluators / Reviewers** evaluating the 2026 IEEE Hybrid CNN + Vision Transformer extension, multimodal symptom fusion, uncertainty handling, and explainability.

## Constraints
- **Runtime**: Node.js `v24.18.0` + npm `11.16.0` (TypeScript full-stack web application: React + Vite frontend, Express/Node TypeScript backend, Vitest unit/API verification).
- **Methodology**: GSD (`SPEC → PLAN → EXECUTE → VERIFY → COMMIT`), iterative Ralph Loop verification/fix cycles, and CodeRabbit review prior to finalization.
- **Accuracy & Honesty**: Image preprocessing and classification must compute real, deterministic pixel-level features from uploaded PNG/JPEG/WebP images (never random numbers) and explicitly flag blurry, dark, or ambiguous inputs.

## Success Criteria
- [ ] Multimodal `/api/screen` endpoint decodes real uploaded skin images (PNG/JPEG), runs $224\times 224$ preprocessing + quality gate + visual feature extraction + symptom fusion, and returns structured screening, confidence, explainability, skin-care, nutrition, and triage results.
- [ ] Web UI supports image upload, webcam capture, sample clinical test images, symptom entry (`itching`, `redness`, `pain`, `swelling`, `duration`), interactive 4×4 attention heatmap overlay, confidence/uncertainty alerts, personalized skin-care & nutrition tabs, IEEE 2026 base paper comparison, and visible medical disclaimer.
- [ ] Automated test suite (`vitest`) verifies image preprocessing, deterministic feature extraction, multimodal classification across distinct skin conditions + low-quality/uncertain inputs, and API contract validation with 100% pass rate.
- [ ] Live web app build succeeds cleanly and end-to-end UI + API flow is empirically verified in a real browser.

---

*Last updated: 2026-12-13*
