# Expected changes from the pinned upstream goldens

The generated page set remains the same 39 pages. The fixture comparison and
the packed LED site seed from the same path-by-path override rules.

| Files | Reviewed difference |
| --- | --- |
| `doc/component-docs/preflight.json` | `viewModelVersion` changes from `1` to `2` under [ADR-011](../../dev-docs/decisions.md#adr-011-neutral-generated-page-marker). Every other byte is identical. |
| 37 MDX pages under `doc/src/content/docs/components/` | 71 link destinations replace `/docs/claude-skills/` with `/docs/claude/skills/`, the mounted Claude skill route under zudo-doc 15. The rest of each file is byte-identical. |

The other two pages and all authored content, input evidence, assets and
selection fixtures keep their existing bytes. Review any future expected
difference in the PR that introduces it and record its exact scope here.

The LED site's disposable Claude source mirror omits two previously unpublished
directories within `component-spec-audit/`: `review-artifacts/` and
`assets/component-skill-template/`. The zudo-doc 15 skill renderer would
otherwise publish five audit reports and a template that links to a nonexistent
example record. Both directories remain in the frozen corpus. The same three
independent public routing overlaps remain covered by the existing SITE policy.

## Catalog and integration fragments (#188, #189)

The catalog introduction qualifies raw resource links by bundle availability.
Integration rule and calculation headings now include a label so their generated
slugs differ from the canonical evidence IDs. Each marker precedes its heading
so links to the original fragment include the heading in view.

## Inventory placements (#208)

The catalog fit glossary and the placement paragraphs in 35 records describe
planned inventory positions. Generator specifications establish design intent
without confirming physical assembly. Authored evidence stays unchanged.
