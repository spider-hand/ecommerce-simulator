## Commit messages

- At the end of each session, suggest a Conventional Commits message in the final response that summarizes the session's changes. Use `type: description` or `type(scope): description`.

## Code style

- Always leave one blank line between logical blocks of code for better readability.

## Web components and query hooks

- Keep one React component per file and give each component its own unit test file.
- Group query hooks for endpoints that manage the same resource in one module. Export each hook by name so callers can subscribe independently. For example, `useSales.ts` exports `useRevenueBySecond` and `useBestSellers`.
- Name returned data, actions, and status flags after the resource or operation they describe. For example, return `revenuePoints` and `isGetRevenueError` from `useRevenueBySecond`, and `bestSellers` and `isGetBestSellersError` from `useBestSellers`.

## Documentation

- Keep `README.md` focused on the architecture, tech stack, and one workflow for setting up, running, using, and stopping the simulator. Keep implementation status in `PLAN.md`.
- Only add to or update `README.md` when the user explicitly requests it. Check affected links when making requested changes.
- Keep implementation steps in `PLAN.md` and session-specific commands, verification results, and change summaries in the PR or chat. Apply the ADR criteria below to architectural decisions.

## Test layout

- Before adding a test, ask yourself, "Would this test still make sense to a maintainer who doesn't know the conversation or change history?" If the check is specific to this session, run it once and record the result in the PR or chat.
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
