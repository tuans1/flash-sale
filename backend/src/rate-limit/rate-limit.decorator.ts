import { Reflector } from '@nestjs/core';

/**
 * Opts a route into a stricter, named limit in addition to the global one.
 * Each policy has one counter per client shared by all routes using it
 * (e.g. login and register count together).
 */
export type RateLimitPolicy = 'auth' | 'purchase';

export const RateLimit = Reflector.createDecorator<RateLimitPolicy>();
