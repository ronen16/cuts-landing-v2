# Higgsfield video (pay-per-use API)

Use `tools/higgsfield/hf.py` to make videos/images with the Higgsfield API (see `tools/higgsfield/README.md`).

- Video budget: the amount in `tools/higgsfield/budget.txt` (USD per month).
- Before every video run `estimate` and show the price in dollars. Add it to what was already spent in `spend.csv`.
- If the next video would go over the budget, stop and ask. Never send without the user's approval.
- In every reply about videos, write one line: "הוצאנו X מתוך Y".
- Never print the API key or write it to any file.
