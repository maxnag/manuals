INSERT INTO models (provider_id, kind, model, dims, label, score_threshold, price_input, prices_checked_at)
SELECT id, 'embedding', 'text-embedding-3-large', 1536, 'text-embedding-3-large', 0.3, 0.13, '2026-11-14'
  FROM providers
 WHERE code = 'openai'
ON CONFLICT ON CONSTRAINT models_provider_kind_model_dims_key DO UPDATE
   SET label = EXCLUDED.label,
       score_threshold = EXCLUDED.score_threshold,
       price_input = EXCLUDED.price_input,
       prices_checked_at = EXCLUDED.prices_checked_at;

UPDATE models
   SET is_default = false
 WHERE provider_id = (SELECT id FROM providers WHERE code = 'openai')
   AND kind = 'embedding'
   AND model = 'text-embedding-3-small'
   AND dims = 1536;

UPDATE models
   SET is_default = true
 WHERE provider_id = (SELECT id FROM providers WHERE code = 'openai')
   AND kind = 'embedding'
   AND model = 'text-embedding-3-large'
   AND dims = 1536;
