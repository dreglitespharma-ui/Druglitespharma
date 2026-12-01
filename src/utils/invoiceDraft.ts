import { DosageForm, MedicineCategory, ParsedInvoiceItem } from '../types/pharmacy';

export const INVOICE_DOSAGE_FORMS: DosageForm[] = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Injection',
  'Ointment',
  'Spray',
  'Drops',
  'Suspension',
  'Inhaler',
  'Cosmetics',
  'Ice Cream',
];

export const INVOICE_CATEGORIES: MedicineCategory[] = [
  'Analgesics & Antipyretics',
  'Antibiotics & Antimicrobials',
  'Anti-infective & Antifungal',
  'Gastrointestinal & Antacids',
  'Cardiovascular & Antihypertensive',
  'Antidiabetic',
  'Respiratory & Anti-allergic',
  'Vitamins & Supplements',
  'Dermatology & Topicals',
  'CNS & Neurological',
  'Cosmetics & Personal Care',
  'FMCG, Food & Dairy',
];

export type CompleteParsedInvoiceItem = ParsedInvoiceItem & {
  dosageForm: DosageForm;
  category: MedicineCategory;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  freeQty: number;
  packSize: number;
  purchaseCost: number;
  sellingMrp: number;
  gstRate: number;
};

function toYearMonth(year: string, month: string): string {
  const yearNumber = Number(year);
  const monthNumber = Number(month);
  if (!Number.isInteger(yearNumber) || yearNumber < 1900 || yearNumber > 2199 || monthNumber < 1 || monthNumber > 12) {
    return '';
  }
  return `${yearNumber}-${String(monthNumber).padStart(2, '0')}`;
}

export function normalizeInvoiceExpiryDate(rawExpiry: unknown): string {
  if (typeof rawExpiry !== 'string' || !rawExpiry.trim()) return '';
  const clean = rawExpiry.trim().toUpperCase();
  if (/^\d{4}[-/]\d{2}$/.test(clean)) return toYearMonth(clean.slice(0, 4), clean.slice(5));

  const monthYear = clean.match(/^(\d{1,2})[/-](\d{4})$/);
  if (monthYear) return toYearMonth(monthYear[2], monthYear[1]);

  const shortYear = clean.match(/^(\d{1,2})[/-](\d{2})$/);
  if (shortYear) {
    const year = Number(shortYear[2]);
    return toYearMonth(String(year < 70 ? 2000 + year : 1900 + year), shortYear[1]);
  }

  const months: Record<string, string> = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
  };
  for (const [name, number] of Object.entries(months)) {
    if (clean.includes(name)) {
      const yearMatch = clean.match(/(\d{4}|\d{2})$/);
      if (yearMatch) {
        const year = Number(yearMatch[1]);
        return toYearMonth(String(year < 100 ? 2000 + year : year), number);
      }
    }
  }

  return '';
}

function parsePackSize(value: unknown): { packSize: number | null; packUnit: string } {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return { packSize: value, packUnit: `Pack of ${value}` };
  }
  if (typeof value === 'number') return { packSize: null, packUnit: '' };
  const text = String(value ?? '').trim().toLowerCase();
  if (/^\d+$/.test(text) && Number(text) > 0) {
    return { packSize: Number(text), packUnit: `Pack of ${text}` };
  }

  const multipliedPack = text.match(/(\d+)\s*[x*]\s*(\d+)/i);
  if (multipliedPack) {
    const size = Number(multipliedPack[2]);
    return size > 0 ? { packSize: size, packUnit: `Strip of ${size}` } : { packSize: null, packUnit: '' };
  }

  const countPack = text.match(/(\d+)\s*(?:'s|s|tabs?|caps?|units?|tablets?)/i);
  if (countPack) {
    const size = Number(countPack[1]);
    return size > 0 ? { packSize: size, packUnit: `Strip of ${size}` } : { packSize: null, packUnit: '' };
  }

  const measuredPack = text.match(/(\d+)\s*(?:ml|gm|mg|vial|amp)/i);
  if (measuredPack) return { packSize: 1, packUnit: measuredPack[0].toUpperCase() };

  return { packSize: null, packUnit: '' };
}

function readNonNegativeNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function readInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

export function getInvoiceItemMissingFields(item: Partial<ParsedInvoiceItem>): string[] {
  const missingFields: string[] = [];
  if (!item.medicineName?.trim()) missingFields.push('medicine name');
  if (!item.batchNumber?.trim()) missingFields.push('batch number');
  const validExpiry = typeof item.expiryDate === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(item.expiryDate);
  if (!validExpiry) {
    missingFields.push('expiry date (YYYY-MM)');
  } else if (typeof item.expiryDate === 'string' && item.expiryDate < new Date().toISOString().slice(0, 7)) {
    missingFields.push('non-expired expiry date');
  }
  if (!item.dosageForm) missingFields.push('dosage form');
  if (!item.category) missingFields.push('medicine category');
  if (!Number.isInteger(item.packSize) || Number(item.packSize) < 1) missingFields.push('pack size');
  if (!Number.isInteger(item.quantity) || Number(item.quantity) < 1) missingFields.push('billed quantity');
  if (!Number.isInteger(item.freeQty) || Number(item.freeQty) < 0) missingFields.push('free quantity');
  if (typeof item.purchaseCost !== 'number' || !Number.isFinite(item.purchaseCost) || item.purchaseCost < 0) {
    missingFields.push('purchase/trade cost');
  }
  if (typeof item.sellingMrp !== 'number' || !Number.isFinite(item.sellingMrp) || item.sellingMrp < 0) {
    missingFields.push('MRP');
  }
  if (
    typeof item.gstRate !== 'number' ||
    !Number.isFinite(item.gstRate) ||
    ![0, 5, 12, 18, 28].includes(item.gstRate)
  ) {
    missingFields.push('GST rate');
  }
  return missingFields;
}

export function normalizeInvoiceDraftItem(rawItem: unknown): ParsedInvoiceItem {
  const item = rawItem !== null && typeof rawItem === 'object'
    ? rawItem as Record<string, unknown>
    : {};
  const medicineName = typeof item.medicineName === 'string' ? item.medicineName.trim() : '';
  const genericName = typeof item.genericName === 'string' ? item.genericName.trim() : '';
  const strength = typeof item.strength === 'string' ? item.strength.trim() : '';
  const packText = typeof item.packUnit === 'string' ? item.packUnit : typeof item.packing === 'string' ? item.packing : '';
  const productDescription = [medicineName, genericName, strength, packText].join(' ');
  const dosageFormValue = String(item.dosageForm ?? '').trim().toLowerCase();
  const dosageForm = INVOICE_DOSAGE_FORMS.find(value => value.toLowerCase() === dosageFormValue)
    || (/\b(?:spray|aerosol)\b/i.test(productDescription) ? 'Spray' : null);
  const categoryValue = String(item.category ?? '').trim().toLowerCase();
  const category = INVOICE_CATEGORIES.find(value => value.toLowerCase() === categoryValue) || null;

  const quantity = readInteger(item.quantity);
  const freeQty = readInteger(item.freeQty);
  const extractedTaxableAmount = readNonNegativeNumber(item.taxableAmount);
  const explicitPurchaseCost = readNonNegativeNumber(item.purchaseCost);
  const invoiceDerivedPurchaseCost = extractedTaxableAmount !== null && quantity !== null && quantity > 0
    ? extractedTaxableAmount / quantity
    : null;
  const purchaseCost = invoiceDerivedPurchaseCost ?? explicitPurchaseCost;
  const extractionWarnings = explicitPurchaseCost !== null && invoiceDerivedPurchaseCost !== null &&
      Math.abs(explicitPurchaseCost - invoiceDerivedPurchaseCost) > 0.02
    ? ['The extracted purchase rate differs from taxable amount divided by billed quantity; the invoice-derived rate is being used. Verify against the original.']
    : [];
  const sellingMrp = readNonNegativeNumber(item.sellingMrp);
  const extractedTradePrice = readNonNegativeNumber(item.tradePrice);
  const packSizeValue = item.packSize ?? item.packUnit ?? item.packing;
  const { packSize, packUnit } = parsePackSize(packSizeValue);
  const expiryDate = normalizeInvoiceExpiryDate(item.expiryDate);
  const gstText = String(item.gstRate ?? '').trim().replace('%', '');
  const gstRate = ['NIL', 'EXEMPT', 'NONE', 'ZERO'].includes(gstText.toUpperCase())
    ? 0
    : readNonNegativeNumber(gstText);
  const taxableAmount = extractedTaxableAmount ??
    (purchaseCost !== null && quantity !== null && quantity > 0
      ? Math.round(quantity * purchaseCost * 100) / 100
      : null);
  const extractedGstAmount = readNonNegativeNumber(item.gstAmount);
  const gstAmount = extractedGstAmount ??
    (taxableAmount !== null && gstRate !== null
      ? Math.round(taxableAmount * gstRate) / 100
      : null);
  const unitMrp = sellingMrp !== null && packSize !== null
    ? Math.round((sellingMrp / packSize) * 100) / 100
    : null;
  const unitPurchaseCost = purchaseCost !== null && packSize !== null
    ? Math.round((purchaseCost / packSize) * 100) / 100
    : null;
  const totalBaseUnits = quantity !== null && freeQty !== null && packSize !== null
    ? (quantity + freeQty) * packSize
    : null;
  const rawBatchNumber = item.batchNumber;
  const batchNumber = typeof rawBatchNumber === 'string' || typeof rawBatchNumber === 'number'
    ? String(rawBatchNumber).trim().toUpperCase()
    : '';
  const hsnText = String(item.hsnCode ?? '').replace(/\D/g, '');
  const hsnCode = hsnText.length >= 4 && hsnText.length <= 8 ? hsnText : '';

  const normalized: ParsedInvoiceItem = {
    medicineName,
    genericName,
    dosageForm,
    strength,
    category,
    batchNumber,
    mfgDate: item.mfgDate ? normalizeInvoiceExpiryDate(item.mfgDate) : '',
    expiryDate,
    quantity,
    freeQty,
    packSize,
    packUnit: typeof item.packUnit === 'string' && item.packUnit.trim() ? item.packUnit.trim() : packUnit,
    purchaseCost,
    tradePrice: extractedTradePrice,
    sellingMrp,
    taxableAmount,
    gstAmount,
    unitMrp,
    unitPurchaseCost,
    totalBaseUnits,
    gstRate,
    hsnCode,
    rackLocation: typeof item.rackLocation === 'string' ? item.rackLocation : '',
    matchedMedicineId: typeof item.matchedMedicineId === 'string' ? item.matchedMedicineId : null,
    matchType: item.matchType === 'exact' || item.matchType === 'partial' || item.matchType === 'new'
      ? item.matchType
      : item.matchedMedicineId ? 'exact' : 'new',
    matchReason: typeof item.matchReason === 'string' ? item.matchReason : '',
    selected: true,
    extractionWarnings,
  };
  normalized.missingFields = getInvoiceItemMissingFields(normalized);
  return normalized;
}

export function normalizeInvoiceDraftItems(rawItems: readonly unknown[]): ParsedInvoiceItem[] {
  return rawItems.map(normalizeInvoiceDraftItem);
}

export function assertInvoiceItemsReadyForImport(
  items: readonly ParsedInvoiceItem[]
): asserts items is CompleteParsedInvoiceItem[] {
  const errors = items.flatMap((item, index) => {
    const missingFields = getInvoiceItemMissingFields(item);
    return missingFields.length > 0
      ? [`Line ${index + 1} (${item.medicineName || 'unnamed medicine'}): ${missingFields.join(', ')}`]
      : [];
  });
  if (errors.length > 0) throw new Error(`Verify invoice items before importing: ${errors.join('; ')}.`);
}
