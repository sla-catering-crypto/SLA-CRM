export type CustomerDocumentType = "quotation" | "confirmation" | "receipt";

export type DocumentBusiness = {
  business_name: string;
  owner_name: string;
  phone_primary: string;
  phone_secondary: string;
  website: string;
  tagline: string;
  logo_object_path: string;
  timezone: string;
  currency: string;
  quotation_valid_days: number | null;
  customer_terms: string | null;
};

export type DocumentCustomer = { id: string; full_name: string; mobile: string; address?: string };
export type DocumentMenuItem = { dish_name: string; food_type: string; category: string };
export type DocumentSession = {
  id: string; session_code: string; session_name: string; meal_type: string; starts_at: string; ends_at: string;
  venue_override: string; expected_plates: number; billable_plates: number; served_plates: number;
  pricing_mode: string; plate_rate: string | null; fixed_fee: string | null; menu: DocumentMenuItem[];
};

export type CustomerPdfData = {
  kind: CustomerDocumentType;
  documentNumber: string;
  issuedAt: string;
  business: DocumentBusiness;
  customer: DocumentCustomer;
  booking: { id: string; booking_code: string; function_type: string; booking_type: string; booking_status: string; default_venue: string; vehicle_charge: string; additional_charges: string; discount: string; discount_type: string; notes?: string };
  sessions: DocumentSession[];
  foodSubtotal: string;
  discountAmount: string;
  grandTotal: string;
  advanceReceived: string;
  outstanding: string;
  transaction?: { transaction_code: string; movement_type: string; amount: string; transaction_date: string; transaction_time: string | null; payment_method: string; reference_number: string; reversed: boolean; previousBalance: string; remainingBalance: string };
  terms: string | null;
  validUntil: string | null;
  estimate: boolean;
};
