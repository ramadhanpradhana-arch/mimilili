# Hutang Payment Design

## Goal

Add `Hutang` as a fourth payment method without changing the behavior of Cash, QRIS, or Pintro. A Hutang order remains part of revenue because it represents a completed sale, but the interface must clearly identify it as unpaid.

## Checkout experience

- Payment choices are Cash, QRIS, Pintro, and Hutang.
- Selecting Hutang reveals one required free-text field labeled `Catatan Hutang`.
- The note can contain any identifying information the cashier needs, for example `Budi - Kelas 7A`.
- Whitespace-only notes are invalid.
- Checkout remains disabled when the cart is empty or when Hutang is selected and the trimmed note is empty.
- Switching from Hutang to another payment method hides the note field. Cash, QRIS, and Pintro retain their current behavior.
- After a successful order, the note input is cleared along with the cart.

## Order data and validation

The order payload and returned order object gain one field:

```text
debtNote: string
```

The browser sends a trimmed `debtNote` for Hutang orders and an empty string for all other payment methods. Google Apps Script is the source of truth and must:

- accept `Cash`, `QRIS`, `Pintro`, and `Hutang`;
- reject a Hutang order whose `debtNote` is empty after trimming;
- normalize `debtNote` to an empty string for non-Hutang orders;
- return `debtNote` when creating or listing orders.

Existing orders without this field are treated as having an empty note.

## Display and reporting

- Queue cards show `Hutang · Belum lunas` and the debt note.
- Transaction history shows the same unpaid label and debt note.
- Reports continue to include Hutang order totals in revenue, order count, item count, average order, and best-seller calculations.
- Report metrics include an additional Hutang summary showing the total outstanding Hutang amount for the selected period. This is informational and does not subtract from revenue.
- CSV export adds `Status Hutang` and `Catatan Hutang` columns. Hutang rows contain `Belum lunas`; other payment methods leave both fields blank.

No debt-settlement workflow is included in this change. A Hutang order remains labeled unpaid because marking a debt as paid requires a separate product decision and data field.

## Google Sheets layout

The `Pesanan App` sheet gains a clear `Catatan Hutang` column. The Apps Script setup/header routine must add or recognize this column without discarding existing rows. Order writes place the normalized note in this column, and order reads map it back to `debtNote`.

The `Detail Pesanan App` sheet does not duplicate the note because it belongs to the order rather than each line item.

## Error handling

- Client-side validation prevents routine incomplete checkout and places focus on the note field.
- Server-side validation returns a clear Indonesian error when a Hutang note is missing.
- Existing connection and checkout error handling remains in use for API or Google Sheets failures.

## Testing and verification

Automated tests will cover:

- Hutang requires a non-empty trimmed note;
- valid Hutang payloads include the trimmed note;
- non-Hutang payloads omit debt information by using an empty string;
- queue/history presentation contains the unpaid label and note;
- Hutang remains included in revenue and is also summed in the outstanding Hutang metric;
- CSV includes the new columns and values;
- the proxy preserves the new field in POST bodies.

Verification also includes JavaScript syntax checks and a production-style build/static validation available in the repository. The final handoff will include exact Google Apps Script edits because Apps Script is not stored in this repository and cannot be edited directly here.
