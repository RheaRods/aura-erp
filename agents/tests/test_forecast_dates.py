"""The database stores some timestamps with fractional seconds and some without.
One screen of real data hit this: 'unconverted data remains ... .344756'."""
import pandas as pd
from forecast.data import daily_demand

def test_mixed_timestamp_formats_are_read():
    sales = pd.DataFrame({
        "product_id": [1, 1, 1],
        "qty_sold": [1, 2, 3],
        "sale_date": ["2026-10-02 11:21:22", "2026-10-02 12:50:04.344756", "2026-10-03 09:00:00.5"],
    })
    ledger = pd.DataFrame({
        "ledger_id": [1, 2, 3, 4],
        "product_id": 1,
        "transaction_type": ["OPENING_STOCK", "SALE", "SALE", "SALE"],
        "qty": [100, -1, -2, -3],
        "current_stock": [100, 99, 97, 94],
        "transaction_date": ["2026-10-01 18:00:00", "2026-10-02 11:21:22",
                             "2026-10-02 12:50:04.344756", "2026-10-03 09:00:00.5"],
    })
    d = daily_demand(sales, ledger)
    assert d.set_index("d").units.loc[pd.Timestamp("2026-10-02")].item() == 3
