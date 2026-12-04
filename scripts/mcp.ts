/**
 * Milaan MCP server (stdio).
 *
 * Purpose: let any MCP client work alongside the firm. Read tools show
 * the month; "check_again" re-runs it, which may queue new actions.
 * There is deliberately no approve tool: decisions are human-only and
 * the queue refuses an agent actor even if one were added.
 *
 * Run: npx tsx scripts/mcp.ts (MILAAN_DATA_DIR points at the app's
 * data folder so both share one workspace).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { runMonth } from '@/firm/pipeline';
import {
   DEFAULT_LIMIT,
   listActions,
   listBills,
   MAX_LIMIT,
   monthSummary,
   returnDraft,
} from '@/mcp/tools';
import { pipelineDeps, readFirm } from '@/server/firm';
import { updateWorkspace } from '@/server/store';

const CLIENT = 'mcp';

/**
 * Purpose: wrap a value as an MCP text result.
 */
function reply(value: unknown) {
   return {
      content: [
         { type: 'text' as const, text: JSON.stringify(value, null, 2) },
      ],
   };
}

const server = new McpServer({ name: 'milaan', version: '0.1.0' });

server.registerTool(
   'month_summary',
   {
      title: 'Month summary',
      description:
         'Credit claimable, at risk and deferred for the return period, ' +
         'the GSTR-3B due date and cash to pay, and how many actions ' +
         'wait for the owner.',
      inputSchema: {},
   },
   async () => {
      const { ws, run } = await readFirm();
      return reply(monthSummary(ws, run));
   },
);

server.registerTool(
   'list_bills',
   {
      title: 'List bills',
      description:
         'Purchase bills with their match status against GSTR-2B, ' +
         'largest credit at risk first. Filter by group: clear, books, ' +
         'supplier, later, blocked.',
      inputSchema: {
         group: z
            .enum(['clear', 'books', 'supplier', 'later', 'blocked'])
            .optional(),
         limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
      },
   },
   async ({ group, limit }) => {
      const { run } = await readFirm();
      return reply(listBills(run, group, limit ?? DEFAULT_LIMIT));
   },
);

server.registerTool(
   'list_actions',
   {
      title: 'List actions',
      description:
         'The approval queue: follow-ups, book fixes and the filing the ' +
         'firm proposes. Read-only: only the owner approves, in the app.',
      inputSchema: {
         status: z
            .enum(['pending', 'executed', 'rejected', 'superseded', 'failed'])
            .optional(),
      },
   },
   async ({ status }) => {
      const { ws } = await readFirm();
      return reply(listActions(ws, status));
   },
);

server.registerTool(
   'gstr3b_draft',
   {
      title: 'GSTR-3B draft',
      description:
         'Tables 3.1(a), 4 and 6.1 of the draft return, the legal ' +
         'set-off, and the checks that must pass before filing.',
      inputSchema: {},
   },
   async () => {
      const { run } = await readFirm();
      return reply(returnDraft(run));
   },
);

server.registerTool(
   'check_again',
   {
      title: 'Check again',
      description:
         'Re-run the month now (reconcile, verify suppliers, plan ' +
         'follow-ups, draft the return). New actions go to the owner ' +
         'for approval; nothing is sent or filed.',
      inputSchema: {},
   },
   async () => {
      const run = await updateWorkspace((ws) =>
         runMonth(ws, pipelineDeps(), `${CLIENT}:check_again`, true),
      );
      return reply({
         run: run.id,
         status: run.status,
         steps: run.steps.map((s) => `${s.name}: ${s.status}`),
         newActions: run.proposalIds.length,
      });
   },
);

server.connect(new StdioServerTransport()).catch((error) => {
   console.error(error);
   process.exit(1);
});
