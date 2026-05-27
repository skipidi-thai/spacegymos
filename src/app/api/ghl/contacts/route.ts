
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * API Route for GHL Contacts (v2.0 & v1)
 */

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const contactId = searchParams.get('contactId');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const limit = searchParams.get('limit') || '20';
  const startAfterId = searchParams.get('startAfterId');
  const startAfter = searchParams.get('startAfter');

  if (!apiKey) return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  
  const headers: HeadersInit = {
      'Authorization': `Bearer ${apiKey}`,
      'Accept': 'application/json',
  };
  
  let ghlApiUrl: URL;
  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
    if (contactId) {
        ghlApiUrl = new URL(`https://services.leadconnectorhq.com/contacts/${contactId}`);
    } else {
        ghlApiUrl = new URL('https://services.leadconnectorhq.com/contacts/');
        if (locationId) ghlApiUrl.searchParams.set('locationId', locationId);
        ghlApiUrl.searchParams.set('limit', limit);
        if (startAfterId) ghlApiUrl.searchParams.set('startAfterId', startAfterId);
        if (startAfter) ghlApiUrl.searchParams.set('startAfter', startAfter);
    }
  } else {
    ghlApiUrl = contactId 
        ? new URL(`https://rest.gohighlevel.com/v1/contacts/${contactId}`)
        : new URL('https://rest.gohighlevel.com/v1/contacts/');
    if (!contactId) {
        ghlApiUrl.searchParams.set('limit', limit);
        if (startAfterId) ghlApiUrl.searchParams.set('startAfterId', startAfterId);
        if (startAfter) ghlApiUrl.searchParams.set('startAfter', startAfter);
    }
  }

  try {
    const apiResponse = await fetch(ghlApiUrl.toString(), { method: 'GET', headers });
    const data = await apiResponse.json();
    return NextResponse.json(data, { status: apiResponse.status });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const body = await request.json();

  if (!apiKey) return NextResponse.json({ message: 'API key is missing' }, { status: 401 });

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  let url = 'https://rest.gohighlevel.com/v1/contacts/';
  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
    url = 'https://services.leadconnectorhq.com/contacts/';
    body.locationId = locationId;
  }

  try {
    const apiResponse = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await apiResponse.json();
    return NextResponse.json(data, { status: apiResponse.status });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId')?.trim();
  const body = await request.json();

  if (!apiKey || !contactId) return NextResponse.json({ message: 'Missing API key or Contact ID' }, { status: 401 });

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  let url = `https://rest.gohighlevel.com/v1/contacts/${contactId}`;
  let finalBody = body;

  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
    url = `https://services.leadconnectorhq.com/contacts/${contactId}?locationId=${locationId}`;
    const allowedFields = [
        'firstName', 'lastName', 'email', 'phone', 'type', 'source', 
        'address1', 'city', 'state', 'country', 'postalCode', 
        'timezone', 'dateOfBirth', 'tags', 'customFields'
    ];
    finalBody = {};
    Object.keys(body).forEach(key => { if (allowedFields.includes(key)) { finalBody[key] = body[key]; } });
  }

  try {
    const apiResponse = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(finalBody) });
    const data = await apiResponse.json();
    return NextResponse.json(data, { status: apiResponse.status });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const { searchParams } = new URL(request.url);
  const contactId = searchParams.get('contactId')?.trim();

  if (!apiKey || !contactId) return NextResponse.json({ message: 'Missing API key or Contact ID' }, { status: 401 });

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Accept': 'application/json',
  };

  let url = `https://rest.gohighlevel.com/v1/contacts/${contactId}`;
  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
    url = `https://services.leadconnectorhq.com/contacts/${contactId}`;
  }

  try {
    const apiResponse = await fetch(url, { method: 'DELETE', headers });
    // DELETE requests in GHL V2 might return 204 No Content or a JSON response.
    if (apiResponse.status === 204) {
        return NextResponse.json({ success: true }, { status: 200 });
    }
    const data = await apiResponse.json();
    return NextResponse.json(data, { status: apiResponse.status });
  } catch (error: any) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
