// SAMPLE DATA, NOT REAL ORDERS. Used only when VITE_B2C_SAMPLE_ORDERS=true,
// so the Orders tab can be built and checked before the CustomerOrders
// backend (PR 2) exists. It follows the API contract and its rules:
// only "ordered" can be approved or rejected, and a reject needs a reason.

const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const OVERDUE_AFTER = 60;

const P = {
  rice: { product_id: 12, product_name: 'Basmati rice 5 kg', unit_of_measure: 'bag', unit_price: '450.00' },
  oil: { product_id: 40, product_name: 'Sunflower oil 1 L', unit_of_measure: 'bottle', unit_price: '165.00' },
  dal: { product_id: 18, product_name: 'Toor dal 1 kg', unit_of_measure: 'pack', unit_price: '142.00' },
  milk: { product_id: 55, product_name: 'Goa Dairy milk 500 ml', unit_of_measure: 'pouch', unit_price: '28.00' },
  bread: { product_id: 61, product_name: 'Brown bread', unit_of_measure: 'loaf', unit_price: '45.00' },
  tea: { product_id: 73, product_name: 'Tea 250 g', unit_of_measure: 'pack', unit_price: '135.00' },
  soap: { product_id: 90, product_name: 'Bath soap, pack of 4', unit_of_measure: 'pack', unit_price: '160.00' },
  sugar: { product_id: 21, product_name: 'Sugar 1 kg', unit_of_measure: 'pack', unit_price: '48.00' },
};
// what is free on the shelf after every hold, per product
const FREE = { 12: 14, 40: 3, 18: 22, 55: 40, 61: 0, 73: 9, 90: 11, 21: 30 };

const line = (p, quantity) => ({ ...p, quantity, line_total: (Number(p.unit_price) * quantity).toFixed(2) });

function order(id, o) {
  const items = o.items;
  const total = items.reduce((s, l) => s + Number(l.line_total), 0).toFixed(2);
  return {
    order_id: id,
    fulfilment_type: 'delivery',
    payment_method: 'cod',
    payment_status: 'pending',
    delivery_address: null,
    note: null,
    reject_reason: null,
    decided_by_name: null,
    decided_at: null,
    ...o,
    total_amount: total,
    item_count: items.length,
  };
}

let ORDERS = [
  order(1042, {
    status: 'ordered', contact_name: 'Priya Naik', contact_phone: '9876543210', minutes: 84,
    delivery_address: 'Flat 4, Sea View, Miramar, Panaji', note: 'Ring the bell twice',
    items: [line(P.rice, 2), line(P.oil, 1), line(P.tea, 1)],
  }),
  order(1043, {
    status: 'ordered', contact_name: 'Rohan Fernandes', contact_phone: '9823011122', minutes: 38,
    fulfilment_type: 'pickup', payment_method: 'pos_instore',
    items: [line(P.dal, 2), line(P.sugar, 2), line(P.milk, 4)],
  }),
  order(1044, {
    status: 'ordered', contact_name: 'Ayesha Shaikh', contact_phone: '9890456712', minutes: 12,
    delivery_address: 'House 22, Altinho, Panaji',
    items: [line(P.bread, 2), line(P.milk, 2)],
  }),
  order(1038, {
    status: 'confirmed', contact_name: 'Dev Kamat', contact_phone: '9765001234', minutes: 230,
    delivery_address: 'Near the church, Santa Cruz', decided_by_name: 'Meera (manager)', decidedMinutes: 200,
    items: [line(P.soap, 1), line(P.tea, 2)],
  }),
  order(1035, {
    status: 'out_for_delivery', contact_name: 'Sneha Prabhu', contact_phone: '9922334455', minutes: 320,
    delivery_address: 'B-12, Patto Plaza, Panaji', decided_by_name: 'Meera (manager)', decidedMinutes: 300,
    items: [line(P.rice, 1), line(P.dal, 1)],
  }),
  order(1031, {
    status: 'delivered', contact_name: 'Kunal Desai', contact_phone: '9811223344', minutes: 1500, payment_status: 'paid',
    delivery_address: 'Caranzalem beach road', decided_by_name: 'Meera (manager)', decidedMinutes: 1480,
    items: [line(P.oil, 2), line(P.sugar, 1)],
  }),
  order(1036, {
    status: 'rejected', contact_name: 'Tara Gomes', contact_phone: '9833221100', minutes: 290,
    delivery_address: 'Dona Paula', decided_by_name: 'Meera (manager)', decidedMinutes: 270,
    reject_reason: 'Brown bread is out of stock today.',
    items: [line(P.bread, 3)],
  }),
  order(1039, {
    status: 'cancelled', contact_name: 'Imran Khan', contact_phone: '9845678901', minutes: 180,
    fulfilment_type: 'pickup', payment_method: 'pos_instore',
    items: [line(P.tea, 1)],
  }),
];

const by = (s) => ORDERS.filter((o) => o.status === s).length;
const decidedToday = (s) => ORDERS.filter((o) => o.status === s && o.decidedMinutes != null && o.decidedMinutes < 24 * 60).length;

function listItem(o) {
  const waited = o.status === 'ordered' ? o.minutes : null;
  return {
    order_id: o.order_id,
    status: o.status,
    fulfilment_type: o.fulfilment_type,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
    total_amount: o.total_amount,
    item_count: o.item_count,
    contact_name: o.contact_name,
    contact_phone: o.contact_phone,
    created_at: minutesAgo(o.minutes),
    waited_minutes: waited,
    is_overdue: waited != null && waited > OVERDUE_AFTER,
  };
}

function full(o) {
  const history = [{ event_type: 'placed', label: 'Order placed', by: o.contact_name, at: minutesAgo(o.minutes) }];
  if (o.decidedMinutes != null) {
    history.push(
      o.status === 'rejected'
        ? { event_type: 'rejected', label: 'Rejected', by: o.decided_by_name, at: minutesAgo(o.decidedMinutes), note: o.reject_reason }
        : { event_type: 'approved', label: 'Approved', by: o.decided_by_name, at: minutesAgo(o.decidedMinutes) },
    );
  }
  if (o.status === 'cancelled') history.push({ event_type: 'cancelled', label: 'Cancelled by the customer', by: o.contact_name, at: minutesAgo(o.minutes - 20) });
  if (['out_for_delivery', 'delivered'].includes(o.status)) history.push({ event_type: 'out_for_delivery', label: 'Out for delivery', by: 'Sanjay (staff)', at: minutesAgo(o.minutes - 60) });
  if (o.status === 'delivered') history.push({ event_type: 'delivered', label: 'Delivered, cash collected', by: 'Sanjay (staff)', at: minutesAgo(o.minutes - 90) });
  return {
    ...listItem(o),
    delivery_address: o.delivery_address,
    note: o.note,
    reject_reason: o.reject_reason,
    decided_by_name: o.decided_by_name,
    decided_at: o.decidedMinutes != null ? minutesAgo(o.decidedMinutes) : null,
    customer: { name: o.contact_name, phone: o.contact_phone },
    items: o.items.map((l) => ({ ...l, available_now: FREE[l.product_id] ?? 0 })),
    history: history.reverse(),
  };
}

const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));

function conflict(o) {
  const err = new Error(`Order #${o.order_id} was already ${o.status === 'ordered' ? 'changed' : o.status.replace(/_/g, ' ')}. Reload to see it.`);
  err.status = 409;
  err.data = { error: 'order_already_decided' };
  return err;
}

function find(id) {
  const o = ORDERS.find((x) => x.order_id === Number(id));
  if (!o) {
    const err = new Error('That order no longer exists.');
    err.status = 404;
    throw err;
  }
  return o;
}

const sampleOrders = {
  async list({ status, search } = {}) {
    await wait();
    const q = (search || '').trim().toLowerCase();
    const rows = ORDERS.filter((o) => !status || o.status === status)
      .filter((o) => !q || `${o.order_id} ${o.contact_name} ${o.contact_phone}`.toLowerCase().includes(q))
      .sort((a, b) => a.minutes - b.minutes)
      .map(listItem);
    const counts = Object.fromEntries(['ordered', 'confirmed', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'not_delivered', 'rejected', 'cancelled'].map((s) => [s, by(s)]));
    const onHold = ORDERS.filter((o) => ['ordered', 'confirmed', 'ready_for_pickup', 'out_for_delivery', 'not_delivered', 'delivered'].includes(o.status));
    return {
      data: rows,
      counts,
      summary: {
        approved_today: decidedToday('confirmed') + decidedToday('out_for_delivery') + decidedToday('delivered'),
        rejected_today: decidedToday('rejected'),
        value_on_hold: onHold.reduce((s, o) => s + Number(o.total_amount), 0).toFixed(2),
        overdue: ORDERS.filter((o) => o.status === 'ordered' && o.minutes > OVERDUE_AFTER).length,
      },
    };
  },
  async get(id) {
    await wait(200);
    return full(find(id));
  },
  async approve(id) {
    await wait();
    const o = find(id);
    if (o.status !== 'ordered') throw conflict(o);
    Object.assign(o, { status: 'confirmed', decided_by_name: 'You', decidedMinutes: 0 });
    return full(o);
  },
  async reject(id, reason) {
    await wait();
    const o = find(id);
    if (o.status !== 'ordered') throw conflict(o);
    if (!reason || !reason.trim()) {
      const err = new Error('Say why the order is rejected. The customer sees it.');
      err.status = 422;
      throw err;
    }
    Object.assign(o, { status: 'rejected', reject_reason: reason.trim(), decided_by_name: 'You', decidedMinutes: 0 });
    return full(o);
  },
};

export default sampleOrders;
