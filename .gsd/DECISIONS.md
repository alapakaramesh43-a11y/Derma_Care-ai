# DECISIONS.md — Architecture Decision Records

## ADR-001: TypeScript Full-Stack (Vite + React + Express + Vitest) on Node 24
- **Context:** Node.js `v24.18.0` and npm `11.16.0` are installed and verified; Python is unavailable in the sandbox.
- **Decision:** Build the frontend in React + Vite + TypeScript + Tailwind CSS and the screening API + CV engine in Node.js + Express + TypeScript, using `pngjs` and `jpeg-js` for zero-native-dependency pixel decoding.
- **Consequences:** Fast builds, deterministic unit/integration tests in `vitest`, zero native compilation failures on Windows.

## ADR-002: Deterministic Multimodal Hybrid CNN-Local + ViT-Patch + Symptom Fusion Pipeline
- **Context:** The 2026 IEEE base paper uses a Hybrid CNN + Vision Transformer on images alone, lacking symptom integration, explainability, uncertainty detection, and care/nutrition guidance.
- **Decision:** Implement a standardized $224\times 224$ preprocessing pipeline extracting local receptive-field texture/edge statistics (CNN-like branch), $4\times 4$ grid spatial patch attention weights (ViT-like branch), color/erythema/melanin/border/asymmetry biomarkers, fused with a normalized 5-symptom clinical vector (`itching`, `redness`, `pain`, `swelling`, `duration`) and Shannon entropy/margin uncertainty flagging.
- **Consequences:** Every prediction is reproducible, explainable, testable against synthetic dermatological image fixtures, and flags low-confidence or poor-quality inputs.
