ALTER TABLE document_categories ADD COLUMN position SMALLINT;

UPDATE document_categories dc
   SET position = numbered.position
  FROM (
    SELECT dc2.document_id, dc2.category_id,
           (row_number() OVER (
              PARTITION BY dc2.document_id
              ORDER BY lower(k.name) = lower(d.category) DESC, k.created_at, k.id
            ) - 1)::smallint AS position
      FROM document_categories dc2
      JOIN categories k ON k.id = dc2.category_id
      JOIN documents d ON d.id = dc2.document_id
  ) numbered
 WHERE dc.document_id = numbered.document_id AND dc.category_id = numbered.category_id;

ALTER TABLE document_categories
  ALTER COLUMN position SET NOT NULL,
  ADD CONSTRAINT document_categories_position_check CHECK (position >= 0),
  ADD CONSTRAINT document_categories_document_id_position_key UNIQUE (document_id, position);

COMMENT ON COLUMN document_categories.position IS 'Order of the categories of a document as the user gave them, from 0. The category at 0 is the main one: it names the kind of appliance in the text every chunk is embedded with, so changing it re-embeds the document, while the other categories only filter';
