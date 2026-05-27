import { NextRequest, NextResponse } from 'next/server';

/**
 * Helper to safely parse JSON from a response that might be empty.
 */
async function safeJson(res: Response) {
    const text = await res.text();
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch (e) {
        return {};
    }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id'); 
  const contactId = searchParams.get('contactId');

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  }

  // Support both per-contact tasks and location-wide tasks (v2 only)
  let ghlApiUrl: string;
  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') headers['Version'] = '2021-07-28';

  if (contactId) {
    ghlApiUrl = apiVersion === 'v2' 
      ? `https://services.leadconnectorhq.com/contacts/${contactId}/tasks`
      : `https://rest.gohighlevel.com/v1/contacts/${contactId}/tasks`;
  } else if (locationId && apiVersion === 'v2') {
    ghlApiUrl = `https://services.leadconnectorhq.com/tasks/?locationId=${locationId}`;
  } else {
    return NextResponse.json({ message: 'Contact ID or Location ID (v2) is required' }, { status: 400 });
  }

  try {
    const apiResponse = await fetch(ghlApiUrl, {
      method: 'GET',
      headers: headers,
    });

    const data = await safeJson(apiResponse);

    if (!apiResponse.ok) {
      return NextResponse.json({ message: data.message || 'An error occurred with GHL API' }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId');
  const body = await request.json();

  if (!apiKey || !contactId) return NextResponse.json({ message: 'Missing credentials' }, { status: 400 });

  const ghlApiUrl = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/tasks`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/tasks`;

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') headers['Version'] = '2021-07-28';

  try {
    const res = await fetch(ghlApiUrl, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await safeJson(res);
    return NextResponse.json(data, { status: res.status });
  } catch (e: any) {
    return NextResponse.json({ message: e.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId');
  const taskId = searchParams.get('taskId');
  const body = await request.json();

  if (!apiKey || !taskId) return NextResponse.json({ message: 'Missing data' }, { status: 400 });

  // Correcting V2 Update Path based on user example: /contacts/:contactId/tasks/:taskId
  const url = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/tasks/${taskId}`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/tasks/${taskId}`;

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') headers['Version'] = '2021-07-28';

  try {
    const res = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(body) });
    const data = await safeJson(res);
    return NextResponse.json(data, { status: res.status });
  } catch (e: any) {
    return NextResponse.json({ message: e.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId');
  const taskId = searchParams.get('taskId');

  if (!apiKey || !taskId) return NextResponse.json({ message: 'Missing data' }, { status: 400 });

  // Correcting V2 Delete Path based on user example
  const url = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/tasks/${taskId}`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/tasks/${taskId}`;

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') headers['Version'] = '2021-07-28';

  try {
    const res = await fetch(url, { method: 'DELETE', headers });
    const data = await safeJson(res);
    return NextResponse.json(data, { status: res.status });
  } catch (e: any) {
    return NextResponse.json({ message: e.message }, { status: 500 });
  }
}
