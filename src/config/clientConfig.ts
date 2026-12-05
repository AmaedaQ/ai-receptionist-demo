export const clientConfig = {
  businessName: "All Smiles Dentistry",
  tagline: "Family Dentistry in Lake Stevens, WA",
  ownerName: "Dr. Jason Steinhubel, DDS",
  phone: "(425) 335-1111",
  address: "9623 32nd St SE B105, Lake Stevens, WA 98258",
  hours: "Mon–Thu: 8:00 AM – 5:00 PM | Fri–Sun: Closed",
  primaryColor: "#0E7C6B",
  accentColor: "#0A5F53",
  bannerNotice: "",
  // Real clinic photography (Unsplash, free to use). Each service shows its own
  // photo so the page reads as a real clinic, not a form template.
  heroImage: "https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=1200&q=80&auto=format&fit=crop",
  heroImageAlt: "Bright, modern dental surgery with a teal treatment chair",
  services: [
    {
      name: "Routine Exam & Cleaning",
      category: "Check-up",
      duration: "45 mins",
      price: "$120 (or Insurance)",
      blurb: "Check-up, polish & X-rays",
      image: "https://images.unsplash.com/photo-1606265752439-1f18756aa5fc?w=800&q=80&auto=format&fit=crop",
    },
    {
      name: "Emergency Dental Visit",
      category: "Urgent",
      duration: "60 mins",
      price: "$95 Exam",
      blurb: "Same-day pain relief",
      image: "https://images.unsplash.com/photo-1598256989800-fe5f95da9787?w=800&q=80&auto=format&fit=crop",
    },
    {
      name: "Invisalign / Clear Aligners Consult",
      category: "Consults",
      duration: "30 mins",
      price: "Free Consult",
      blurb: "Straighten your smile, discreetly",
      image: "https://images.unsplash.com/photo-1606811971618-4486d14f3f99?w=800&q=80&auto=format&fit=crop",
    },
    {
      name: "Dental Implants Consult",
      category: "Consults",
      duration: "45 mins",
      price: "Free Consult",
      blurb: "X-ray review & treatment plan",
      image: "https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?w=800&q=80&auto=format&fit=crop",
    },
  ],
  reviews: [
    { name: "Sarah J.", service: "Routine Exam & Cleaning", stars: 5, text: "Booked at 9pm, seen the next morning. No phone call, no waiting." },
    { name: "Marcus T.", service: "Emergency Dental Visit", stars: 5, text: "Tooth pain on a Sunday — the AI booked me in for Monday 9am." },
    { name: "Priya K.", service: "Invisalign Consult", stars: 5, text: "Free consult, honest advice, zero pressure to sign up." },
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
