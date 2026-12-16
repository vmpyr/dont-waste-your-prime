import { Command } from 'commander';
import { main } from './main.ts';

const program = new Command();

program.name('prime').description("Don't Waste Your Prime server").version('0.0.0');

program
  .command('serve')
  .description('Start the HTTP server')
  .action(() => {
    void main();
  });

program.parse(process.argv);
