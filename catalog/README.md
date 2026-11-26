# Catalog

The catalog of the project's items, questions, scale forms and the index of
published scales' cards (scale-catalog-keeping, D11; ADR-003, proposed,
dq-036). A coordinator store: `store/files/<entry>@<version>.json`, never
overwritten, with the transitions and attempts logs.

- Built by code: `node services/catalog/build.mjs [construct]`. A rebuild
  with no source change writes nothing; a changed source makes a new entry
  version with a change log record.
- Every entry mirrors its source's status in the run store. All are
  `draft` and provisional: nothing is published, no item has passed
  cognitive interviews or a pilot, and no entry is evidence of validity.
- `draft -> published` and `published -> deprecated` are the owner's; a
  published entry is never rewritten.
- Licence of the project's own items: not set (dq-038).
