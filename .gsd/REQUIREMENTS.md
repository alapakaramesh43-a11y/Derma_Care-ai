# REQUIREMENTS.md

| ID | Requirement | Source | Status |
|----|-------------|--------|--------|
| REQ-01 | Skin image capture (file upload + webcam capture + clinical sample presets) and symptom intake (`itching`, `redness`, `pain`, `swelling`, `duration`) | SPEC Goal 1 | Complete |
| REQ-02 | Real $224\times 224$ image preprocessing, quality/lighting gate, lesion segmentation, and dermatological biomarker extraction (erythema, melanin/color variegation, border irregularity, asymmetry, texture/scaling) | SPEC Goal 1 | Complete |
| REQ-03 | Hybrid CNN-local + ViT 4×4 patch attention visual scoring fused with weighted symptom vector for 7 skin screening classes (Eczema, Psoriasis, Acne Vulgaris, Tinea/Fungal, Contact Dermatitis/Urticaria, Pigmented Lesion/ABCDE Screen, Healthy/Low-Concern) | SPEC Goal 1 & 2 | Complete |
| REQ-04 | Calibrated confidence scoring, entropy/margin uncertainty detection, and explicit uncertain-case flagging with explanations | SPEC Goal 2 | Complete |
| REQ-05 | Personalized skin-care routine (AM/PM steps, safe actives, ingredients to avoid) and general nutrition guidance (anti-inflammatory foods, micronutrients, hydration, triggers to limit) adapted to condition and symptom severity | SPEC Goal 3 | Complete |
| REQ-06 | Professional consultation triage guidance (Urgency tier + red-flag triggers), medical disclaimer on UI & report, and 2026 IEEE base-paper gap-resolution panel | SPEC Goal 3 & 4 | Complete |
| REQ-07 | Empirical automated tests (`vitest`), Ralph Loop verify/fix passes, and CodeRabbit/static review | SPEC Success Criteria | Complete |
