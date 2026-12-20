export interface SampleBrief {
  id: string;
  label: string;
  tag: string;
  text: string;
}

export const SAMPLE_BRIEFS: SampleBrief[] = [
  {
    id: "bakery",
    label: "Artisan Bakery Website",
    tag: "Vague Scope",
    text: `Hey! We are opening our artisan bakery "Crumb & Co." in Indiranagar and need a modern, clean, mobile friendly website with online ordering by next month. Nothing too complicated, just a few pages like Home, Menu, About, Contact etc. You handle the text and photos for now and we can update later. Budget is around ₹45,000. Reach me at +91 98450 12345 or hello@crumbandco.in.`,
  },
  {
    id: "campus-app",
    label: "Campus Event App",
    tag: "Hidden Complexity",
    text: `Hi team, we want an app like Instagram for college fests, with a simple and sleek UI, fast login, real-time notifications, sponsor analytics dashboard, and Razorpay ticket checkout. Target launch is 15 March 2027. We have a Figma draft at https://figma.com/file/campus-v1 and can share logos this week. Need iOS and Android.`,
  },
  {
    id: "marketplace-trap",
    label: "Contradictory Marketplace",
    tag: "Contradiction",
    text: `Need a 1-page minimal site for our B2B wholesale business, something super basic and urgent by Friday. It should have a multi-vendor marketplace, custom ERP sync, role-based admin panel, and automated WhatsApp invoices. Budget is tight, under ₹10,000, but we will bring more work later!`,
  },
];
