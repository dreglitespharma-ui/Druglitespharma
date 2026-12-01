import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertInvoiceItemsReadyForImport,
  getInvoiceItemMissingFields,
  normalizeInvoiceDraftItem,
  normalizeInvoiceDraftItems,
} from './invoiceDraft';

const completeExtractedItem = {
  medicineName: 'VOLINI SPRAY (15GM)',
  genericName: 'Diclofenac topical spray',
  dosageForm: 'Spray',
  strength: '15 gm',
  category: 'Analgesics & Antipyretics',
  batchNumber: null,
  expiryDate: null,
  quantity: null,
  freeQty: 0,
  packSize: 1,
  packUnit: '15GM',
  purchaseCost: 84.5,
  sellingMrp: 125,
  taxableAmount: 84.5,
  gstAmount: 4.23,
  gstRate: 5,
  hsnCode: '30049099',
};

test('keeps extracted line details and exposes absent required values as missing', () => {
  const item = normalizeInvoiceDraftItem(completeExtractedItem);

  assert.equal(item.medicineName, 'VOLINI SPRAY (15GM)');
  assert.equal(item.genericName, 'Diclofenac topical spray');
  assert.equal(item.purchaseCost, 84.5);
  assert.equal(item.sellingMrp, 125);
  assert.equal(item.taxableAmount, 84.5);
  assert.equal(item.gstAmount, 4.23);
  assert.equal(item.batchNumber, '');
  assert.equal(item.expiryDate, '');
  assert.equal(item.quantity, null);
  assert.deepEqual(item.missingFields, [
    'batch number',
    'expiry date (YYYY-MM)',
    'billed quantity',
  ]);
});

test('one incomplete invoice line does not discard other extracted lines', () => {
  const secondItem = {
    ...completeExtractedItem,
    medicineName: 'DOLO 650',
    dosageForm: 'Tablet',
    category: 'Analgesics & Antipyretics',
    batchNumber: 'D650-12',
    expiryDate: '2027-08',
    quantity: 3,
    freeQty: 0,
    packSize: 15,
    purchaseCost: 20,
    sellingMrp: 30,
    taxableAmount: 60,
    gstAmount: 3,
  };
  const items = normalizeInvoiceDraftItems([completeExtractedItem, secondItem]);

  assert.equal(items.length, 2);
  assert.equal(items[0].batchNumber, '');
  assert.equal(items[0].quantity, null);
  assert.equal(items[1].medicineName, 'DOLO 650');
  assert.equal(items[1].batchNumber, 'D650-12');
  assert.deepEqual(items[1].missingFields, []);
});

test('manual batch, expiry, and quantity corrections clear missing-field status', () => {
  const draft = normalizeInvoiceDraftItem(completeExtractedItem);
  const corrected = {
    ...draft,
    batchNumber: 'VLN-2045',
    expiryDate: '2027-05',
    quantity: 1,
  };

  assert.deepEqual(getInvoiceItemMissingFields(corrected), []);
  assert.doesNotThrow(() => assertInvoiceItemsReadyForImport([corrected]));
});

test('incomplete invoice items are rejected before inventory import', () => {
  const draft = normalizeInvoiceDraftItem({
    ...completeExtractedItem,
    freeQty: null,
    dosageForm: null,
    category: null,
  });

  assert.throws(
    () => assertInvoiceItemsReadyForImport([draft]),
    /batch number.*expiry date.*medicine category.*billed quantity.*free quantity/
  );
});

test('missing scheme quantity is not silently treated as zero', () => {
  const item = normalizeInvoiceDraftItem({
    ...completeExtractedItem,
    batchNumber: 'VLN-2045',
    expiryDate: '2027-05',
    quantity: 1,
    freeQty: null,
  });

  assert.equal(item.freeQty, null);
  assert.deepEqual(item.missingFields, ['free quantity']);
});

test('a missing GST rate cannot pass as zero percent', () => {
  const item = normalizeInvoiceDraftItem({
    ...completeExtractedItem,
    batchNumber: 'VLN-2045',
    expiryDate: '2027-05',
    quantity: 1,
    gstRate: null,
  });

  assert.ok(item.missingFields?.includes('GST rate'));
  assert.throws(() => assertInvoiceItemsReadyForImport([item]), /GST rate/);
});

test('explicit zero GST remains valid', () => {
  const item = normalizeInvoiceDraftItem({
    ...completeExtractedItem,
    batchNumber: 'VLN-2045',
    expiryDate: '2027-05',
    quantity: 1,
    gstRate: 0,
  });

  assert.ok(!item.missingFields?.includes('GST rate'));
});

test('taxable amount and billed quantity determine purchase cost when extracted rate conflicts', () => {
  const item = normalizeInvoiceDraftItem({
    ...completeExtractedItem,
    batchNumber: 'VLN-2045',
    expiryDate: '2027-05',
    quantity: 2,
    purchaseCost: 80,
    taxableAmount: 180,
  });

  assert.equal(item.purchaseCost, 90);
  assert.ok(item.extractionWarnings?.some(warning => warning.includes('differs from taxable amount')));
});
