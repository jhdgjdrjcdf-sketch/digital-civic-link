# سجل مزودي الدفع

| Provider key | Adapter | Status | Note |
|---|---|---|---|
| `qi_card` | Qi Card REST | Implemented, requires merchant credentials | Hosted form, payment status, refund, RSA-SHA256 webhook |
| `zaincash` | ZainCash Gateway v2 | Initial implementation, requires merchant onboarding | OAuth2, init, inquiry, reverse, HS256 JWT callback validation |
| `fib` | Extension interface only | Disabled | No production or sandbox endpoints wired |
| `fastpay` | Extension interface only | Disabled | No production or sandbox endpoints wired |
| `asiacell_cash` | Extension interface only | Disabled | No production or sandbox endpoints wired |
| `switch` | Extension interface only | Disabled | No production or sandbox endpoints wired |
| `nass_wallet` | Extension interface only | Disabled | No production or sandbox endpoints wired |

لا تُظهر واجهة الطالب مزوداً إلا إذا أُضيف موصله وتأكدت بياناته في بيئة الاختبار.
