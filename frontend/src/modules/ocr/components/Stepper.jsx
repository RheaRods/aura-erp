import { Check } from "lucide-react";

/** 1 Scan -> 2 Review -> 3 Match & save, shown above the working area. */
export function Stepper({ step }) {
    const items = ["Scan bill", "Review details", "Match and save"];
    return (<ol className="mb-5 flex flex-wrap items-center gap-2">
      {items.map((label, i) => {
        const done = step > i + 1;
        const on = step === i + 1;
        return (<li key={label} className={`flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-semibold ${on ? "bg-gradient-to-r from-iris-600 to-iris-500 text-white" : done ? "bg-ink-100 text-ink-700" : "bg-white text-ink-500"}`}>
          <span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${on ? "bg-white/25" : done ? "bg-iris-600 text-white" : "bg-ink-100 text-ink-500"}`}>
            {done ? <Check className="h-3 w-3"/> : i + 1}</span>
          {label}
        </li>);
      })}
    </ol>);
}