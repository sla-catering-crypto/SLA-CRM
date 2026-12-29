export type WhatsAppTemplate = "greeting" | "quotation" | "confirmation" | "location" | "timing" | "payment_reminder" | "payment_acknowledgement" | "thank_you" | "review";
export type MessageLanguage = "en" | "te";

export type WhatsAppValues = {
  customerName: string;
  bookingCode?: string;
  eventDate?: string;
  venue?: string;
  grandTotal?: string;
  advance?: string;
  outstanding?: string;
  timing?: string;
  quotationNumber?: string;
  amount?: string;
  reviewUrl?: string;
};

export function normalizeIndianWhatsAppNumber(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `91${digits}`;
}

const templates: Record<MessageLanguage, Record<WhatsAppTemplate, (value: WhatsAppValues) => string>> = {
  en: {
    greeting: ({ customerName }) => `Namaste ${customerName},\n\nThank you for contacting Sri Lakshmi Ammavari Catering Services.\n\nPlease share your function date, location, guest count and menu requirements.\n\nRegards,\nG. Harsha\nSri Lakshmi Ammavari Catering Services`,
    quotation: ({ customerName, quotationNumber, grandTotal }) => `Namaste ${customerName},\n\nPlease find your catering quotation ${quotationNumber ?? ""} for ${grandTotal ?? "the quoted amount"}.\n\nThe PDF is available to download from your CRM. Please attach it manually in WhatsApp.\n\nRegards,\nSri Lakshmi Ammavari Catering Services`,
    confirmation: ({ customerName, bookingCode, eventDate, venue, grandTotal, advance, outstanding }) => `Namaste ${customerName},\n\nYour catering booking has been confirmed.\n\nBooking ID: ${bookingCode ?? ""}\nEvent Date: ${eventDate ?? ""}\nLocation: ${venue ?? ""}\nTotal Amount: ${grandTotal ?? ""}\nAdvance Received: ${advance ?? ""}\nRemaining Balance: ${outstanding ?? ""}\n\nThank you for choosing Sri Lakshmi Ammavari Catering Services.`,
    location: ({ customerName, bookingCode, eventDate }) => `Namaste ${customerName},\n\nCould you please share the event location or a Google Maps link for booking ${bookingCode ?? ""} on ${eventDate ?? ""}?\n\nThank you.`,
    timing: ({ customerName, bookingCode, eventDate, timing }) => `Namaste ${customerName},\n\nPlease confirm the event timing for booking ${bookingCode ?? ""} on ${eventDate ?? ""}. Our current schedule is ${timing ?? ""}.\n\nThank you.`,
    payment_reminder: ({ customerName, outstanding, bookingCode }) => `Namaste ${customerName},\n\nThis is a gentle reminder regarding the outstanding payment of ${outstanding ?? ""} for your catering booking ${bookingCode ?? ""}.\n\nPlease let us know once the payment is completed.\n\nThank you.`,
    payment_acknowledgement: ({ customerName, amount, bookingCode }) => `Namaste ${customerName},\n\nWe acknowledge receipt of ${amount ?? ""} for catering booking ${bookingCode ?? ""}. Thank you.`,
    thank_you: ({ customerName }) => `Namaste ${customerName},\n\nThank you for choosing Sri Lakshmi Ammavari Catering Services. We appreciate your trust and hope to serve you again.\n\nRegards,\nG. Harsha`,
    review: ({ customerName, reviewUrl }) => `Namaste ${customerName},\n\nThank you for choosing Sri Lakshmi Ammavari Catering Services.\n\nWe hope you enjoyed our food and service. Your valuable feedback helps us improve.\n\nPlease share your review:\n${reviewUrl ?? "https://g.page/r/CUSkxrhEaHb0EAE/review"}\n\nRegards,\nG. Harsha`,
  },
  te: {
    greeting: ({ customerName }) => `నమస్కారం ${customerName},\n\nశ్రీ లక్ష్మీ అమ్మవారి క్యాటరింగ్ సర్వీసెస్‌ను సంప్రదించినందుకు ధన్యవాదాలు.\n\nదయచేసి కార్యక్రమ తేదీ, ప్రదేశం, అతిథుల సంఖ్య మరియు మెనూ వివరాలు పంపండి.\n\nధన్యవాదాలతో,\nజి. హర్ష\nశ్రీ లక్ష్మీ అమ్మవారి క్యాటరింగ్ సర్వీసెస్`,
    quotation: ({ customerName, quotationNumber, grandTotal }) => `నమస్కారం ${customerName},\n\nమీ క్యాటరింగ్ కోట్ ${quotationNumber ?? ""}. మొత్తం ${grandTotal ?? ""}.\n\nPDFను CRM నుండి డౌన్‌లోడ్ చేసి WhatsAppలో మాన్యువల్‌గా జత చేయండి.\n\nధన్యవాదాలతో,\nశ్రీ లక్ష్మీ అమ్మవారి క్యాటరింగ్ సర్వీసెస్`,
    confirmation: ({ customerName, bookingCode, eventDate, venue, grandTotal, advance, outstanding }) => `నమస్కారం ${customerName},\n\nమీ క్యాటరింగ్ బుకింగ్ నిర్ధారించబడింది.\n\nబుకింగ్: ${bookingCode ?? ""}\nకార్యక్రమ తేదీ: ${eventDate ?? ""}\nప్రదేశం: ${venue ?? ""}\nమొత్తం: ${grandTotal ?? ""}\nఅడ్వాన్స్: ${advance ?? ""}\nబాకీ: ${outstanding ?? ""}\n\nశ్రీ లక్ష్మీ అమ్మవారి క్యాటరింగ్ సర్వీసెస్‌ను ఎంచుకున్నందుకు ధన్యవాదాలు.`,
    location: ({ customerName, bookingCode, eventDate }) => `నమస్కారం ${customerName},\n\n${bookingCode ?? ""} బుకింగ్ కోసం ${eventDate ?? ""} కార్యక్రమ ప్రదేశం లేదా Google Maps లింక్ పంపగలరా?\n\nధన్యవాదాలు.`,
    timing: ({ customerName, bookingCode, eventDate, timing }) => `నమస్కారం ${customerName},\n\n${bookingCode ?? ""} బుకింగ్ ${eventDate ?? ""} కార్యక్రమ సమయాన్ని నిర్ధారించగలరా? ప్రస్తుతం మా వద్ద ${timing ?? ""}గా ఉంది.\n\nధన్యవాదాలు.`,
    payment_reminder: ({ customerName, outstanding, bookingCode }) => `నమస్కారం ${customerName},\n\n${bookingCode ?? ""} క్యాటరింగ్ బుకింగ్‌కు సంబంధించి ${outstanding ?? ""} బాకీ చెల్లింపు ఉందని మర్యాదపూర్వకంగా గుర్తు చేస్తున్నాము.\n\nచెల్లించిన తర్వాత దయచేసి తెలియజేయండి. ధన్యవాదాలు.`,
    payment_acknowledgement: ({ customerName, amount, bookingCode }) => `నమస్కారం ${customerName},\n\n${bookingCode ?? ""} క్యాటరింగ్ బుకింగ్ కోసం ${amount ?? ""} అందినట్లు ధృవీకరిస్తున్నాము. ధన్యవాదాలు.`,
    thank_you: ({ customerName }) => `నమస్కారం ${customerName},\n\nశ్రీ లక్ష్మీ అమ్మవారి క్యాటరింగ్ సర్వీసెస్‌ను ఎంచుకున్నందుకు ధన్యవాదాలు. మీ నమ్మకానికి కృతజ్ఞతలు.\n\nధన్యవాదాలతో,\nజి. హర్ష`,
    review: ({ customerName, reviewUrl }) => `నమస్కారం ${customerName},\n\nమా ఆహారం మరియు సేవలు మీకు నచ్చాయని ఆశిస్తున్నాము. మీ అభిప్రాయం మాకు ఎంతో విలువైనది.\n\nదయచేసి మీ సమీక్షను పంపండి:\n${reviewUrl ?? "https://g.page/r/CUSkxrhEaHb0EAE/review"}\n\nధన్యవాదాలతో,\nజి. హర్ష`,
  },
};

export function buildWhatsAppMessage(template: WhatsAppTemplate, language: MessageLanguage, values: WhatsAppValues): string {
  return templates[language][template](values);
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const number = normalizeIndianWhatsAppNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}
