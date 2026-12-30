"use client";

import { Command as CommandPrimitive } from "cmdk";
import { type ReactNode, useState } from "react";

import { Command, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { formatMoney, formatNumber, formatPartialMoney } from "@/domain/format";
import {
  type IngredientMatch,
  parseIngredientText,
  searchIngredients,
  searchTrimmedProducts,
} from "@/domain/ingredient-search";
import { findCostingOffer, supplierLabel } from "@/domain/products";
import { costPerServing } from "@/domain/recipe-costing";
import { priceAfterTrim } from "@/domain/trim-yields";
import type { Kitchen, Product, TrimYieldChoice } from "@/domain/types";
import { unitLabel } from "@/domain/units";

/** What someone chose from the list under the ingredient box. */
export type IngredientChoice =
  | { type: "match"; item: IngredientMatch["item"]; trimYield: TrimYieldChoice | null }
  | { type: "unpriced"; name: string }
  | { type: "newProduct"; name: string }
  | { type: "newSubRecipe"; name: string };

interface IngredientComboboxProps {
  kitchen: Kitchen;
  /** The recipe being edited, which can't be its own ingredient. */
  recipeId: string | null;
  text: string;
  isInvalid: boolean;
  autoFocus?: boolean;
  onTextChange: (text: string) => void;
  onChoose: (choice: IngredientChoice) => void;
  /** Called when the person moves on without choosing anything. */
  onLeave: () => void;
}

/**
 * The box where an ingredient is typed. It understands "2 cups flour", and lists matching
 * products, cuts and sub recipes, plus ways to add something new.
 */
export function IngredientCombobox({
  kitchen,
  recipeId,
  text,
  isInvalid,
  autoFocus,
  onTextChange,
  onChoose,
  onLeave,
}: IngredientComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { name } = parseIngredientText(text);
  const showsList = isOpen && name !== "";

  const choose = (choice: IngredientChoice) => {
    setIsOpen(false);
    onChoose(choice);
  };

  return (
    <Command
      // cmdk names the input after this label.
      label="Ingredient"
      shouldFilter={false}
      loop
      className="relative h-auto overflow-visible bg-transparent"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !showsList) return;
        // Closes the list only, not the dialog the form may be in.
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
      }}
    >
      <CommandPrimitive.Input
        asChild
        value={text}
        onValueChange={(value) => {
          setIsOpen(true);
          onTextChange(value);
        }}
      >
        <Input
          aria-invalid={isInvalid}
          placeholder="Type an ingredient"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={autoFocus}
          onFocus={(event) => event.target.select()}
          onBlur={() => {
            setIsOpen(false);
            onLeave();
          }}
        />
      </CommandPrimitive.Input>
      {showsList && (
        <CommandList
          // Keeps focus in the box, so the list doesn't close before the tap counts.
          onMouseDown={(event) => event.preventDefault()}
          className="absolute top-full z-20 mt-1 max-h-72 w-full rounded-lg border bg-popover shadow-lg"
        >
          <MatchingIngredients
            kitchen={kitchen}
            recipeId={recipeId}
            name={name}
            onChoose={choose}
          />
        </CommandList>
      )}
    </Command>
  );
}

function MatchingIngredients({
  kitchen,
  recipeId,
  name,
  onChoose,
}: {
  kitchen: Kitchen;
  recipeId: string | null;
  name: string;
  onChoose: (choice: IngredientChoice) => void;
}) {
  const cuts = searchTrimmedProducts(kitchen, name);
  const matches = searchIngredients(kitchen, name, recipeId);
  const hasSubRecipe = matches.some(({ item }) => item.type === "subRecipe");

  return (
    <>
      {cuts.map(({ product, trimYield }) => (
        <Option
          key={`${product.id} ${trimYield.id}`}
          value={`${product.id} ${trimYield.id}`}
          title={trimYield.name}
          detail={`${product.name}, ${trimmedPriceText(product, trimYield.percent)}`}
          aside={`${formatNumber(trimYield.percent)}%`}
          onSelect={() =>
            onChoose({
              type: "match",
              item: { type: "product", productId: product.id },
              trimYield: { type: "standard", trimYieldId: trimYield.id },
            })
          }
        />
      ))}
      {matches.map(({ item, name: matchName }) => {
        const id = item.type === "product" ? item.productId : item.recipeId;
        return (
          <Option
            key={id}
            value={id}
            title={matchName}
            detail={ingredientPriceText(kitchen, item)}
            onSelect={() => onChoose({ type: "match", item, trimYield: null })}
          />
        );
      })}
      <Option
        value="new product"
        title={`+ Add “${name}” as a new ingredient`}
        detail="Set its price per pound, each, volume or case"
        onSelect={() => onChoose({ type: "newProduct", name })}
      />
      <Option
        value="unpriced"
        title={`Use “${name}” without a price`}
        detail="For things like water"
        onSelect={() => onChoose({ type: "unpriced", name })}
      />
      {!hasSubRecipe && (
        <Option
          value="new sub recipe"
          title={`+ Make “${name}” a new sub recipe`}
          detail="Build it now, then come back here"
          onSelect={() => onChoose({ type: "newSubRecipe", name })}
        />
      )}
    </>
  );
}

interface OptionProps {
  value: string;
  title: string;
  detail: string;
  aside?: ReactNode;
  onSelect: () => void;
}

function Option({ value, title, detail, aside, onSelect }: OptionProps) {
  return (
    <CommandItem value={value} onSelect={onSelect} className="justify-between rounded-none px-3">
      <span>
        {title}
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      {aside && <span className="font-semibold tabular-nums">{aside}</span>}
    </CommandItem>
  );
}

/** "Harbor Foodservice, $3.96 / lb" or "Sub recipe, $2.73 / qt" */
export function ingredientPriceText(kitchen: Kitchen, item: IngredientMatch["item"]): string {
  if (item.type === "subRecipe") {
    const recipe = kitchen.recipes[item.recipeId];
    if (!recipe) return "";
    const { total, missingPriceCount } = costPerServing(kitchen, recipe);
    const price = formatPartialMoney(total, missingPriceCount);
    return `Sub recipe, ${price} / ${unitLabel(recipe.batchUnit)}`;
  }
  const product = kitchen.products[item.productId];
  const offer = product && findCostingOffer(product);
  if (!offer) return "No price yet";
  const price = formatMoney(offer.pricePerStockUnit);
  return `${supplierLabel(offer)}, ${price} / ${unitLabel(product.stockUnit)}`;
}

function trimmedPriceText(product: Product, percent: number): string {
  const price = priceAfterTrim(product, percent);
  if (price === null) return "no price yet";
  return `${formatMoney(price)} / ${unitLabel(product.stockUnit)} after trim`;
}
