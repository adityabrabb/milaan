# Milaan evaluation

20 synthetic months per mode, 400 register bills each (plus planted duplicates and unbooked 2B bills).

## Clean mode

- Bills scored: 8560
- Accuracy: 100.0%
- Credit at risk: found ₹1,32,43,121 of ₹1,32,43,121 (error 0.0%)
- Time per month: 10.48 ms mean, 31.61 ms max

| Kind | Bills | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| MATCHED | 5142 | 100.0% | 100.0% | 100.0% |
| MATCHED_FUZZY | 507 | 100.0% | 100.0% | 100.0% |
| GSTIN_TYPO | 326 | 100.0% | 100.0% | 100.0% |
| TAX_HEAD_MISMATCH | 269 | 100.0% | 100.0% | 100.0% |
| VALUE_MISMATCH | 498 | 100.0% | 100.0% | 100.0% |
| NEXT_PERIOD | 351 | 100.0% | 100.0% | 100.0% |
| MISSING_IN_2B | 651 | 100.0% | 100.0% | 100.0% |
| MISSING_IN_BOOKS | 320 | 100.0% | 100.0% | 100.0% |
| DUPLICATE_IN_BOOKS | 240 | 100.0% | 100.0% | 100.0% |
| ITC_BLOCKED | 256 | 100.0% | 100.0% | 100.0% |

## Hard mode

- Bills scored: 8560
- Accuracy: 99.6%
- Credit at risk: found ₹1,35,20,184 of ₹1,32,43,121 (error 2.1%)
- Time per month: 10.95 ms mean, 25.18 ms max

| Kind | Bills | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| MATCHED | 5142 | 100.0% | 100.0% | 100.0% |
| MATCHED_FUZZY | 507 | 100.0% | 93.5% | 96.6% |
| GSTIN_TYPO | 326 | 100.0% | 100.0% | 100.0% |
| TAX_HEAD_MISMATCH | 269 | 100.0% | 100.0% | 100.0% |
| VALUE_MISMATCH | 498 | 100.0% | 100.0% | 100.0% |
| NEXT_PERIOD | 351 | 99.4% | 100.0% | 99.7% |
| MISSING_IN_2B | 651 | 95.5% | 100.0% | 97.7% |
| MISSING_IN_BOOKS | 320 | 100.0% | 100.0% | 100.0% |
| DUPLICATE_IN_BOOKS | 240 | 100.0% | 100.0% | 100.0% |
| ITC_BLOCKED | 256 | 100.0% | 100.0% | 100.0% |

