import pg from 'pg';
import { runSqlFile } from './sql-files.js';
import { sslFor } from './db.js';

const args = process.argv.slice(2);
const reset = args.includes('reset');
const seed = args.includes('seed');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: sslFor() });
await client.connect();
try {
  if (reset) {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  }
  if (reset || !seed) {
    await runSqlFile(client, 'schema');
    console.log('schema created');
  }
  if (seed) {
    await runSqlFile(client, 'seed');
    console.log('sample data loaded');
  }
} finally {
  await client.end();
}
