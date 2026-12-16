# Evidence and scoring benchmark

Run `npx vitest run tests/evidence-benchmark.test.ts` after installing dependencies. The standard Vitest suite includes the benchmark. Fixtures are synthetic and require no model, account or live database.

## Baseline on December 15, 2026

Based on main at `46717d6` with the claim checks restored from `94acc13`. Expected labels are in [the fixture tables](../tests/evidence-benchmark.test.ts).

| Check | Observed | What was tested |
| --- | ---: | --- |
| Allowed through to human review | 6 of 6 | Quotation, spacing, thousands separator, percentage formats and a product name |
| Blocked | 6 of 6 | Unit substitution, inflated count, unverified or absent citation, missing required skill and an extra metric |
| Missing Kubernetes requirement flagged | 12 of 12 | Same missing requirement across all claim cases |
| Expected core stack subscore | 8 of 8 | Exact, normalized, missing, self-reported, partial, duplicate, substring and punctuation cases |
| Repeatability | 80 of 80 | Ten additional full-result comparisons per scoring case |

The checks run parsed proposals through citation validation and claim review. For instance, a latency bullet reporting 35 ms cannot support 35%, even when a different project reports 35%. The score fixtures use structured skills and verified evidence. They do not test extraction from job descriptions.

These results describe a small regression suite. Repeated runs are not independent applicants. A passing suggestion still needs human review. The number check compares recognized tokens and units, so it can miss a real number assigned to the wrong outcome. The product-name example deliberately permits S3 without treating its digit as a metric. Only specified required skills are checked for missing evidence. No result estimates hiring odds, real-world accuracy, or student success.

For the next evaluation, freeze a separate set of independently labeled examples before changing the rules. Include swapped outcomes, ambiguous units and real job descriptions with permission. Report false accepts and false rejects separately.
