/**
 * MCP smoke test.
 *
 * Purpose: start the stdio server as a real client would, list its
 * tools, and call each read tool once.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// ----- Characters of each reply printed.
const PREVIEW_CHARS = 600;

/**
 * Purpose: connect, list, call, close.
 */
async function main(): Promise<void> {
   const client = new Client({ name: 'smoke', version: '0.0.0' });
   await client.connect(
      new StdioClientTransport({
         command: process.execPath,
         args: ['--import', 'tsx', 'scripts/mcp.ts'],
         env: { ...process.env } as Record<string, string>,
      }),
   );
   const { tools } = await client.listTools();
   console.log('tools:', tools.map((t) => t.name).join(', '));
   const calls: [string, Record<string, unknown>][] = [
      ['month_summary', {}],
      ['list_bills', { group: 'supplier', limit: 2 }],
      ['list_actions', { status: 'pending' }],
   ];
   for (const [name, args] of calls) {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as { text: string }[])[0]?.text ?? '';
      console.log(`--- ${name}\n${text.slice(0, PREVIEW_CHARS)}`);
   }
   await client.close();
}

main().catch((error) => {
   console.error(error);
   process.exit(1);
});
