// Brand colours only — warm, friendly, family-owned theme matched to the
// clinic's own site: white base, pale mint #DFF2E9, warm orange primary.
// Clinic facts (name, hours, phone, address, services, prices, slots) are
// NOT here — they live in owner-editable settings (src/lib/settings.ts,
// GET/PUT /api/settings) and start from verified defaults.
export const clientConfig = {
  primaryColor: "#E67E22",
  accentColor: "#DE7A1E",
};
export type ClientConfig = typeof clientConfig;
