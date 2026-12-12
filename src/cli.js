import { readFile, writeFile } from 'node:fs/promises';
import { TransactionProcessor } from './processor.js';

const args = process.argv.slice(2);
const valueAfter = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : fallback;
};
const inputPath = valueAfter('--input', 'samples/transactions.json');
const reportPath = valueAfter('--report', null);
const transactions = JSON.parse(await readFile(inputPath, 'utf8'));
const processor = new TransactionProcessor({ maxRetries: 2, failurePlan: { 'TXN-2005': 1 } });
for (const transaction of transactions) processor.submit(transaction);
const report = processor.report();
console.log('Transaction processing report');
console.log(JSON.stringify(report, null, 2));
if (reportPath) await writeFile(reportPath, JSON.stringify(report, null, 2));
