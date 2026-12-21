# Bill reading evaluation

gemini-3.5-flash-lite, 2026-12-21. 24 generated bill images with known answers (no real bills).

- Booked wrong: 0
- Booked right: 19 of 20
- Refused, for the owner to look at: 1
- Bad bills caught: 4 of 4
- No answer from the model: 0

| Field | Read right |
|---|---:|
| supplierGstin | 24 of 24 (100.0%) |
| supplierName | 24 of 24 (100.0%) |
| buyerGstin | 23 of 24 (95.8%) |
| invoiceNo | 23 of 24 (95.8%) |
| invoiceDate | 24 of 24 (100.0%) |
| taxable | 24 of 24 (100.0%) |
| igst | 24 of 24 (100.0%) |
| cgst | 24 of 24 (100.0%) |
| sgst | 24 of 24 (100.0%) |
| cess | 24 of 24 (100.0%) |
| total | 24 of 24 (100.0%) |

| Image | Bills | Booked right | Refused | Booked wrong |
|---|---:|---:|---:|---:|
| clean | 4 | 4 | 0 | 0 |
| phone | 8 | 8 | 0 | 0 |
| poor | 4 | 3 | 1 | 0 |
| scanned PDF | 4 | 4 | 0 | 0 |

| Layout | Bills | Booked right | Refused | Booked wrong |
|---|---:|---:|---:|---:|
| Tally print | 5 | 5 | 0 | 0 |
| designed | 5 | 5 | 0 | 0 |
| till receipt | 5 | 4 | 1 | 0 |
| bill book | 5 | 5 | 0 | 0 |

## Not booked right

- bill-16.jpg (till receipt, poor): refused. Misread buyerGstin, invoiceNo. It is made out to 27AAQPK8812D134, not your GSTIN 27AAQFK8812D1Z4.
