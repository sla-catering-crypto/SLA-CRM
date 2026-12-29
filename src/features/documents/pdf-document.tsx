import path from "node:path";
import Decimal from "decimal.js";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatINR } from "@/lib/format/india";
import { formatBusinessDate, formatBusinessTime, indiaDateKey } from "@/features/calendar/model";
import { inrAmountInWords } from "@/lib/documents/money-to-words";
import type { CustomerPdfData } from "./types";

const fontPath = path.join(process.cwd(), "public", "assets", "fonts", "NotoSansTelugu-Regular.ttf");
Font.register({ family: "SlaDocument", src: fontPath });

const colors = { maroon: "#6b101b", gold: "#c69a3a", cream: "#fff8e7", ink: "#241a17", muted: "#625954", border: "#ded2bd" };
const styles = StyleSheet.create({
  page: { paddingTop: 30, paddingBottom: 32, paddingHorizontal: 38, fontFamily: "SlaDocument", fontSize: 9, color: colors.ink, lineHeight: 1.4, backgroundColor: "#ffffff" },
  quotationPage: { paddingBottom: 44 },
  header: { flexDirection: "row", gap: 12, alignItems: "center", paddingBottom: 12, borderBottomWidth: 2, borderBottomColor: colors.gold },
  logoFrame: { width: 64, height: 64, borderRadius: 32, overflow: "hidden", flexShrink: 0 },
  logo: { width: 64, height: 64, objectFit: "contain" },
  business: { flexGrow: 1, paddingTop: 2 },
  businessName: { fontSize: 16, lineHeight: 1.3, marginBottom: 4, color: colors.maroon, fontWeight: 700 },
  businessLine: { color: colors.muted, fontSize: 8, lineHeight: 1.45, marginBottom: 2 },
  tagline: { marginTop: 3, fontSize: 8, lineHeight: 1.35, color: colors.maroon },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 20, marginBottom: 12 },
  title: { fontSize: 18, color: colors.maroon, fontWeight: 700 },
  docNumber: { fontSize: 9, color: colors.muted, textAlign: "right" },
  estimate: { marginTop: 4, color: "#8a3800", fontSize: 9, fontWeight: 700 },
  section: { marginTop: 12, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 2 },
  sectionTitle: { fontSize: 10, color: colors.maroon, fontWeight: 700, marginBottom: 7 },
  row: { flexDirection: "row", gap: 8, marginBottom: 4 },
  label: { width: 115, color: colors.muted },
  value: { flexGrow: 1 },
  session: { marginTop: 8, padding: 8, backgroundColor: colors.cream, borderLeftWidth: 2, borderLeftColor: colors.gold },
  sessionTitle: { fontSize: 10, color: colors.maroon, fontWeight: 700 },
  menuItem: { marginLeft: 8 },
  amountRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  grandTotal: { marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.gold, color: colors.maroon, fontSize: 12, fontWeight: 700 },
  banner: { padding: 7, backgroundColor: colors.cream, color: colors.maroon, marginBottom: 8, fontWeight: 700 },
  terms: { marginTop: 4, color: colors.muted },
  sign: { marginTop: 8, alignSelf: "flex-end", width: 160, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 4, textAlign: "center", color: colors.muted },
  footer: { position: "absolute", bottom: 16, left: 38, right: 38, height: 14, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 3 },
  footerText: { fontSize: 7, lineHeight: 1.25, color: colors.muted },
});

function moneyRow(label: string, value: string, strong = false) {
  return <View style={[styles.amountRow, strong ? styles.grandTotal : {}]} key={label}><Text>{label}</Text><Text>{formatINR(value)}</Text></View>;
}

function CustomerDocument({ data, logo }: { data: CustomerPdfData; logo: Buffer | null }) {
  const title = data.kind === "quotation" ? "CATERING QUOTATION" : data.kind === "confirmation" ? "BOOKING CONFIRMATION" : data.transaction?.movement_type === "refund" ? "CUSTOMER REFUND RECEIPT" : "PAYMENT RECEIPT";
  const sessionRows = data.sessions.map((session) => <View key={session.id} style={styles.session} wrap>
    <Text style={styles.sessionTitle}>{session.session_name} · {session.meal_type.replaceAll("_", " ")}</Text>
    <Text>{formatBusinessDate(indiaDateKey(session.starts_at))} · {formatBusinessTime(session.starts_at)}–{formatBusinessTime(session.ends_at)}</Text>
    <Text>{session.venue_override || data.booking.default_venue} · {session.billable_plates.toLocaleString("en-IN")} billable plates</Text>
    {session.menu.map((item, index) => <Text style={styles.menuItem} key={`${session.id}-${index}`}>• {item.dish_name}{item.category ? ` · ${item.category}` : ""}</Text>)}
    {!session.menu.length ? <Text style={styles.menuItem}>Menu to be finalized</Text> : null}
    <Text>{session.pricing_mode === "per_plate" ? `${formatINR(String(session.plate_rate ?? "0.00"))} per plate` : "Fixed session price"}</Text>
    <Text>Session subtotal: {formatINR(session.pricing_mode === "per_plate" ? new Decimal(session.plate_rate ?? "0.00").mul(session.billable_plates).toFixed(2) : String(session.fixed_fee ?? "0.00"))}</Text>
  </View>);
  return <Document title={`${title} ${data.documentNumber}`} author={data.business.business_name}>
    <Page size="A4" style={[styles.page, data.kind === "quotation" ? styles.quotationPage : {}]} wrap>
      <View style={styles.header}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer ImageProps has no alt property; the adjacent business heading supplies its name. */}
        {logo ? <View style={styles.logoFrame}><Image src={logo} style={styles.logo} /></View> : null}
        <View style={styles.business}>
          <Text style={styles.businessName}>{data.business.business_name}</Text>
          <Text style={styles.businessLine}>Owner: {data.business.owner_name} · {data.business.phone_primary} · {data.business.phone_secondary}</Text>
          <Text style={styles.businessLine}>{data.business.website}</Text>
          <Text style={styles.tagline}>{data.business.tagline}</Text>
        </View>
      </View>
      <View style={styles.titleRow}>
        <View><Text style={styles.title}>{title}</Text>{data.estimate ? <Text style={styles.estimate}>UNCONFIRMED ESTIMATE — NOT A BOOKING CONFIRMATION</Text> : null}</View>
        <View><Text style={styles.docNumber}>{data.documentNumber}</Text><Text style={styles.docNumber}>Issued {formatBusinessDate(indiaDateKey(data.issuedAt))}</Text></View>
      </View>
      {data.transaction?.reversed ? <Text style={styles.banner}>REVERSAL RECORDED — this receipt preserves the original transaction record.</Text> : null}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Customer</Text>
        <View style={styles.row}><Text style={styles.label}>Name</Text><Text style={styles.value}>{data.customer.full_name}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Mobile</Text><Text style={styles.value}>{data.customer.mobile}</Text></View>
        {data.customer.address ? <View style={styles.row}><Text style={styles.label}>Address</Text><Text style={styles.value}>{data.customer.address}</Text></View> : null}
        <View style={styles.row}><Text style={styles.label}>Function</Text><Text style={styles.value}>{data.booking.function_type}</Text></View>
        <View style={styles.row}><Text style={styles.label}>Booking</Text><Text style={styles.value}>{data.booking.booking_code}</Text></View>
      </View>
      {data.kind !== "receipt" ? <View style={styles.section}>
        <Text style={styles.sectionTitle}>Event schedule and menu</Text>
        {sessionRows}
      </View> : null}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{data.kind === "receipt" ? "Transaction" : "Agreed charges"}</Text>
        {data.kind === "receipt" && data.transaction ? <>
          <View style={styles.row}><Text style={styles.label}>Transaction number</Text><Text style={styles.value}>{data.transaction.transaction_code}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Payment date</Text><Text style={styles.value}>{formatBusinessDate(data.transaction.transaction_date)}</Text></View>
          {data.transaction.transaction_time ? <View style={styles.row}><Text style={styles.label}>Payment time</Text><Text style={styles.value}>{data.transaction.transaction_time}</Text></View> : null}
          <View style={styles.row}><Text style={styles.label}>Payment method</Text><Text style={styles.value}>{data.transaction.payment_method.replaceAll("_", " ")}</Text></View>
          {data.transaction.reference_number ? <View style={styles.row}><Text style={styles.label}>Reference</Text><Text style={styles.value}>{data.transaction.reference_number.length > 4 ? `${"•".repeat(Math.min(8, data.transaction.reference_number.length - 4))}${data.transaction.reference_number.slice(-4)}` : "••••"}</Text></View> : null}
          {moneyRow("Previous customer balance", data.transaction.previousBalance)}
          {moneyRow(data.transaction.movement_type === "refund" ? "Refund issued" : "Amount received", data.transaction.amount)}
          {moneyRow("Remaining balance", data.transaction.remainingBalance, true)}
          <Text style={styles.terms}>{inrAmountInWords(data.transaction.amount)}</Text>
        </> : <>
          {moneyRow("Food subtotal", data.foodSubtotal)}
          {moneyRow("Vehicle charge", data.booking.vehicle_charge)}
          {moneyRow("Additional charges", data.booking.additional_charges)}
          {moneyRow("Discount", data.discountAmount)}
          {moneyRow("Grand total", data.grandTotal, true)}
          {data.kind === "confirmation" ? <>{moneyRow("Advance received", data.advanceReceived)}{moneyRow("Outstanding balance", data.outstanding, true)}</> : null}
          {data.kind === "quotation" && data.validUntil ? <View style={styles.row}><Text style={styles.label}>Valid until</Text><Text style={styles.value}>{data.validUntil}</Text></View> : null}
        </>}
      </View>
      {data.terms ? <View style={styles.section}><Text style={styles.sectionTitle}>Approved terms</Text><Text>{data.terms}</Text></View> : null}
      <View style={styles.sign} wrap={false}><Text>Authorized signatory</Text><Text>{data.business.owner_name}</Text></View>
        <View fixed style={styles.footer} render={({ pageNumber }) => <>
          <Text style={styles.footerText}>{data.business.business_name} · {data.business.phone_primary}</Text>
          <Text style={styles.footerText}>Page {pageNumber}</Text>
        </>} />
    </Page>
  </Document>;
}

export async function renderCustomerDocumentPdf(data: CustomerPdfData, logo: Buffer | null) {
  return renderToBuffer(<CustomerDocument data={data} logo={logo} />);
}
