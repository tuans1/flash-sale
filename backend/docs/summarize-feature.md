Your task is NOT to explain CRUD flows, controller-service-repository relationships, or basic framework concepts.

Your goal is to analyze the codebase and produce documentation that helps an engineer understand how real-world production problems are handled in this project.

Focus on implementation details, system behavior, architectural decisions, trade-offs, and resilience patterns.

For each finding, provide:

- What problem is being solved?
- Where is it implemented?
- How does it work?
- Why was this approach chosen?
- What are the benefits and limitations?
- What production risks does it mitigate?

Generate a document called:

production-patterns.md

Organize the document into the following sections.

# System Overview

Describe the high-level architecture and identify important subsystems.

# Request Lifecycle

Describe important request flows only when they contain non-trivial business or technical logic.

Ignore simple CRUD flows.

# Concurrency Handling

Investigate:

- Concurrent requests
- Race conditions
- Lost updates
- Duplicate submissions
- Resource conflicts
- Locking mechanisms
- Optimistic locking
- Pessimistic locking
- Transaction boundaries

Explain how the project handles them.

# Idempotency

Identify every place where duplicate requests or duplicate events may occur.

Investigate:

- Idempotency keys
- Event deduplication
- Retry-safe operations
- Message reprocessing

Describe how duplicates are prevented.

# Event Processing

Investigate:

- Event-driven architecture
- Webhooks
- SNS/SQS/EventBridge/Kafka/RabbitMQ
- Async processing

Document:

- Event producers
- Event consumers
- Message flow
- Failure recovery

# Retry Strategy

Describe:

- Retry mechanisms
- Backoff algorithms
- Retry limits
- Dead-letter handling

Explain how transient failures are handled.

# Error Handling

Investigate:

- Exception handling
- Graceful degradation
- Failure recovery
- Fallback logic

Explain how the system behaves during failures.

# Consistency & State Management

Document:

- State machines
- Workflow states
- Status transitions
- Event ordering requirements

Show how consistency is maintained.

# Observability

Investigate:

- Logging
- Structured logging
- Correlation IDs
- Monitoring
- Metrics
- Alerting
- Tracing

Explain how engineers troubleshoot production incidents.

# Security

Investigate:

- Authentication
- Authorization
- Input validation
- Secret management
- Sensitive data protection

Only include security mechanisms actually implemented in the code.

# Scalability

Describe implementation patterns related to:

- Horizontal scaling
- Stateless services
- Queue-based processing
- Caching
- Rate limiting
- Batch processing

# Infrastructure Integration

Describe interactions with:

- Databases
- External APIs
- Third-party services
- Queues
- Storage systems

# Production Lessons

For every interesting implementation pattern found:

## Pattern Name

Problem:
...

Implementation:
...

Code Locations:
...

Advantages:
...

Potential Risks:
...

When to Use:
...

When Not to Use:
...

# Architecture Diagram

Generate Mermaid diagrams for:

- System architecture
- Request processing flow
- Event processing flow
- State transitions (if applicable)

# Summary

List the top 10 engineering patterns that make this project production-ready.
Rank them by practical importance.

Important:

- Do not invent behavior.
- Only document behavior that can be verified from the code.
- Always provide file paths and code references.
- Explicitly mention when a capability is absent.
- Focus on learning real-world backend engineering patterns rather than explaining business features.
