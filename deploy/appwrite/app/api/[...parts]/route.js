import { forwardApi } from '../../../proxy.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function handle(request) {
  return forwardApi(request, process.env.RABOTYAGI_API_ORIGIN, process.env.RABOTYAGI_PROXY_KEY);
}

export { handle as GET, handle as HEAD, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
