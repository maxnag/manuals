ALTER TABLE documents
  ADD COLUMN appliance TEXT,
  ADD CONSTRAINT documents_appliance_check CHECK (appliance <> '');

COMMENT ON COLUMN documents.appliance IS 'Kind of product the manual is for, e.g. "oven", named in English by a language model from the title and the beginning of the text when the document is indexed; NULL when the model could not tell or was not reached. It names the product in the text every chunk is embedded with, so a manual titled only by a model code still matches a question about an oven, whatever categories the user gave it';
COMMENT ON COLUMN document_categories.position IS 'Order of the categories of a document as the user gave them, from 0, for showing them back in that order. Categories only filter: they never reach the embedded text, so changing them never re-embeds a document';
