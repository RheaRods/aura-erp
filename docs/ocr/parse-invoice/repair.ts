// =====================================================================
// Invoice repair + validation
// ---------------------------------------------------------------------
// OCR on dot-matrix / thermal / faded bills often misreads single digits
// (a 0 comes out as 8, 6 or 9; a 5 as 3 or 9 ...). Two facts let us fix
// most of them without guessing:
//   1. every row obeys   quantity x rate = amount
//   2. the rows add up to the bill's printed total
// We look for the reading that satisfies both with the FEWEST digit
// changes. Pure functions, no dependencies, so they are easy to port
// to PHP / Laravel later.
// =====================================================================

export interface RawItem {
  item_name: string
  hsn_code: string | null
  quantity: number | null
  rate: number | null
  amount: number | null
  confidence: number
}

export interface FixedItem extends RawItem {
  needs_review: boolean
  auto_fixed: boolean
  fix_note: string | null
}

export interface TotalsCheck {
  items_sum: number
  printed_total: number | null
  matches: boolean
  difference: number | null
  printed_item_count: number | null
  extracted_item_count: number
  corrected_total: boolean
  message: string
}

export interface PrintedTotals {
  grand_total: number | null
  subtotal?: number | null
  discount_total?: number | null
  tax_total?: number | null
  item_count?: number | null
}

// Digits that OCR confuses. A mistake TOWARDS zero is the most common on dot-matrix
// prints (0 is read as 8, 6 or 9), so it is cheaper than the others.
const SWAP: Record<string, string> = {
  "0": "8693", "8": "0693", "6": "0584", "9": "0875", "5": "6398", "3": "85", "7": "91", "1": "7", "4": "6",
}
const COST_TO_ZERO = 0.5
const COST_OTHER = 1
const ROW_BUDGET = 5          // max "cost" of repairing one row
const RECONCILE_BUDGET = 9    // max total cost when the bill total is used as the judge

const round2 = (n: number) => Math.round(n * 100) / 100
const fmtQ = (n: number) => n.toFixed(3)
const fmtM = (n: number) => n.toFixed(2)
const isNum = (n: unknown): n is number => typeof n === "number" && isFinite(n)
const cents = (n: number) => Math.round(n * 100)

/** All readings of a number string reachable with total swap cost <= maxCost. */
function variants(s: string, maxCost: number): Map<string, number> {
  const out = new Map<string, number>()
  const cur: string[] = []
  const go = (i: number, cost: number) => {
    if (cost > maxCost + 1e-9) return
    if (i === s.length) {
      const t = cur.join("")
      const prev = out.get(t)
      if (prev === undefined || cost < prev) out.set(t, cost)
      return
    }
    const ch = s[i]
    cur.push(ch); go(i + 1, cost); cur.pop()
    const alts = SWAP[ch]
    if (alts) for (const a of alts) { cur.push(a); go(i + 1, cost + (a === "0" ? COST_TO_ZERO : COST_OTHER)); cur.pop() }
  }
  go(0, 0)
  return out
}

// Gentle priors so that, between equally cheap fixes, the more believable one wins.
const COMMON_FRACTIONS = new Set([0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875])
function qtyPenalty(v: number): number {
  const f = v - Math.floor(v)
  if (f < 1e-9) return 0
  return COMMON_FRACTIONS.has(Math.round(f * 1000) / 1000) ? 0.1 : 0.6
}
const moneyPenalty = (v: number) => (v < 1 ? 1 : 0)

interface Solution { q: number; r: number; a: number; cost: number }

/** Every (q, r, a) with q*r = a reachable within the budget, cheapest first. Missing values are solved for. */
function allSolutions(q: number | null, r: number | null, a: number | null, budget: number): Solution[] {
  const out = new Map<string, Solution>()
  const add = (s: Solution) => {
    if (s.cost > budget + 1e-9) return
    const k = `${s.q}|${s.r}|${s.a}`
    const p = out.get(k)
    if (!p || s.cost < p.cost) out.set(k, s)
  }

  const qv = new Map<string, number>()
  if (isNum(q) && q > 0) variants(fmtQ(q), 2).forEach((c, k) => qv.set(k, c))
  // the quantity is very often simply 1 (and sizes like "200 GM" get mistaken for it)
  if ((qv.get("1.000") ?? 99) > 0.75) qv.set("1.000", 0.75)
  const rv = isNum(r) && r > 0 ? variants(fmtM(r), 2) : null
  const av = isNum(a) && a > 0 ? variants(fmtM(a), 2) : null

  if (rv && av) {
    for (const [qs, cq] of qv) {
      const qn = parseFloat(qs)
      if (!(qn > 0)) continue
      for (const [rs, cr] of rv) {
        const rn = parseFloat(rs)
        const prod = round2(qn * rn)
        const ca = av.get(fmtM(prod))
        if (ca !== undefined) add({ q: qn, r: rn, a: prod, cost: cq + qtyPenalty(qn) + cr + moneyPenalty(rn) + ca + moneyPenalty(prod) })
      }
    }
    if (!isNum(q)) {
      // quantity missing: derive it from rate and amount when it comes out whole
      for (const [rs, cr] of rv) for (const [as, ca] of av) {
        const rn = parseFloat(rs), an = parseFloat(as), qn = an / rn
        if (qn >= 1 && qn <= 999 && Math.abs(qn - Math.round(qn)) < 0.001) add({ q: Math.round(qn), r: rn, a: an, cost: cr + ca + 0.25 })
      }
    }
  } else if (rv && !av) {
    for (const [qs, cq] of qv) for (const [rs, cr] of rv) {
      const qn = parseFloat(qs), rn = parseFloat(rs)
      if (qn > 0) add({ q: qn, r: rn, a: round2(qn * rn), cost: cq + qtyPenalty(qn) + cr + 1 })
    }
  } else if (av && !rv) {
    for (const [qs, cq] of qv) for (const [as, ca] of av) {
      const qn = parseFloat(qs), an = parseFloat(as)
      if (qn > 0) add({ q: qn, r: round2(an / qn), a: an, cost: cq + qtyPenalty(qn) + ca + 1 })
    }
  }
  return [...out.values()].sort((x, y) => x.cost - y.cost || (Math.abs(x.q - Math.round(x.q)) - Math.abs(y.q - Math.round(y.q))) || x.q - y.q)
}

const consistent = (q: number | null, r: number | null, a: number | null) =>
  isNum(q) && isNum(r) && isNum(a) && q > 0 && Math.abs(q * r - a) <= 0.015
const same = (x: number | null, y: number) => isNum(x) && Math.abs(x - y) < 0.0051

interface RowOptions { alts: Solution[]; asRead: Solution | null }

function rowOptions(it: RawItem): RowOptions {
  const q = isNum(it.quantity) ? it.quantity : null
  const r = isNum(it.rate) ? it.rate : null
  const a = isNum(it.amount) ? it.amount : null
  const asRead: Solution | null = consistent(q, r, a) ? { q: q!, r: r!, a: a!, cost: 0 } : null
  let alts = allSolutions(q, r, a, ROW_BUDGET)
  if (asRead) alts = [asRead, ...alts.filter((s) => !(same(asRead.q, s.q) && same(asRead.r, s.r) && same(asRead.a, s.a)))]
  return { alts: alts.slice(0, 40), asRead }
}

/** Use the bill total as the judge: cheapest set of row fixes (plus total re-reading) that adds up. */
function reconcile(rows: RowOptions[], targets: { value: number; cost: number }[], tol: number):
  { picks: number[]; cost: number; targetUsed: number; ambiguous: boolean } | null {
  let states = new Map<number, { cost: number; picks: number[] }>([[0, { cost: 0, picks: [] }]])
  for (const row of rows) {
    const next = new Map<number, { cost: number; picks: number[] }>()
    const minCost = Math.min(...row.alts.map((x) => x.cost))
    for (const [sum, st] of states) {
      row.alts.forEach((alt, i) => {
        const c = st.cost + (alt.cost - minCost) // only the EXTRA cost over the row's own best reading counts
        if (c > RECONCILE_BUDGET) return
        const s = sum + cents(alt.a)
        const prev = next.get(s)
        if (!prev || c < prev.cost) next.set(s, { cost: c, picks: [...st.picks, i] })
      })
    }
    states = next
  }
  const found: { cost: number; picks: number[]; t: number }[] = []
  for (const [sum, st] of states) for (const t of targets) {
    if (Math.abs(sum / 100 - t.value) <= tol + 1e-9) found.push({ cost: st.cost + t.cost + (tol > 0.01 ? 1 : 0), picks: st.picks, t: t.value })
  }
  if (!found.length) return null
  found.sort((x, y) => x.cost - y.cost)
  const ambiguous = found.length > 1 && found[1].cost - found[0].cost < 0.01 && found[1].picks.join() !== found[0].picks.join()
  return { picks: found[0].picks, cost: found[0].cost, targetUsed: found[0].t, ambiguous }
}

function describe(it: RawItem, s: Solution): string[] {
  const notes: string[] = []
  if (!same(it.quantity, s.q)) notes.push(`qty ${isNum(it.quantity) ? it.quantity : "?"} → ${s.q}`)
  if (!same(it.rate, s.r)) notes.push(`rate ${isNum(it.rate) ? it.rate : "?"} → ${s.r}`)
  if (!same(it.amount, s.a)) notes.push(`amount ${isNum(it.amount) ? it.amount : "?"} → ${s.a}`)
  return notes
}

/**
 * Repair every row, then check the rows against the bill total.
 * Returns the repaired rows, the checked/possibly corrected grand total and a plain-language check result.
 */
export function repairInvoice(raw: RawItem[], printed: PrintedTotals): { items: FixedItem[]; grand_total: number | null; check: TotalsCheck } {
  const opts = raw.map(rowOptions)
  // step 1: each row on its own (cheapest consistent reading)
  const choice = opts.map((o) => (o.alts.length ? 0 : -1))
  const sumOf = (ch: number[]) => round2(ch.reduce((s, c, i) => s + (c >= 0 ? opts[i].alts[c].a : (isNum(raw[i].amount) ? raw[i].amount! : 0)), 0))

  const discount = isNum(printed.discount_total) ? printed.discount_total : 0
  const tax = isNum(printed.tax_total) ? printed.tax_total : 0
  const gt = isNum(printed.grand_total) ? printed.grand_total : null
  const toItemsTarget = (grand: number) => round2(grand + discount - tax) // what the rows should add up to

  let corrected_total = false
  let grand_total = gt
  let ambiguous = false
  let usedTotal = false
  let sum = sumOf(choice)

  // step 2: if the rows do not add up to the printed total, let the total decide
  const gap = gt === null ? 0 : Math.abs(sum - toItemsTarget(gt))
  if (gt !== null && gap > 0.005) {
    // The bill usually shows its total twice (sub-total and net total). Both are read separately by OCR,
    // so a value that BOTH readings can lead to is far more believable than one that only one reading gives.
    const sources: number[] = [gt]
    if (isNum(printed.subtotal)) sources.push(round2(printed.subtotal - discount + tax))
    const maps = sources.map((v) => variants(fmtM(v), 1.5))
    const cand = new Set<string>()
    maps.forEach((m) => m.forEach((_, k) => cand.add(k)))
    const targets: { value: number; cost: number }[] = []
    cand.forEach((k) => {
      let cost = 0
      for (const m of maps) cost += m.has(k) ? m.get(k)! * 3 : 6
      if (cost <= 6.5) targets.push({ value: toItemsTarget(parseFloat(k)), cost })
    })
    const usable = opts.every((o) => o.alts.length > 0)
    let hit = usable ? reconcile(opts, targets, 0.005) : null
    // a small gap can be honest round-off on the bill: only accept a cheap exact fix then
    if (hit && gap <= 1.0 && hit.cost > 4) hit = null
    if (!hit && usable && gap > 1.0) hit = reconcile(opts, targets, 1.0)
    if (hit) {
      hit.picks.forEach((p, i) => { choice[i] = p })
      ambiguous = hit.ambiguous
      usedTotal = true
      const t = targets.find((x) => x.value === hit.targetUsed)
      if (t && Math.abs(round2(hit.targetUsed - discount + tax) - gt) > 0.005) { corrected_total = true; grand_total = round2(hit.targetUsed - discount + tax) }
      sum = sumOf(choice)
    }
  }

  // build the rows
  const items: FixedItem[] = raw.map((it, i) => {
    const base: FixedItem = { ...it, needs_review: it.confidence < 0.75, auto_fixed: false, fix_note: null }
    if (choice[i] < 0) {
      return { ...base, needs_review: true, confidence: Math.min(it.confidence, 0.5), fix_note: "Not enough numbers were read for this row. Please fill it in." }
    }
    const sol = opts[i].alts[choice[i]]
    const notes = describe(it, sol)
    if (!notes.length && opts[i].asRead) return base
    if (!notes.length) return base
    const viaTotal = usedTotal && !(opts[i].asRead === null ? false : false) && sol.cost > 0 && (opts[i].asRead !== null || choice[i] > 0)
    return {
      ...base, quantity: sol.q, rate: sol.r, amount: sol.a, auto_fixed: true,
      fix_note: "Auto-corrected: " + notes.join(", ") + (viaTotal && opts[i].asRead ? " (rows had to add up to the bill total)" : ""),
      needs_review: sol.cost > 3.5 || ambiguous || it.confidence < 0.5,
      confidence: Math.min(it.confidence, sol.cost > 3.5 || ambiguous ? 0.6 : 0.85),
    }
  })
  // rows that could not be made consistent at all
  items.forEach((it, i) => {
    if (choice[i] < 0) return
    if (!consistent(it.quantity, it.rate, it.amount)) {
      items[i] = { ...it, needs_review: true, confidence: Math.min(it.confidence, 0.5), fix_note: "Numbers do not add up (qty × rate ≠ amount). Please check this row." }
    }
  })

  // the check shown to the person
  const itemsSum = round2(items.reduce((s, i) => s + (isNum(i.amount) ? i.amount : 0), 0))
  const printedCount = isNum(printed.item_count) ? printed.item_count : null
  const countNote = printedCount !== null && printedCount !== items.length ? ` The bill says ${printedCount} items but ${items.length} were read.` : ""
  let message: string
  let matches: boolean
  if (grand_total === null) {
    message = "The bill total could not be read, so the rows could not be checked against it." + countNote
    matches = false
  } else if (Math.abs(itemsSum - toItemsTarget(grand_total)) <= 1.0 + 1e-9) {
    matches = !countNote
    message = corrected_total
      ? `Bill total was misread (${fmtM(gt!)}); corrected to ${fmtM(grand_total)} because the rows add up to it.` + countNote
      : "Rows add up to the bill total." + countNote
  } else {
    matches = false
    message = `Rows add up to ${fmtM(itemsSum)} but the bill says ${fmtM(grand_total)}. A row may be wrong or missing.` + countNote
  }
  return {
    items, grand_total,
    check: {
      items_sum: itemsSum, printed_total: grand_total, matches,
      difference: grand_total === null ? null : round2(grand_total - toItemsTarget(grand_total) + (toItemsTarget(grand_total) - itemsSum)),
      printed_item_count: printedCount, extracted_item_count: items.length, corrected_total, message,
    },
  }
}
