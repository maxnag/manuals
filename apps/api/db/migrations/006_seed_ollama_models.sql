INSERT INTO models (
  id, provider_id, kind, model, dims, label, is_default, score_threshold, duplicate_similarity, query_instruction,
  price_input, prices_checked_at
) VALUES (
  5, 1, 'embedding', 'qwen3-embedding:8b', 1024, 'Qwen3 Embedding 8B', true, 0.55, 0.86,
  'Given a question about a product manual, retrieve manual passages that answer the question', 0, '2026-11-11'
);

INSERT INTO models (
  id, provider_id, kind, model, label, selectable, is_default, max_tokens_parameter, supports_reasoning_effort,
  supports_temperature, price_input, price_cached_input, price_output, prices_checked_at
) VALUES (
  6, 1, 'chat', 'qwen3.8:27b-mlx', 'Qwen3.8 27B (MLX)', true, true, 'max_tokens', true, true, 0, 0, 0, '2026-11-11'
);

SELECT setval(pg_get_serial_sequence('models', 'id'), (SELECT max(id) FROM models));
