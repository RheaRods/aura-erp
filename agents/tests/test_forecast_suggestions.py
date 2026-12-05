from forecast import suggestions as sg


def card(pid, stock, level, days, up_to=60, cat="Grains"):
    return {"product_id": pid, "product_name": f"P{pid}", "category": cat, "stock": stock,
            "current_level": level, "days_left": days, "run_out": None, "order_up_to": up_to}


RISING = {"direction": "rising", "change": 0.30}
FLAT = {"direction": "steady", "change": 0.0}


def build(cards, movers=(), cats=None):
    return sg.build(cards, list(movers), cats or {}, 3)


def test_touching_level_card_says_so_and_orders_up():
    [c] = build([card(1, 18, 20, 5)])
    assert c["kind"] == "level" and c["priority"] == "high" and "reached its reorder level" in c["reason"]
    assert c["order_now"] == 42


def test_about_to_touch_is_medium():
    [c] = build([card(1, 24, 20, 8)])
    assert c["kind"] == "level" and c["priority"] == "medium" and "about to touch" in c["reason"]


def test_far_above_level_and_flat_demand_gets_no_card():
    assert build([card(1, 200, 20, None)], [{"product_id": 1, **FLAT}]) == []


def test_rising_with_little_stock_is_high_and_orders():
    [c] = build([card(1, 6, 2, 2)], [{"product_id": 1, **RISING}])
    assert c["kind"] == "forecast" and c["priority"] == "high" and c["order_now"] == 54


def test_rising_with_plenty_is_low_and_pushes_no_order():
    [c] = build([card(1, 300, 20, None)], [{"product_id": 1, **RISING}])
    assert c["priority"] == "low" and c["order_now"] == 0 and "plenty" in c["reason"]


def test_category_rising_reaches_its_products():
    cats = {"Grains": {"direction": "rising", "change": 0.2}}
    [c] = build([card(1, 300, None, None)], [{"product_id": 1, **FLAT}], cats)
    assert "Grains is selling 20% more" in c["reason"]


def test_a_falling_product_is_not_pulled_up_by_its_category():
    cats = {"Grains": {"direction": "rising", "change": 0.2}}
    assert build([card(1, 300, None, None)], [{"product_id": 1, "direction": "falling", "change": -0.3}], cats) == []


def test_urgent_before_relaxed():
    out = build([card(1, 300, 20, None), card(2, 5, 2, 1)],
                [{"product_id": 1, **RISING}, {"product_id": 2, **FLAT}])
    assert [c["product_id"] for c in out] == [2, 1]
