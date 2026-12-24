import type { McpServer } from '@cortex/protocol';

import { type McpServerFieldValues, changesOf, fieldsOf, readFields } from '~/helpers/mcp-server-form.helper';
import { type Form, useForm } from '~/hooks/use-form';
import { useMcpServerListActions } from '~/state/mcp-server-list/mcp-server-list.context';

/** The form that makes an MCP server, or changes the one given. */
export function useMcpServerForm(server?: McpServer): Form<McpServerFieldValues> {
  const { create, change } = useMcpServerListActions();
  return useForm(fieldsOf(server), async (fields) => {
    const input = readFields(fields);
    if (typeof input === 'string') {
      return input;
    }
    const result = await (server ? change(server.id, changesOf(input, fields)) : create(input));
    return result.ok ? undefined : result.message;
  });
}
