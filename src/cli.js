import { readFile } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import { TransactionProcessor } from './processor.js';

const inputPath = process.argv[2] ?? new URL('../samples/transactions.json', import.meta.url);
const outputPath = process.argv[3];
const input = JSON.parse(await readFile(inputPath, 'utf8'));
const transactions = Array.isArray(input) ? input : input.transactions;
if (!Array.isArray(transactions)) throw new Error('Input must be an array or an object with a transactions array');
const processor = new TransactionProcessor({ failurePlan: { 'TXN-2005': 1 } });
for (const transaction of transactions) processor.submit(transaction);
const report = processor.report();
console.log(JSON.stringify(report, null, 2));
if (outputPath) await writeFile(outputPath, JSON.stringify(report, null, 2));
