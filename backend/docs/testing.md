# Flash Sale — Testing Documentation

We have completed Implementation Phases 1–5.

I want to prepare comprehensive testing documentation based entirely on the current implementation.

## 1. Analyze the Existing System

Read the existing backend documentation and inspect the actual source code to understand what has been implemented.

Document:

- Current features and their responsibilities.
- Available API endpoints, request parameters, and response structures.
- Main business workflows and how different modules interact.
- Authentication and authorization requirements.
- Important business rules and validations.
- Database entities, relationships, and state transitions.
- Redis usage, rate limiting, and caching behavior.
- Background workers and reservation expiration processing.

Focus on understanding what the system can actually do, not what it might support in the future.

If documentation and source code differ, prioritize the actual implementation and mention the discrepancy.

## 2. Document Business Use Cases & Test Scenarios

Create a comprehensive list of use cases and test scenarios for all implemented features.

Cover at least:

- User registration and authentication.
- Product and campaign validation.
- Successful purchase.
- Insufficient inventory.
- Campaign not started / already ended.
- Per-user purchase limits.
- Order confirmation and cancellation.
- Reservation expiration and inventory release.
- Idempotency and duplicate requests.
- Conflicting idempotency keys.
- Concurrent purchases.
- Transaction rollback.
- Rate limiting (HTTP 429).
- Campaign caching and cache expiration.
- Unauthorized access and resource ownership.

For each scenario, document:

| Field           | Description                                             |
| --------------- | ------------------------------------------------------- |
| Scenario        | What is being tested                                    |
| Preconditions   | Required data and system state                          |
| Steps           | How to execute the test                                 |
| Expected result | Expected API response and business outcome              |
| DB verification | Expected changes to orders, inventory, and reservations |

Include both happy paths and important edge cases.

Pay particular attention to inventory consistency, reservation lifecycle, idempotency, and concurrency.

## 3. Test Accounts & Seed Data

Explain exactly what data needs to exist before testing.

Design a practical set of deterministic test data, including:

- Test accounts and their purposes.
- Products.
- Campaigns with different statuses and time boundaries.
- Campaigns with different inventory quantities.
- Campaigns with different per-user purchase limits.
- Data specifically prepared for concurrency, cancellation, and expiration tests.

For each test account, provide its intended purpose, email, password source, and authentication instructions.

Do not invent credentials. Identify whether accounts already exist in seed scripts or need to be registered manually.

Explain which scenarios can share test data and which require isolated data.

## 4. Seed, Reset & Test Preparation

Inspect existing seed scripts, database configuration, migrations, and Redis configuration.

Document the exact commands and procedures for:

- Starting PostgreSQL and Redis.
- Running migrations.
- Resetting the test database.
- Seeding test accounts and business data.
- Clearing relevant Redis cache/counters when necessary.
- Starting the backend and background workers.
- Preparing the system for another test run.

Use actual commands and package scripts from the repository.

If a capability does not currently exist, clearly state that it is missing and explain the manual workaround. Do not implement it.

Pay attention to safe database reset procedures and make clear which commands must only run in local/test environments.

## 5. API Testing Guide

Provide practical examples for executing the main use cases.

For each important API, include:

- HTTP method and endpoint.
- Required headers and authentication.
- Sample request body.
- Expected response.
- Relevant business validation.
- How to verify the result in PostgreSQL.

Use actual endpoints, DTOs, and response structures from the codebase.

Where useful, provide cURL examples that can be copied and executed.

## 6. Concurrency & Performance Testing

Create a dedicated guide for testing:

- 100 available units with 1,000 concurrent purchase requests.
- Multiple concurrent requests using the same idempotency key.
- Same idempotency key with conflicting payloads.
- Multiple concurrent purchases by the same user.
- Inventory release after cancellation and expiration.

Explain the required test data, execution steps, expected invariants, and how to verify results.

Also explain how to observe rate limiting, Redis caching, database consistency, and relevant application logs.

Distinguish between correctness testing and performance benchmarking.

Do not claim benchmark results without actual execution.

## 7. Documentation Structure

Create documentation under the existing backend documentation structure, following its naming conventions.

Suggested organization:

- `testing/testing-guide.md` — Main entry point and complete setup instructions.
- `testing/feature-overview.md` — Existing features and business workflows.
- `testing/test-scenarios.md` — Use cases and test scenario matrix.
- `testing/test-data.md` — Accounts, products, campaigns, and seed data.
- `testing/seed-and-reset.md` — Database preparation and reset procedures.
- `testing/api-testing.md` — API examples and verification.
- `testing/concurrency-testing.md` — Concurrency and performance testing.

Avoid unnecessary duplication. Link related documents together.

## Important Constraints

- Documentation only. Do not modify source code, configuration, database schema, seed scripts, or existing tests.
- Do not implement new APIs, utilities, or features.
- Do not refactor or change existing business logic.
- Do not assume an endpoint, account, command, or capability exists without verifying it.
- Do not invent credentials, test results, or expected behavior.
- Clearly distinguish implemented capabilities, manual workarounds, and missing capabilities.
- Base all documentation on the current source code and existing backend documentation.

## Final Objective

A developer should be able to read the testing documentation and understand:

1. What the current system does.
2. How each business feature works.
3. What scenarios need to be tested.
4. Which accounts and test data are required.
5. How to prepare, seed, and reset the environment.
6. How to execute API and concurrency tests.
7. How to verify that inventory, orders, and reservations remain consistent.

The goal is to make the existing Phase 1–5 implementation fully understandable and reproducibly testable without developing anything new.
