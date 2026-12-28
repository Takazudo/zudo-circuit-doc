# zudo-circuit-doc documentation authoring policy

This file is the single editorial policy for the documentation site in `doc/`. The root `CLAUDE.md` points here. Keep category rules in this file only, and do not copy them into other files.

## How to read this file

- **[decision]**: decided by the project owner.
- **[fact]**: stated in existing documentation, configuration or code.
- **[hypothesis]**: an author's or AI agent's inference that the owner has not confirmed. It is not a rule yet.
- **TBD**: undecided. Do not guess a value for it. Ask the owner or leave it TBD.

## Readers and purpose

- Primary readers: people who design circuits with an AI agent and want the reasons, component evidence and open questions to stay visible [hypothesis].
- Secondary readers: people who want only the 3D viewer, in a zfb site or in plain HTML [hypothesis].
- What the documentation helps them do: decide whether the tool fits, create a project, carry out the workflows, and look up exact commands, fields and limits [hypothesis].

## Scope

- In scope: the published packages `create-zudo-circuit-doc`, `@takazudo/zudo-circuit-doc` and `@takazudo/zudo-model-stage`, as a user of them sees them [hypothesis].
- Out of scope: maintaining this monorepo. Publishing, deployment, pins and design decisions live in `dev-docs/` [fact].

## Entry points and reading order

- Entry points: the home page (`home` in `zfb.config.ts`) and `/docs/getting-started/` [fact].
- Recommended reading order: Getting Started from top to bottom, then Workflows for the task at hand. Concepts and Reference are read on demand. The 3D Viewer section stands alone [hypothesis].

## Categories

A directory under `src/content/docs/` is a category. Its `index.mdx` is a short landing page that lists the pages below it [fact]. The whole table is [hypothesis].

| Category | Contains | Does not contain | Boundary with neighbours |
| --- | --- | --- | --- |
| `getting-started/` | The path from "what is this?" to a first finished task: requirements, creation, first run, first task, a tour of the project, limitations | Exhaustive lists of files or flags, reasons behind the rules | A reader finishes it once. Anything they come back to look up goes to `reference/` |
| `workflows/` | What to ask an agent for, in which order, and what a finished task looks like | The rules a workflow relies on | "What do I do?" goes here. "Why does it work this way?" goes to `concepts/` |
| `concepts/` | The evidence, publication, CAD and ownership rules, with their reasons. Host migration recipes, because they follow from file ownership | Complete field and flag tables | Explains a rule. `reference/` lists the exact names and values |
| `model-viewer/` | Everything about the interactive 3D viewer: demo, tutorial, definition format, embedding, building controls, the viewer on component pages | How KiCad footprint and WRL evidence is checked, which is in `concepts/cad-fidelity.mdx` | Organized by product, not by page type, so its own reference page stays here instead of in `reference/` |
| `reference/` | Exact commands, flags, exit codes, config fields, schemas, generated files, tool needs | Tutorials, reasons | Looked up, not read in order |
| `changelog/` | One page per released version of each package | Migration steps longer than a few lines, which go to `concepts/ownership-and-upgrades.mdx` | Written for each release by the release procedure |
| `claude/` | Generated pages that show the `CLAUDE.md` and Claude skills a new project gets | Anything written by hand | Generated on every build and ignored by git [fact] |

Important exceptions (pages kept outside their natural category, and why):

- `concepts/ownership-and-upgrades.mdx` holds step-by-step migration recipes. Released changelog pages link to its headings, so the recipes stay where those links point [fact].

## Constraints

- **URLs**: a page's URL follows its file path, so moving a file changes its URL [fact]. When you move a published page, add a permanent redirect for it, with and without the trailing slash, to `public/_redirects` [hypothesis].
- **Heading anchors**: released changelog pages link to headings in `concepts/ownership-and-upgrades.mdx`. Renaming one of those headings breaks the links [fact].
- **Translation**: single locale `en` in `src/content/docs/` [fact].
- **Generated content**: `src/content/docs/claude/` is rewritten on every build from the project template, `packages/create-zudo-circuit-doc/templates/default/`. Edit the template, never those pages [fact].
- **Changelog**: the MDX files under `changelog/<package>/` are the source for each `packages/*/CHANGELOG.md`, which the build regenerates. Edit the MDX, never the `CHANGELOG.md`. The release helper `scripts/release.mjs` reads `changelog/<package>/<version>.mdx`, so keep those paths [fact].
- **CLI page**: `node scripts/check-docs-cli.mjs` compares the command headings in `reference/cli.mdx` with the real `--help` output. Keep one ``## `command` `` heading for each command [fact].
- **Navigation**: a category needs an entry in `src/sidebars.ts` to have its own sidebar. The header holds at most six entries, and a dropdown child matches only a single-segment category [fact].

## Adding or changing content

1. **Typo, wording, or formatting fix only**: follow the normal writing rules and stop here.
2. **Adding a page, a new reader task or topic, or changing a page's role**: answer four questions.
   1. Who can do what with this content?
   2. Does an existing page already serve that role? Search titles, descriptions, and category listings.
   3. Why this category, and is there a competing destination? Use the boundaries above.
   4. Does this addition change what the category means?
3. **Answers are clear**: place the content and report the placement reason in one line. Do not record routine placements here.
4. **Evidence of a category conflict, duplication, a new independent cluster of reader tasks, or a findability problem**: review the structure.
   - Write the concrete reader problem first.
   - Read the category map and this file, then only the related, competing, or exception pages. Say which part you surveyed.
   - Compare: add to an existing page, improve while keeping the structure, a local reorganization, or related links.
   - Keep only the options that solve the reader problem, then prefer the smaller change among them. Keeping the structure is a valid outcome. Do not decide by page count or category balance.
5. **Important goals conflict and this file does not resolve it**: ask the owner, with the concrete options and what each affects. Otherwise do not ask.

## Reorganizations

- **3D Viewer became its own category** (`model-viewer/`). The viewer had one long page, `reference/model-stage.mdx`, under Reference. It was easy to miss that the viewer was documented at all, and one page had to serve four tasks: trying it, adding a model, looking up a field, and embedding it elsewhere. The demo moved to `model-viewer/live-demo.mdx`, and the old URL redirects to the category [fact].
- **Introductions left the category indexes.** The long Getting Started and Workflows indexes became `getting-started/introduction.mdx` and `workflows/seven-workflows.mdx`, so that every index is a short list of its pages [fact].

## Maintaining this policy

- Record category meaning, important exceptions, and the reasons for reorganizations that actually happened. Label each entry [decision], [fact], or [hypothesis].
- Do not turn a [hypothesis] into a rule until the owner confirms it, and do not reorganize the same category again without new evidence.
- When you move a category or this file, update the references in the root `README.md` and `CLAUDE.md` in the same change.

Background reading, optional: [Maintaining documentation structure](https://github.com/zudolab/zudo-doc/blob/main/src/content/docs/guides/maintaining-documentation-structure.mdx) in zudo-doc.
