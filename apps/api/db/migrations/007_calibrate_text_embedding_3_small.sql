UPDATE models
   SET score_threshold = 0.3
 WHERE provider_id = (SELECT id FROM providers WHERE code = 'openai')
   AND kind = 'embedding'
   AND model = 'text-embedding-3-small'
   AND dims = 1536;
