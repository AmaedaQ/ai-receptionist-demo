export const clientConfig = {
  businessName: "All Smiles Dentistry",
  tagline: "Family Dentistry in Lake Stevens, WA",
  ownerName: "Dr. Jason Steinhubel, DDS",
  phone: "(425) 335-1111",
  address: "9623 32nd St SE B105, Lake Stevens, WA 98258",
  hours: "Mon–Thu: 8:00 AM – 5:00 PM | Fri–Sun: Closed",
  primaryColor: "#0D9488",
  accentColor: "#0F172A",
  bannerNotice: "After-Hours Demo Mode: Clinic is currently closed (Fri–Sun). AI Receptionist is active 24/7.",
  services: [
    { name: "Routine Exam & Cleaning", duration: "45 mins", price: "$120 (or Insurance)" },
    { name: "Emergency Dental Visit", duration: "60 mins", price: "$95 Exam" },
    { name: "Invisalign / Clear Aligners Consult", duration: "30 mins", price: "Free Consult" },
    { name: "Dental Implants Consult", duration: "45 mins", price: "Free Consult" },
  ],
  availableSlots: [
    "Monday 9:00 AM",
    "Monday 11:30 AM",
    "Tuesday 2:00 PM",
    "Wednesday 10:00 AM",
    "Thursday 3:30 PM",
  ],
};
export type ClientConfig = typeof clientConfig;
