/**
 * Facts read from the three companies' own websites on 2026-12-19. Each item keeps its source.
 * `verified: false` marks statements a person must confirm before the AI may use them: numbers,
 * promises, and details that differ between pages.
 */
export interface SeedFact { kind: 'fact' | 'service' | 'product' | 'price' | 'faq' | 'policy' | 'location' | 'contact' | 'other'; title: string; content: string; url: string; verified?: boolean }
export interface SeedCompany {
  name: string; industry: string; website: string; country: string; timezone: string; language: string; policy: 'healthcare' | 'news'; designStyle: 'corporate' | 'authority' | 'news';
  tagline: string | null; description: string; voice: string; audience: string; colors: { name: string; hex: string }[]; fonts: string[]; languages: string[];
  contact: Record<string, string>; socialLinks: Record<string, string>; services: string[]; hashtags: string[]; ctas: string[]; doSay: string[]; dontSay: string[]; styleNotes: string;
  logo: string; logoLight?: string; icon: string; facts: SeedFact[];
}
const H = 'https://healthrixus.com/';
const A = 'https://abcbillingllc.com/';
const P = 'https://pulsepakistan.com.pk/';

export const COMPANIES: SeedCompany[] = [
  {
    name: 'Healthrix', industry: 'Business process outsourcing and medical billing', website: H, country: 'Pakistan', timezone: 'Asia/Karachi', language: 'en', policy: 'healthcare', designStyle: 'corporate',
    tagline: 'Business Process Outsourcing',
    description: 'Healthrix is a business process outsourcing company in Lahore. It supports healthcare practices and other businesses with medical billing, credentialing, revenue cycle management, digital marketing, web development, customer support and back-office work.',
    voice: 'Professional, corporate, educational and trustworthy. Clear English, short sentences, no hype.',
    audience: 'US healthcare practice owners and managers, and businesses in logistics, legal, technology and retail that outsource back-office work.',
    colors: [{ name: 'Primary', hex: '#066aab' }, { name: 'Accent', hex: '#00d2ff' }, { name: 'Dark navy', hex: '#003366' }, { name: 'Light tint', hex: '#f0f7ff' }, { name: 'Logo blue', hex: '#2778b3' }, { name: 'Success', hex: '#10b981' }],
    fonts: ['Plus Jakarta Sans', 'Inter'], languages: ['English'],
    contact: { phone: '+92 332-8546888', email: 'info@healthrixus.com', address: '103-AB Shahrah-e-Quaid-e-Azam, Mall Road, G.O.R.-I, Lahore 54000', hours: 'Monday to Friday, 7 PM to 4 AM (Pakistan time)', handle: 'healthrixus.com' },
    socialLinks: { facebook: 'https://www.facebook.com/people/Healthrixus/61558930315773/', instagram: 'https://www.instagram.com/healthrix_us/', linkedin: 'https://www.linkedin.com/company/healthtixus/' },
    services: ['Medical billing', 'Billing audit', 'Credentialing and contracting', 'Revenue cycle management', 'Revenue optimization', 'Practice performance analysis', 'SEO', 'Social media marketing', 'Website development and maintenance', 'Mobile apps', 'Customer support (CSR)', 'Truck dispatch', 'Paralegal support', 'IT support'],
    hashtags: ['#Healthrix', '#MedicalBilling', '#RevenueCycleManagement'], ctas: ['Talk to our team', 'Visit healthrixus.com', 'Send us a message to discuss your billing'],
    doSay: ['explain billing terms in plain words', 'say that payer rules vary and should be confirmed'], dontSay: ['guaranteed results', 'guaranteed approval', 'HIPAA certified', '100% accuracy'],
    styleNotes: 'Teach one idea per post. Lead with the practical problem, then the fix.',
    logo: `${H}wp-content/uploads/2025/12/HEALTHRIX-LOGO-01.webp`, logoLight: `${H}wp-content/uploads/2025/12/HEALTHRIX-LOGO-white-1024x225.webp`, icon: `${H}wp-content/uploads/2025/07/cropped-HEALTHRIX-LOGO01.0-01-scaled-1-192x192.png`,
    facts: [
      { kind: 'fact', title: 'What Healthrix is', content: 'A business process outsourcing company based in Lahore, Pakistan.', url: H },
      { kind: 'service', title: 'Healthcare services', content: 'Medical billing, billing audit, credentialing and contracting, revenue cycle management, revenue optimization and practice performance analysis.', url: H },
      { kind: 'service', title: 'Digital services', content: 'SEO, social media marketing, website analytics, website development and maintenance, and mobile apps.', url: H },
      { kind: 'service', title: 'Back-office services', content: 'Customer support representatives, truck dispatch, paralegal support and IT support.', url: H },
      { kind: 'fact', title: 'Industries', content: 'Healthcare, logistics, legal, technology, retail and professional services.', url: H },
      { kind: 'fact', title: 'Leadership', content: 'Tahir Javed (Founder and Chairman), Shahid Javed, Saad Javed (CEO), Nabeel Zahoor (COO) and Mubeen Khawar.', url: H },
      { kind: 'contact', title: 'Phone and email', content: '+92 332-8546888, info@healthrixus.com', url: H },
      { kind: 'location', title: 'Office', content: '103-AB Shahrah-e-Quaid-e-Azam, Mall Road, G.O.R.-I, Lahore 54000', url: H },
      { kind: 'contact', title: 'Office hours', content: 'Monday to Friday, 7 PM to 4 AM', url: H },
      { kind: 'fact', title: 'Years of experience (website claim)', content: '9+ years', url: H, verified: false },
      { kind: 'fact', title: 'Accuracy (website claim)', content: '99.2% accuracy', url: H, verified: false },
      { kind: 'fact', title: 'Revenue growth (website claim)', content: '28% revenue increase', url: H, verified: false },
      { kind: 'fact', title: 'Clients and retention (website claim)', content: '500+ clients, 98% retention', url: H, verified: false },
      { kind: 'policy', title: 'Onboarding time (website claim)', content: 'Onboarding takes 1 to 2 weeks and messages are answered within 24 hours', url: H, verified: false },
    ],
  },
  {
    name: 'Accredited Billing & Consulting', industry: 'Medical billing and consulting', website: A, country: 'United States', timezone: 'America/Chicago', language: 'en', policy: 'healthcare', designStyle: 'authority',
    tagline: null,
    description: 'Accredited Billing and Consulting is a medical billing company founded in 2016 in Beaumont, Texas. It handles revenue cycle management, billing and coding, credentialing, denial management and healthcare accounting for independent practices and facilities.',
    voice: 'Professional, authoritative and educational. Confident, specific, and focused on what the practice owner can do next.',
    audience: 'Owners and administrators of independent practices, freestanding emergency rooms, urgent care centers, labs, ambulatory surgery centers and micro hospitals in the United States.',
    colors: [{ name: 'Primary', hex: '#0a1f44' }, { name: 'Accent', hex: '#39c3fc' }, { name: 'Dark', hex: '#302b38' }, { name: 'Light tint', hex: '#edeff7' }, { name: 'Blue', hex: '#2594ef' }, { name: 'Red', hex: '#c8102e' }],
    fonts: ['Manrope', 'Work Sans'], languages: ['English'],
    contact: { phone: '(409) 340-0192', email: 'info@abcbillingllc.com', handle: 'abcbillingllc.com' },
    socialLinks: { facebook: 'https://www.facebook.com/abcbillingllc', instagram: 'https://www.instagram.com/abcbilling/', linkedin: 'https://www.linkedin.com/company/abc-accredited-billing-and-consulting/', pinterest: 'https://www.pinterest.com/abcbillingllc/' },
    services: ['Revenue cycle management', 'Medical billing and coding', 'Credentialing and contracting', 'Practice performance analysis', 'Revenue optimization', 'Healthcare accounting and tax', 'Denial management', 'CAQH', 'NPI registration', 'Payer contracts', 'Medicare and Medicaid enrollment'],
    hashtags: ['#MedicalBilling', '#DenialManagement', '#PracticeManagement'], ctas: ['Call (409) 340-0192', 'Book a billing review', 'Visit abcbillingllc.com'],
    doSay: ['give one action a practice can take this week', 'say that payer rules vary and should be confirmed'], dontSay: ['guaranteed payment', 'guaranteed approval', 'HIPAA certified', 'never denied'],
    styleNotes: 'Use the practice owner\'s point of view. End with one clear next step.',
    logo: `${A}wp-content/uploads/2025/06/ABC-Logo-Final.1-01-2-1024x318.webp`, logoLight: `${A}wp-content/uploads/2025/06/ABC-Logo-Final.1-white-01-1536x477.png`, icon: `${A}wp-content/uploads/2025/04/cropped-ABC-FAVICON-1-192x192.png`,
    facts: [
      { kind: 'fact', title: 'Company', content: 'Founded in 2016 in Beaumont, Texas.', url: A },
      { kind: 'service', title: 'Billing services', content: 'Revenue cycle management, medical billing and coding, denial management, practice performance analysis and revenue optimization.', url: A },
      { kind: 'service', title: 'Enrollment services', content: 'Credentialing and contracting, CAQH, NPI registration, payer contracts, and Medicare and Medicaid enrollment.', url: A },
      { kind: 'service', title: 'Accounting', content: 'Healthcare accounting and tax services.', url: A },
      { kind: 'fact', title: 'Who it serves', content: 'Independent practices, freestanding emergency rooms, urgent care centers, laboratories, ambulatory surgery centers and micro hospitals.', url: A },
      { kind: 'policy', title: 'How pricing works', content: 'Billing is charged as a flat percentage. The team works with the practice\'s existing EHR system.', url: A },
      { kind: 'contact', title: 'Support phone', content: '(409) 340-0192', url: A },
      { kind: 'contact', title: 'Sales phone', content: '(281) 407-1146', url: A },
      { kind: 'contact', title: 'Email', content: 'info@abcbillingllc.com', url: A },
      { kind: 'location', title: 'Office address: suite number differs on the website', content: '85 I-10 Frontage Rd, Beaumont TX 77707. The home page says Suite 111 and the contact page says Suite 101. Confirm the right one.', url: A, verified: false },
      { kind: 'fact', title: 'Specialties (website claim)', content: '21 specialties', url: A, verified: false },
    ],
  },
  {
    name: 'Pulse Pakistan', industry: 'News and media', website: P, country: 'Pakistan', timezone: 'Asia/Karachi', language: 'en', policy: 'news', designStyle: 'news',
    tagline: 'Informed, Insightful, Instant',
    description: 'Pulse Pakistan is an online news site covering Pakistan and the world: politics, business, economy, sport, showbiz and more.',
    voice: 'Modern, clear and neutral. Journalistically responsible: facts first, sources named, no sensational wording.',
    audience: 'Readers in Pakistan and Pakistanis abroad who follow the news on their phones in English, Urdu and Roman Urdu.',
    colors: [{ name: 'Primary', hex: '#2f6f32' }, { name: 'Accent', hex: '#e42719' }, { name: 'Dark ink', hex: '#222222' }, { name: 'Light tint', hex: '#f3f6f3' }, { name: 'Logo green', hex: '#3a863d' }, { name: 'Link blue', hex: '#0b7cc0' }],
    fonts: ['Barlow Condensed', 'Open Sans', 'Noto Nastaliq Urdu'], languages: ['English', 'Urdu', 'Roman Urdu'],
    contact: { email: 'writers@pulsepakistan.com.pk', handle: 'pulsepakistan.com.pk' },
    socialLinks: { facebook: 'https://www.facebook.com/pulsepakistan.com.pk', instagram: 'https://www.instagram.com/pulse_pakistan_official/', linkedin: 'https://www.linkedin.com/company/pulse-pakistan-official/' },
    services: ['News', 'Politics', 'Business and economy', 'Sport', 'Showbiz', 'World'],
    hashtags: ['#PulsePakistan', '#Pakistan'], ctas: ['Read the full story on pulsepakistan.com.pk', 'Tell us what you think'],
    doSay: ['name the source', 'mark unconfirmed information as unconfirmed'], dontSay: ['shocking', 'you won\'t believe', 'exposed'],
    styleNotes: 'Headline states the fact. Never add a quote, number or event that is not in the source.',
    logo: `${P}wp-content/uploads/2025/11/cropped-Pulse-Pakistan-Logo.png`, icon: 'https://www.pulsepakistan.com.pk/wp-content/uploads/2025/11/cropped-Pulse-Pakistan-Logo.png',
    facts: [
      { kind: 'fact', title: 'What Pulse Pakistan is', content: 'An online news site with the tagline "Informed, Insightful, Instant".', url: P },
      { kind: 'fact', title: 'Sections', content: 'Latest, World, Pakistan, Politics, Sport, Showbiz, Business and Economy.', url: P },
      { kind: 'contact', title: 'Writers email', content: 'writers@pulsepakistan.com.pk', url: P },
      { kind: 'other', title: 'RSS feed', content: 'https://www.pulsepakistan.com.pk/feed/', url: 'https://www.pulsepakistan.com.pk/feed/' },
      { kind: 'fact', title: 'Readers and contributors (website claim)', content: '50K+ readers and 200+ contributors', url: P, verified: false },
    ],
  },
];
