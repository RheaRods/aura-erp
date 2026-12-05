import numpy as np, pandas as pd
from forecast.slow import slow_movers, pairings

def _setup():
    items = pd.DataFrame({"product_id": range(1, 9), "category": "A"})
    d = pd.date_range("2026-11-01", periods=28)
    rows = [pd.DataFrame({"product_id": pid, "d": d, "units": u, "usable": True})
            for pid, u in zip(range(1, 9), [1, 2, 5, 6, 7, 8, 9, 10])]
    return pd.concat(rows), items

def test_bottom_quarter_of_the_shelf_is_slow():
    dem, items = _setup()
    r = slow_movers(dem, items).set_index("product_id")
    assert list(r.index[r.slow]) == [1, 2]

def test_cover_decides_whether_slow_matters():
    dem, items = _setup()
    r = slow_movers(dem, items, stock=pd.Series({1: 100, 2: 4, **{i: 10 for i in range(3, 9)}}))
    r = r.set_index("product_id")
    assert r.loc[1, "worry"] and not r.loc[2, "worry"]

def test_a_tiny_shelf_is_not_judged():
    items = pd.DataFrame({"product_id": [1, 2], "category": "A"})
    d = pd.date_range("2026-11-01", periods=28)
    dem = pd.concat([pd.DataFrame({"product_id": p, "d": d, "units": u, "usable": True})
                     for p, u in [(1, 1), (2, 9)]])
    assert not slow_movers(dem, items).slow.any()

def test_product_without_history_is_left_out():
    dem, items = _setup()
    items = pd.concat([items, pd.DataFrame({"product_id": [99], "category": "A"})])
    assert 99 not in slow_movers(dem, items).product_id.values

def _baskets(n=600, glue=True, seed=0):
    rng = np.random.default_rng(seed); rows = []
    for o in range(n):
        items = set(rng.choice(range(10, 20), size=2, replace=False))
        if rng.random() < 0.10: items.add(1)                 # slow product in 10% of orders
        if glue and 1 in items and rng.random() < 0.8: items.add(2)   # always bought with 2
        rows += [(o, p) for p in items]
    return pd.DataFrame(rows, columns=["order_id", "product_id"])

def test_real_pairing_is_found():
    p = pairings(_baskets(), [1], fast_ids=list(range(2, 20)))
    assert len(p) == 1 and p.partner_id.iloc[0] == 2 and p.lift.iloc[0] > 3

def test_no_relationship_means_no_pairing_not_the_least_bad():
    assert pairings(_baskets(glue=False), [1], fast_ids=list(range(2, 20))).empty

def test_rarely_ordered_product_is_not_paired():
    b = _baskets(n=60)
    assert pairings(b, [1], fast_ids=list(range(2, 20))).empty
