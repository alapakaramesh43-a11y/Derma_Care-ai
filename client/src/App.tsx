export default function App() {
  return (
    <main className="min-h-screen bg-clinical-50 px-6 py-12 text-slate-900">
      <div className="mx-auto max-w-3xl rounded-2xl border border-clinical-600/20 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-clinical-700">
          Velammal Institute of Technology &middot; Dept. of CSE (2026&ndash;2027)
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-clinical-900">
          AI-Based Skin Disease Screening &amp; Care Platform
        </h1>
        <p className="mt-3 text-sm text-slate-600">
          Multimodal Hybrid CNN &amp; Vision Transformer extension fusing 224&times;224 dermatological
          visual features with clinical symptoms and uncertainty calibration.
        </p>

        <section
          aria-label="Medical Disclaimer"
          className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">Preliminary Educational Screening Disclaimer</p>
          <p className="mt-1 leading-relaxed">
            This platform provides preliminary AI-assisted educational skin screening and wellness
            guidance only. It is not a medical diagnosis, biopsy substitute, or prescription tool.
            Always consult a certified dermatologist or qualified healthcare clinician for clinical
            evaluation and treatment decisions.
          </p>
        </section>
      </div>
    </main>
  );
}
