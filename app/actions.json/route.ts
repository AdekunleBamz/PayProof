import { NextResponse } from 'next/server';
import { ACTION_HEADERS } from '@/lib/http';

// Maps public invoice pages to their Action API so a shared /pay/<id> link unfurls as a Blink.
export async function GET() {
  return NextResponse.json(
    {
      rules: [
        { pathPattern: '/pay/*', apiPath: '/api/actions/pay/*' },
        { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
      ],
    },
    { headers: ACTION_HEADERS },
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { headers: ACTION_HEADERS });
}
