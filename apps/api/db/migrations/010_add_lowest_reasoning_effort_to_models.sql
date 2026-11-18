ALTER TABLE models ADD COLUMN lowest_reasoning_effort TEXT;

UPDATE models
   SET lowest_reasoning_effort = CASE
         WHEN provider_id = (SELECT id FROM providers WHERE code = 'openai') AND model = 'gpt-5-nano' THEN 'minimal'
         ELSE 'none'
       END
 WHERE kind = 'chat';

ALTER TABLE models
  ADD CONSTRAINT models_lowest_reasoning_effort_check CHECK (lowest_reasoning_effort IN ('none', 'minimal')),
  DROP CONSTRAINT models_chat_parameters_check,
  ADD CONSTRAINT models_chat_parameters_check CHECK (
    (kind = 'chat') = (
      max_tokens_parameter IS NOT NULL
      AND supports_reasoning_effort IS NOT NULL
      AND supports_temperature IS NOT NULL
      AND lowest_reasoning_effort IS NOT NULL
    )
  );

COMMENT ON COLUMN models.lowest_reasoning_effort IS 'Chat models only: reasoning_effort sent when no reasoning is wanted. The lowest value differs within one provider: gpt-5 models accept "minimal" and reject "none", gpt-6 models the other way round';
