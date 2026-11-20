import { readFile } from 'node:fs/promises';

const dir = new URL('../db/', import.meta.url);

export async function runSqlFile(client, name) {
  const text = await readFile(new URL(`${name}.sql`, dir), 'utf8');
  await client.query(text);
}
