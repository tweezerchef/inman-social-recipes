# Inman Social Recipes

A recipe, food cost and inventory app for a restaurant kitchen.

- Recipes and sub recipes, scaled by plates or batch size, with cost per plate and target food cost
- Trim yields for produce, meat and seafood
- Nutrition and allergens for each recipe, and a guest allergy check for dishes on the menu
- Inventory counts by typing or voice, and an order sheet by supplier

## Files

| File | What it holds |
|---|---|
| `index.html` | The whole app |
| `SPEC.md` | How the app works and the rules it must follow. Read it before changing anything |
| `nutrition.json` | Nutrition per 100 g and allergens for each item |
| `sizes.json` | Weights used to convert cups, ounces, grams and pieces |
| `yields.json` | Trim yield percentages |

## Running it

The app runs as a Claude artifact and keeps its recipes, prices and counts in that artifact's private database. None of that data is in this repository. Opened on its own, the page shows "Your kitchen didn't load".

Nutrition figures are estimates, mostly from the USDA Standard Reference (release 28). Allergens are not confirmed against product labels. Do not rely on them alone for a guest with an allergy.
