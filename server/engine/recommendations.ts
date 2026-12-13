import { CONDITION_IDS, CONDITION_LABELS } from '../../shared/schemas';
import type {
  CareRecommendations,
  ConditionId,
  ConditionInfo,
  IeeeBasePaperComparison,
  SymptomInput,
  TriageGuidance,
  TriageUrgency,
  UncertaintyReport,
  VisualFeatures,
} from '../../shared/types';

export const IEEE_2026_COMPARISON: IeeeBasePaperComparison = {
  basePaperTitle: 'Skin Disease Detection using a Hybrid CNN and Vision Transformer Model',
  basePaperAuthors: 'Namasivayam et al.',
  venue: 'IEEE International Conference on Computing Methodologies and Communication (ICCMC 2026)',
  doi: '10.1109/ICCMC69250.2026.11625204',
  gapsAddressed: [
    {
      aspect: 'Input Modality',
      basePaperLimitation: 'Image-only CNN+ViT classification without patient symptom context.',
      platformExtension:
        'Multimodal fusion combining 224×224 computer vision features with a 5-symptom clinical vector (itching, redness, pain, swelling, duration).',
    },
    {
      aspect: 'Model Explainability',
      basePaperLimitation: 'Black-box softmax predictions without clinical biomarker rationale.',
      platformExtension:
        'Explainable dermatological biomarkers (erythema, melanin, scaling, border, asymmetry), 4×4 ViT spatial patch attention heatmap, and ranked feature contributions.',
    },
    {
      aspect: 'Uncertainty & Image Quality',
      basePaperLimitation: 'Uncalibrated overconfident outputs even on blurry, dark, or ambiguous inputs.',
      platformExtension:
        'Pre-screening image quality gate (sharpness, lighting, skin coverage), normalized Shannon entropy, top-2 margin, and visual-vs-symptom modality agreement flagging.',
    },
    {
      aspect: 'Actionable Care & Triage',
      basePaperLimitation: 'Outputs a raw disease class label with no follow-up skin-care or safety guidance.',
      platformExtension:
        'Condition- and symptom-adapted AM/PM skin-care routines, evidence-informed nutrition guidance, red-flag alerts, and urgency-tiered dermatologist triage.',
    },
    {
      aspect: 'Clinical Safety & Workflow',
      basePaperLimitation: 'Isolated academic experiment without preliminary-screening safeguards.',
      platformExtension:
        'Prominent preliminary educational screening disclaimer and an accessible full-stack browser + REST API workflow.',
    },
  ],
};

const CONDITION_DETAILS: Record<ConditionId, Omit<ConditionInfo, 'id' | 'label'>> = {
  eczema: {
    summary:
      'Inflammatory barrier-dysfunction pattern characterized by dry, itchy, erythematous patches with variable micro-scaling and ill-defined borders.',
    typicalBiomarkers: [
      'Elevated erythema index and surface texture roughness',
      'Moderate dry scaling across ill-defined or patchy borders',
      'Broad 4×4 ViT spatial dispersion across affected skin patches',
    ],
    typicalSymptoms: [
      'Moderate-to-intense itching (pruritus)',
      'Dryness, erythema, and sub-acute or chronic relapsing flares',
      'Typically low deep-tissue pain unless fissures or secondary irritation occur',
    ],
  },
  psoriasis: {
    summary:
      'Chronic immune-mediated hyperproliferative pattern displaying well-demarcated erythematous plaques topped with silvery-white keratotic scales.',
    typicalBiomarkers: [
      'High plaque border sharpness and Sobel edge density',
      'Prominent bright desaturated scale score over erythematous plaques',
      'Elevated local micro-texture roughness with low annular clearing',
    ],
    typicalSymptoms: [
      'Chronic duration (months or recurring cycles)',
      'Mild-to-moderate itching with persistent redness',
      'Well-localized thickened plaques on extensor or focal areas',
    ],
  },
  acne: {
    summary:
      'Pilosebaceous inflammatory pattern featuring discrete erythematous papules, pustules, or localized tender nodules with minimal diffuse scaling.',
    typicalBiomarkers: [
      'High Difference-of-Gaussians (DoG) papule/pustule peak count',
      'Focal ViT patch attention concentration around discrete blemishes',
      'Localized erythema with low surface scaling',
    ],
    typicalSymptoms: [
      'Localized tenderness or pain and mild-to-moderate focal swelling',
      'Redness around discrete bumps over days to weeks',
      'Generally low generalized pruritus compared with eczematous rashes',
    ],
  },
  tinea: {
    summary:
      'Superficial dermatophyte pattern often forming an erythematous, mildly scaly expanding ring with relatively clearer central skin.',
    typicalBiomarkers: [
      'High radial annular ring score (active red border with central clearing)',
      'Irregular peripheral rim with mild peripheral scaling',
      'Low melanin dominance and distinct peripheral edge gradient',
    ],
    typicalSymptoms: [
      'Prominent localized itching',
      'Gradual outward expansion over weeks',
      'Low deep pain unless inflamed or secondarily irritated',
    ],
  },
  urticaria_contact: {
    summary:
      'Acute hypersensitivity wheal or contact dermatitis reaction presenting with broad smooth erythema, edema, and rapid onset.',
    typicalBiomarkers: [
      'High diffuse flush score and generalized erythema index',
      'High global dispersion across 4×4 patches with minimal surface scaling',
      'Low plaque edge sharpness and low melanin index',
    ],
    typicalSymptoms: [
      'Acute onset (hours to days)',
      'Marked itching accompanied by noticeable swelling and redness',
      'Warmth or stinging sensitivity after topical/environmental exposure',
    ],
  },
  pigmented_lesion: {
    summary:
      'Melanin-dominant macule, nevus, or pigmented lesion screened via visual ABCDE indicators (asymmetry, border irregularity, color variegation).',
    typicalBiomarkers: [
      'Elevated melanin index with low inflammatory erythema',
      'Color variegation across brown/tan/dark tones',
      'Quantified ABCDE border irregularity and geometric/tonal asymmetry',
    ],
    typicalSymptoms: [
      'Usually chronic or long-standing presence',
      'Minimal acute itching, pain, or swelling unless irritated or evolving',
      'Requires monitoring for recent size, shape, or color evolution',
    ],
  },
  healthy: {
    summary:
      'Baseline intact skin appearance with balanced tone, low erythema, minimal focal lesion segmentation, and low reported symptom burden.',
    typicalBiomarkers: [
      'Minimal segmented lesion coverage and low erythema/melanin spikes',
      'Low surface scaling and absence of discrete papules or annular rings',
      'Even 4×4 spatial attention without high-salience pathology focus',
    ],
    typicalSymptoms: [
      'Absence of significant itching, redness, pain, or swelling',
      'Stable baseline comfort suitable for preventive barrier care',
      'Routine sun protection and gentle hydration maintenance',
    ],
  },
};

export const CONDITION_CATALOG: ConditionInfo[] = CONDITION_IDS.map((id) => ({
  id,
  label: CONDITION_LABELS[id],
  ...CONDITION_DETAILS[id],
}));

type BaselineCare = Omit<CareRecommendations, 'symptomAdaptations'>;

const BASELINE_CARE: Record<ConditionId, BaselineCare> = {
  eczema: {
    amRoutine: [
      'Cleanse gently with a lukewarm, soap-free, fragrance-free syndet wash (no hot water).',
      'Apply a ceramide- and colloidal-oatmeal-rich barrier cream onto slightly damp skin within 3 minutes.',
      'Finish exposed areas with a mineral broad-spectrum SPF 30+ (zinc oxide / titanium dioxide) to avoid chemical filter sting.',
    ],
    pmRoutine: [
      'Rinse with tepid water or gentle non-foaming lipid cleanser; pat dry softly without rubbing.',
      'Layer a humectant serum (glycerin or hyaluronic acid) followed by a thick fragrance-free ceramide ointment or petrolatum seal.',
    ],
    safeActives: ['Ceramides (NP/AP/EOP)', 'Colloidal oatmeal', 'Glycerin', 'Panthenol (B5)', 'Squalane'],
    ingredientsToAvoid: [
      'Added fragrance & essential oils',
      'Denatured alcohol / harsh sulfates (SLS)',
      'Leave-on alpha/beta hydroxy acids (glycolic, salicylic) on active dry patches',
    ],
    nutritionFoods: [
      'Fatty cold-water fish (salmon, sardines, mackerel) for omega-3 anti-inflammatory lipids',
      'Fermented foods (plain yogurt, kefir, kimchi) and high-fiber vegetables supporting gut-skin barrier balance',
      'Flaxseeds, walnuts, and extra-virgin olive oil',
    ],
    micronutrients: ['Omega-3 fatty acids (EPA/DHA)', 'Vitamin D', 'Zinc', 'Probiotic dietary strains'],
    hydrationGuidance:
      'Aim for consistent daily fluid intake (~2–2.5 L water/herbal fluids) paired with topical occlusion to lock moisture into compromised stratum corneum.',
    triggersToLimit: [
      'Prolonged hot showers and dry indoor heating without humidification',
      'Wool or rough synthetic clothing directly over irritated skin',
      'High-glycemic refined snacks and known personal food allergens (if physician-confirmed)',
    ],
  },
  psoriasis: {
    amRoutine: [
      'Use a mild, non-stripping cream cleanser with lukewarm water; avoid scrubbing plaques mechanically.',
      'Apply an emollient moisturizer rich in urea (low-strength cosmetic 5–10%) or ceramides to soften surface scales gently.',
      'Protect exposed skin daily with a soothing broad-spectrum SPF 30+ moisturizer.',
    ],
    pmRoutine: [
      'Soak or bathe briefly in lukewarm water (under 10 minutes) to hydrate thickened keratin softly.',
      'Apply a rich ceramide/shea barrier balm immediately after bathing to reduce overnight transepidermal water loss.',
    ],
    safeActives: [
      'Ceramides',
      'Cosmetic-strength urea (5–10%)',
      'Niacinamide (low 2–4%)',
      'Colloidal oatmeal',
      'Petrolatum / dimethicone barrier sealants',
    ],
    ingredientsToAvoid: [
      'Abrasive physical scrubs, loofahs, or picking plaques (risk of Koebner flare)',
      'Alcohol-heavy toners and strongly fragranced lotions',
      'Unmonitored harsh peeling acids over cracked or bleeding plaques',
    ],
    nutritionFoods: [
      'Mediterranean-style anti-inflammatory meals (leafy greens, berries, colorful vegetables)',
      'Oily fish, walnuts, and chia seeds rich in omega-3 fatty acids',
      'Turmeric, ginger, and extra-virgin olive oil polyphenols',
    ],
    micronutrients: ['Vitamin D3', 'Omega-3 EPA/DHA', 'Selenium', 'Folate'],
    hydrationGuidance:
      'Maintain steady hydration throughout the day and pair internal fluids with indoor humidity (40–50%) to reduce plaque fissuring.',
    triggersToLimit: [
      'Alcohol excess and smoking, which are strongly linked with systemic inflammatory flares',
      'High-sugar processed foods and saturated-fat-heavy fast foods',
      'Skin trauma, tight friction bands, and unmanaged psychological stress',
    ],
  },
  acne: {
    amRoutine: [
      'Wash gently with a pH-balanced (~5.5), non-comedogenic gel cleanser; avoid over-washing.',
      'Apply a lightweight, oil-free niacinamide (2–5%) hydrating gel to support sebum balance and barrier calm.',
      'Use a non-comedogenic, matte-finish broad-spectrum SPF 30+ to prevent post-inflammatory dark marks.',
    ],
    pmRoutine: [
      'Remove sunscreen/sebum thoroughly with a gentle non-comedogenic cleanser.',
      'Apply a lightweight barrier-friendly moisturizer (squalane/panthenol/ceramide gel-cream) before any targeted OTC blemish care.',
    ],
    safeActives: [
      'Niacinamide (2–5%)',
      'Zinc PCA',
      'Azelaic acid (cosmetic gentle strength when non-tender)',
      'Centella asiatica / panthenol',
      'Hydrocolloid patches for surface spots',
    ],
    ingredientsToAvoid: [
      'Heavy comedogenic oils (raw coconut oil, cocoa butter on acne-prone zones)',
      'Harsh walnut/apricot physical scrubs or popping/squeezing lesions',
      'Layering multiple drying alcohols and strong acids simultaneously',
    ],
    nutritionFoods: [
      'Low-glycemic whole grains (steel-cut oats, quinoa, legumes) to stabilize insulin/IGF-1 signaling',
      'Zinc-rich pumpkin seeds, lentils, and leafy greens',
      'Omega-3 rich fish and green tea polyphenols',
    ],
    micronutrients: ['Zinc', 'Omega-3 fatty acids', 'Vitamin A precursors (beta-carotene)', 'Vitamin E'],
    hydrationGuidance:
      'Replace sugary sodas and high-glycemic beverages with plain water or unsweetened green tea (~2–2.5 L/day) to support balanced skin turnover.',
    triggersToLimit: [
      'High-glycemic sugary snacks, white bread, and skim-milk excess if flare-linked',
      'Occlusive helmet/chin-strap friction without post-sweat cleansing',
      'Frequent face-touching or unwashed pillowcases',
    ],
  },
  tinea: {
    amRoutine: [
      'Gently wash the area with mild, fragrance-free cleanser and pat completely dry using a dedicated clean towel.',
      'Keep affected skin dry, cool, and ventilated; wear loose breathable cotton fabrics.',
      'Consult a pharmacist or clinician regarding appropriate targeted topical antifungal evaluation rather than soothing steroid creams.',
    ],
    pmRoutine: [
      'Cleanse gently after sweating or evening activity and dry skin folds thoroughly before sleep.',
      'Launder towels, socks, and bedding in hot water to prevent superficial fungal re-exposure.',
    ],
    safeActives: [
      'Gentle pH-balanced non-irritating cleanser',
      'Breathable zinc-oxide protective barrier around friction folds (only if dry & non-occlusive)',
      'Clean moisture-wicking cotton layering',
    ],
    ingredientsToAvoid: [
      'Unprescribed OTC hydrocortisone or topical steroids (can suppress local immunity and worsen fungal spread / tinea incognito)',
      'Heavy occlusive oils or thick petrolatum traps in warm, moist skin folds',
      'Shared towels, razors, or tight non-breathable synthetic clothing',
    ],
    nutritionFoods: [
      'Low-refined-sugar whole foods (non-starchy vegetables, lean proteins, legumes)',
      'Garlic, oregano, and probiotic yogurt/kefir supporting balanced microbiome resilience',
      'Zinc- and vitamin-C-rich whole fruits and seeds',
    ],
    micronutrients: ['Zinc', 'Vitamin C', 'Vitamin D', 'B-complex vitamins'],
    hydrationGuidance:
      'Stay well hydrated internally with plain water while keeping the external skin surface dry and ventilated after bathing.',
    triggersToLimit: [
      'Prolonged dampness from sweaty gym clothes or wet swimwear',
      'High-sugar snacks and refined carbohydrates',
      'Self-treating suspected ringworm with leftover steroid creams',
    ],
  },
  urticaria_contact: {
    amRoutine: [
      'Rinse gently with cool-to-lukewarm water to remove any potential surface allergen or irritant; skip active serums.',
      'Apply a minimal-ingredient, fragrance-free barrier lotion (panthenol or colloidal oatmeal) on calm intact areas.',
      'Shield sensitive reactive skin with physical shade or gentle mineral SPF if going outdoors.',
    ],
    pmRoutine: [
      'Take a brief cool/lukewarm shower with plain water or ultra-mild soap-free cleanser to wash away environmental pollen/residue.',
      'Apply a chilled fragrance-free soothing gel or simple ceramide cream and wear loose soft cotton.',
    ],
    safeActives: [
      'Colloidal oatmeal',
      'Panthenol (vitamin B5)',
      'Bisabolol / allantoin',
      'Minimal-ingredient ceramide emulsion',
    ],
    ingredientsToAvoid: [
      'All newly introduced cosmetics, fragrances, dyes, and botanical essential oils',
      'Harsh detergents, fabric softeners, or nickel/latex contact triggers',
      'Exfoliating acids, retinoids, and warming/tingling mentholated creams',
    ],
    nutritionFoods: [
      'Fresh, minimally processed anti-inflammatory foods (broccoli, blueberries, apples rich in quercetin)',
      'Ginger, turmeric, and vitamin-C-rich bell peppers/citrus (if tolerated)',
      'Freshly cooked lean proteins rather than aged/fermented leftovers during acute hives',
    ],
    micronutrients: ['Vitamin C', 'Quercetin (dietary flavonoids)', 'Vitamin D', 'Magnesium'],
    hydrationGuidance:
      'Drink cool water steadily throughout the day and avoid hot beverages or alcohol while acute flushing and wheals are active.',
    triggersToLimit: [
      'Suspected new detergents, skincare products, metals, or plants',
      'High-histamine aged cheeses, cured meats, shellfish, and alcohol during acute flares',
      'Hot baths, tight elastic bands, and vigorous scratching',
    ],
  },
  pigmented_lesion: {
    amRoutine: [
      'Cleanse gently without abrasive friction over the pigmented spot.',
      'Apply broad-spectrum SPF 50+ sunscreen daily (reapplying every 2 hours outdoors) to prevent UV-driven pigment darkening.',
      'Monitor the lesion visually or with ruler-referenced photos monthly for ABCDE changes without attempting at-home removal.',
    ],
    pmRoutine: [
      'Cleanse gently with mild non-irritating wash to remove daytime sunscreen.',
      'Apply a simple fragrance-free hydrating moisturizer; avoid bleaching or peeling agents over an unassessed pigmented lesion.',
    ],
    safeActives: [
      'Broad-spectrum mineral UV filters (zinc oxide / titanium dioxide)',
      'Simple glycerin / ceramide hydration around surrounding skin',
    ],
    ingredientsToAvoid: [
      'At-home chemical peels, caustic mole-removal pastes, or abrasive scrubs over the lesion',
      'Unmonitored skin-lightening/hydroquinone products masking lesion border evolution',
      'Direct midday UV exposure and tanning beds',
    ],
    nutritionFoods: [
      'Antioxidant-rich deeply colored berries, tomatoes (lycopene), and dark leafy greens (lutein)',
      'Green tea polyphenols and omega-3 fatty fish supporting cellular UV defense',
      'Cruciferous vegetables (broccoli, kale)',
    ],
    micronutrients: ['Vitamin D (via diet/supplementation rather than UV tanning)', 'Vitamin C', 'Vitamin E', 'Carotenoids'],
    hydrationGuidance:
      'Maintain regular hydration with water and antioxidant-rich unsweetened green tea while prioritizing strict photoprotection.',
    triggersToLimit: [
      'Unprotected UV sun exposure and sunburns',
      'Artificial tanning lamps/beds',
      'Picking, scratching, or self-excising pigmented spots',
    ],
  },
  healthy: {
    amRoutine: [
      'Cleanse gently with a pH-balanced mild cleanser or lukewarm water splash.',
      'Apply a lightweight antioxidant + ceramide/hyaluronic moisturizer suited to skin type.',
      'Finish with daily broad-spectrum SPF 30+ to preserve collagen and prevent UV damage.',
    ],
    pmRoutine: [
      'Wash away daily sunscreen and environmental particulates with a gentle non-stripping cleanser.',
      'Apply a nourishing ceramide/niacinamide night lotion to support overnight barrier repair.',
    ],
    safeActives: ['Ceramides', 'Hyaluronic acid', 'Niacinamide', 'Vitamin C (gentle antioxidant)', 'Broad-spectrum mineral/hybrid SPF'],
    ingredientsToAvoid: [
      'Over-exfoliating with multiple strong acids daily',
      'Unnecessarily high-fragrance washes that strip natural skin lipids',
    ],
    nutritionFoods: [
      'Balanced colorful vegetables, berries, legumes, and whole grains',
      'Healthy fats from olive oil, avocado, walnuts, and fatty fish',
      'Adequate lean or plant protein for collagen maintenance',
    ],
    micronutrients: ['Vitamin C', 'Vitamin E', 'Omega-3 fatty acids', 'Zinc'],
    hydrationGuidance:
      'Drink ~2–2.5 L of water daily adjusted for climate and exercise, supporting supple baseline skin hydration.',
    triggersToLimit: [
      'Unprotected prolonged UV exposure',
      'Chronic sleep deprivation and excessive added dietary sugar',
      'Smoking and excessive alcohol intake',
    ],
  },
};

function computeTriage(
  condition: ConditionId,
  symptoms: SymptomInput,
  visual: VisualFeatures,
  uncertainty: UncertaintyReport,
): TriageGuidance {
  const b = visual.biomarkers;
  const hasElevatedAbcde =
    condition === 'pigmented_lesion' &&
    (b.asymmetryScore >= 0.45 ||
      b.borderIrregularity >= 0.45 ||
      b.colorVariegation >= 0.45);

  const highAcuteSeverity = symptoms.pain >= 7 || symptoms.swelling >= 7;
  const uncertainWithSevereSymptoms =
    uncertainty.isUncertain &&
    (symptoms.pain >= 5 || symptoms.swelling >= 5 || symptoms.redness >= 8);

  let urgency: TriageUrgency = 'routine';
  if (hasElevatedAbcde || highAcuteSeverity || uncertainWithSevereSymptoms) {
    urgency = 'prompt_evaluation';
  } else if (
    uncertainty.isUncertain ||
    (symptoms.duration === 'chronic_months' && condition !== 'healthy') ||
    symptoms.itching >= 7 ||
    symptoms.redness >= 7
  ) {
    urgency = 'recommended_visit';
  }

  let headline = 'Routine Preventive Skin Monitoring';
  let rationale =
    'Current visual indicators and reported symptoms appear mild and low-urgency for preliminary educational screening.';
  let recommendedAction =
    'Follow gentle barrier-supportive skin care, sun protection, and routine monitoring. Schedule a non-urgent clinician visit if symptoms persist, worsen, or cause concern.';

  if (urgency === 'prompt_evaluation') {
    headline = 'Prompt Dermatologist / Clinical Evaluation Advised';
    const drivers: string[] = [];
    if (hasElevatedAbcde) {
      drivers.push(
        `elevated pigmented ABCDE indicators (asymmetry ${b.asymmetryScore.toFixed(2)}, border irregularity ${b.borderIrregularity.toFixed(2)}, color variegation ${b.colorVariegation.toFixed(2)})`,
      );
    }
    if (symptoms.pain >= 7) {
      drivers.push(`high reported pain (${symptoms.pain}/10)`);
    }
    if (symptoms.swelling >= 7) {
      drivers.push(`marked reported swelling (${symptoms.swelling}/10)`);
    }
    if (uncertainWithSevereSymptoms) {
      drivers.push('uncertain or conflicting multimodal signals alongside acute symptom intensity');
    }
    rationale = `Preliminary screen flagged ${drivers.join(' and ')}. These features warrant timely in-person clinical examination rather than self-care alone.`;
    recommendedAction =
      'Book a prompt appointment with a board-certified dermatologist or urgent-care clinician for in-person dermoscopy or physical examination. Seek emergency care immediately if red-flag symptoms develop.';
  } else if (urgency === 'recommended_visit') {
    headline = 'Recommended Outpatient Dermatologist Consultation';
    const drivers: string[] = [];
    if (uncertainty.isUncertain) {
      drivers.push('elevated screening uncertainty or image-quality limitations');
    }
    if (symptoms.duration === 'chronic_months' && condition !== 'healthy') {
      drivers.push('chronic multi-month lesion persistence');
    }
    if (symptoms.itching >= 7 || symptoms.redness >= 7) {
      drivers.push(
        `significant flare intensity (itching ${symptoms.itching}/10, redness ${symptoms.redness}/10)`,
      );
    }
    rationale = `Outpatient professional review is recommended due to ${drivers.join(', ')}.`;
    recommendedAction =
      'Schedule a routine-to-timely dermatologist or primary-care consultation with clear photos and a symptom/product timeline for accurate in-person diagnosis.';
  }

  const redFlags: string[] = [
    'Rapidly spreading warmth, bright red streaks, or worsening tenderness (possible secondary skin infection/cellulitis)',
    'Pus, yellow crusting, oozing blisters, or systemic fever and chills',
    'A pigmented spot that is rapidly changing in size/shape/color, crusting, itching persistently, or bleeding spontaneously',
    'Facial, lip, eyelid, or tongue swelling, hives with dizziness, or difficulty breathing (seek emergency medical care immediately)',
  ];

  return {
    urgency,
    headline,
    rationale,
    redFlags,
    recommendedAction,
  };
}

/**
 * Generates condition- and symptom-adapted skin-care routines, nutrition guidance,
 * and urgency-tiered safety triage recommendations.
 */
export function buildRecommendations(
  condition: ConditionId,
  symptoms: SymptomInput,
  visual: VisualFeatures,
  uncertainty: UncertaintyReport,
): { recommendations: CareRecommendations; triage: TriageGuidance } {
  const base = BASELINE_CARE[condition];

  const amRoutine = [...base.amRoutine];
  const pmRoutine = [...base.pmRoutine];
  const safeActives = [...base.safeActives];
  const ingredientsToAvoid = [...base.ingredientsToAvoid];
  const nutritionFoods = [...base.nutritionFoods];
  const micronutrients = [...base.micronutrients];
  const triggersToLimit = [...base.triggersToLimit];
  const symptomAdaptations: string[] = [];

  const isAcuteTender =
    symptoms.pain >= 6 || symptoms.swelling >= 6 || symptoms.redness >= 8;

  if (isAcuteTender) {
    const acuteNotice =
      'Acute Flare Barrier-Only Step: Pause all exfoliating acids (AHA/BHA), retinoids, and benzoyl peroxide until acute pain, swelling, or intense redness subsides.';
    const calmAmStep =
      'Acute Calm Mode: Rinse only with cool-to-lukewarm water and apply a bland, fragrance-free ceramide/petrolatum barrier balm — skip active treatments and cleansers until tenderness eases.';
    const calmPmStep =
      'Acute Calm Mode: Gently rinse with lukewarm water and apply a bland, non-foaming ceramide/petrolatum barrier balm only; pause exfoliating acids, retinoids, and benzoyl peroxide.';
    if (amRoutine.length > 0) {
      amRoutine[0] = calmAmStep;
    } else {
      amRoutine.push(calmAmStep);
    }
    if (pmRoutine.length > 0) {
      pmRoutine[0] = calmPmStep;
    } else {
      pmRoutine.push(calmPmStep);
    }
    ingredientsToAvoid.unshift(
      'Exfoliating acids (AHA/BHA), retinoids, and benzoyl peroxide (pause temporarily during acute tenderness, swelling, or intense redness)',
    );
    symptomAdaptations.push(acuteNotice);
  }

  if (symptoms.itching >= 7) {
    const itchNotice =
      'High Pruritus Adaptation: Apply a clean cool damp compress for 5–10 minutes before moisturizing, keep nails trimmed, and cover reactive areas with breathable cotton to minimize scratching trauma.';
    pmRoutine.push(
      'Before sleep, apply a 5–10 minute cool damp compress followed by fragrance-free emollient and loose cotton layering to protect against night scratching.',
    );
    symptomAdaptations.push(itchNotice);
  }

  if (symptoms.duration === 'chronic_months') {
    symptomAdaptations.push(
      'Chronic Timeline Adaptation: Maintain a structured 2–4 week flare, diet, detergent, and skincare product diary to share with your dermatologist for pattern identification.',
    );
  }

  if (uncertainty.isUncertain) {
    symptomAdaptations.push(
      'Conservative Care Under Uncertainty: Because screening confidence is reduced or signals conflict, stick strictly to bland gentle cleansing, barrier moisturizing, and mineral SPF until clinically examined.',
    );
  }

  if (symptomAdaptations.length === 0) {
    symptomAdaptations.push(
      'Baseline Symptom Adaptation: Reported pain, swelling, and itching are mild or below acute flare thresholds; follow standard gentle barrier maintenance and sun protection.',
    );
  }

  const recommendations: CareRecommendations = {
    amRoutine,
    pmRoutine,
    safeActives,
    ingredientsToAvoid,
    nutritionFoods,
    micronutrients,
    hydrationGuidance: base.hydrationGuidance,
    triggersToLimit,
    symptomAdaptations,
  };

  const triage = computeTriage(condition, symptoms, visual, uncertainty);

  return {
    recommendations,
    triage,
  };
}
