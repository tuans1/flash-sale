import { resetDatabase, runWithSeedClient } from './database.js';

await runWithSeedClient(resetDatabase);
