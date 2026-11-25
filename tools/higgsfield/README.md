# Higgsfield API helper

Pay-per-use video/image generation, following https://pelegdror.com/guides/higgsfield-api-guide/

```
python3 tools/higgsfield/hf.py estimate kling-video/v3.0/pro/text-to-video '{"prompt":"waves on a lighthouse at sunset","duration":5}'
python3 tools/higgsfield/hf.py generate kling-video/v3.0/pro/text-to-video '{"prompt":"...","duration":5}' --max-usd 2
python3 tools/higgsfield/hf.py spend
```

- Model IDs and their parameters: https://docs.higgsfield.ai/docs/models/video-generation
- Monthly budget: `budget.txt` (default 20 USD). Every result is logged in `spend.csv`.
- Files land in `outputs/` (not committed). Higgsfield deletes them after 7 days.
- Key: on a computer, put it in `~/.config/higgsfield/.env` (`HF_API_KEY_ID=...`, `HF_API_KEY_SECRET=...`, `chmod 600`).
  In a Claude Code cloud session it is saved as a network secret for api.higgsfield.ai instead.
