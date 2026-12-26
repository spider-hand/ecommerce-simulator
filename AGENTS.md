## Commit messages

- At the end of each session, suggest a Conventional Commits message in the final response that summarizes the session's changes. Use `type: description` or `type(scope): description`.

## Code style

- Always leave one blank line between logical blocks of code for better readability.

## Documentation

- Leave the READMEs and `docs/` unchanged unless the product instructions need updating or a learning topic needs a guide or correction. Completing a step, session, or PR alone never requires a documentation change.
- Keep `README.md` and `README.ja.md` focused on what a reader needs to set up, run, use, and stop the product. Maintain one workflow organized by user task. Omit step numbers, intermediate screens, and individual API walkthroughs.
- Keep implementation steps in `PLAN.md` and session-specific commands, verification results, and change summaries in the PR or chat. Apply the ADR criteria below to architectural decisions.
- When changing reader-facing documentation, update both languages together, keep `docs/README.md` as a topic index, and check affected links.

### Learning guides

- Write matching guides in `docs/en/` and `docs/ja/`. Check for an existing guide to extend. Keep each topic in one file per language with a table of contents for longer guides.
- Use the simulator to determine the scope. Review the relevant implementation and tests across the project, including earlier work. Cover the concepts they use from fundamentals through advanced behavior. For example, a GraphQL guide should cover null propagation and batching even if the current change only adds a query.
- Organize the guide by concept in the order a reader needs to learn it. Explain the problem, how the mechanism works, and when to use it. Distinguish guarantees of the technology from library behavior and application design choices.
- Teach with small, self-contained examples that readers can follow without knowing this repository. Show expected results, how a change in the example affects them, a representative failure and recovery, and when a different approach would work better.
- Keep simulator-specific explanations brief. Link to relevant code and tests at key points or in a short closing section. Avoid file-by-file walkthroughs, API inventories, and PR histories.
- Before finishing, verify the examples and check that a reader could explain and apply the concepts in another project even if the simulator references were removed.

## Test layout

- Use comments to describe the setup and mocks, the action, and the expected result in each test.
- Group tests by type under each package's `tests/` directory, then mirror the path of the module under `src/`. Use the `.test.ts` suffix for TypeScript tests.
- For example, test `src/routes/products.ts` in `tests/integration/routes/products.test.ts` when using PostgreSQL and in `tests/unit/routes/products.test.ts` when testing the route in isolation.
- Cover each API handler branch in unit tests with external dependencies replaced by test doubles. For database-backed routes, also test the full request path against PostgreSQL in integration tests.
- Reuse route integration tests to verify repository behavior. Add separate repository tests only for behavior that those tests cannot adequately exercise.

## Component unit tests

- Test each behavior in the unit tests of the component that owns it. Do not duplicate that coverage in a parent or child component's unit tests.
- When a parent owns state, mock its children as needed to invoke callbacks and verify the updated props. Test how each child renders its props and calls its callbacks in the child's own unit tests.
- For example, test in `App` that decreasing the quantity from one removes the cart item. Test in `Cart` that clicking the decrease button calls `onDecrease` with the correct product ID.

## Architecture Decision Records

ADRs are stored as Markdown files in `harness/context/`.

- Create an ADR only when reversing the decision would require meaningful rework or a compatibility change, the reasons for the choice are hard to infer from the code, and a future maintainer could use those reasons to make a related decision. Record the credible alternative and what the chosen approach gives up. Skip routine conventions and setup details that the code or README already explains.
- Always keep one decision per ADR.
- Use descriptive filenames (e.g., `use-osm-roads.md`).
- Always use the following format:
  - Title: A concise description of the decision.
  - Status: Proposed, Accepted, Rejected, Deprecated, or Suspended.
  - Context: What issue motivates this decision or change?
  - Decision: What are we choosing, and why did we pass over the credible alternative?
  - Consequences: What benefits, costs, or constraints does this choice introduce?
- Always check whether the decision is already documented before creating a new ADR.
- Always mark the previous ADR as Suspended, referencing its replacement when replacing a decision and creating a new one.
- Always preserve the reasoning behind the historical decisions instead of rewriting it.
