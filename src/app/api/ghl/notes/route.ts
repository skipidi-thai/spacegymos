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

  if (!contactId) {
    return NextResponse.json({ message: 'Contact ID is missing' }, { status: 400 });
  }
  
  if (apiVersion === 'v2' && !locationId) {
    return NextResponse.json({ message: 'Location ID is required for API v2' }, { status: 400 });
  }

  const ghlApiUrl = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/notes`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/notes`;

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Accept': 'application/json',
  };
  
  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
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

  if (!apiKey || !contactId) return NextResponse.json({ message: 'Missing data' }, { status: 400 });

  const url = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/notes`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/notes`;

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') headers['Version'] = '2021-07-28';

  try {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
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
  const noteId = searchParams.get('noteId');
  const body = await request.json();

  if (!apiKey || !contactId || !noteId) return NextResponse.json({ message: 'Missing data' }, { status: 400 });

  const url = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/notes/${noteId}`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/notes/${noteId}`;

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
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId');
  const noteId = searchParams.get('noteId');

  if (!apiKey || !contactId || !noteId) return NextResponse.json({ message: 'Missing data' }, { status: 400 });

  const url = apiVersion === 'v2' 
    ? `https://services.leadconnectorhq.com/contacts/${contactId}/notes/${noteId}`
    : `https://rest.gohighlevel.com/v1/contacts/${contactId}/notes/${noteId}`;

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
