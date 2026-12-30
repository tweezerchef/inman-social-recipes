"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAmount, formatCount } from "@/domain/format";
import { findCostingOffer } from "@/domain/products";
import type { Product } from "@/domain/types";
import { unitLabel } from "@/domain/units";
import { normalizeSpeech, parseStockAmount } from "@/domain/voice/spoken-amounts";
import { useVoice, useVoicePage } from "@/features/voice/voice-context";
import { useKitchenAction } from "@/hooks/use-kitchen-action";

import { recordStock, undoRecordStock } from "../count-actions";

interface GuidedCountProps {
  /** Items that weren't counted when this started, in the order they are walked through. */
  products: Product[];
}

/** Counts one item at a time, by typing or by voice, moving on after each amount. */
export function GuidedCount({ products: initialProducts }: GuidedCountProps) {
  const router = useRouter();
  const { run } = useKitchenAction();
  const { isListening, toggleMicrophone } = useVoice();

  // Saving a count shortens the list from the server. This one stays put, so "Item 5 of 40"
  // and the Back button keep working.
  const [products] = useState(initialProducts);
  const [index, setIndex] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const product = products[index];
  const savedCount = Object.keys(amounts).length;

  const finish = () => {
    toast(`Count finished, ${formatCount(savedCount, "item")} saved`);
    router.push("/inventory");
  };
  const move = (step: "next" | "previous" | "finish") => {
    setText("");
    const nextIndex = step === "next" ? index + 1 : index - 1;
    if (step === "finish" || nextIndex >= products.length) finish();
    else setIndex(Math.max(0, nextIndex));
  };
  useVoicePage({ countingProductId: product.id, moveGuidedCount: move });

  const save = (event: FormEvent) => {
    event.preventDefault();
    const speech = normalizeSpeech(text);
    if (!/\d/.test(speech)) {
      toast.error("Enter an amount");
      return;
    }
    const quantity = parseStockAmount(speech, product);
    if (quantity === null) {
      toast.error("That unit doesn’t convert for this item");
      return;
    }
    run(() => recordStock(product.id, quantity), {
      undo: ({ previous }) => undoRecordStock(product.id, previous),
      onSuccess: () => setAmounts((current) => ({ ...current, [product.id]: quantity })),
    });
    move("next");
  };

  const counted = amounts[product.id];
  const packSize = findCostingOffer(product)?.stockUnitsPerPack;
  return (
    <section
      aria-label="Count items one by one"
      className="flex flex-col gap-3 rounded-xl bg-card p-4"
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        Item {index + 1} of {products.length}, {product.category}
        <Button variant="link" className="text-link" onClick={() => move("finish")}>
          Done
        </Button>
      </div>
      <div>
        <h2 className="text-lg font-semibold">{product.name}</h2>
        <p className="text-xs text-muted-foreground">
          {counted === undefined ? "Last known" : "Counted"}{" "}
          {formatAmount(counted ?? product.quantityOnHand, product.stockUnit)}
          {packSize && packSize !== 1
            ? `. One case is ${formatAmount(packSize, product.stockUnit)}`
            : ""}
        </p>
      </div>
      <form onSubmit={save} className="flex items-center gap-2.5">
        <Input
          // A new item gets a fresh box with the cursor already in it.
          key={product.id}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={`Amount of ${product.name}`}
          placeholder="12, or 2 cases"
          autoComplete="off"
          className="text-base font-semibold"
        />
        {unitLabel(product.stockUnit)}
        <Button>Save</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={index === 0} onClick={() => move("previous")}>
          Back
        </Button>
        <Button variant="secondary" onClick={() => move("next")}>
          Skip
        </Button>
        <Button variant="secondary" onClick={toggleMicrophone}>
          {isListening ? "Stop listening" : "Count by voice"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Say an amount and it moves to the next item. “Skip”, “back” and “done” work too.
      </p>
    </section>
  );
}
