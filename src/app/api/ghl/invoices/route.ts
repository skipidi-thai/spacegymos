import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route for GHL Invoices (v2.0)
 * Handles GET (List/Single), POST (Create), and PUT (Update)
 */

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const locationId = request.headers.get('x-ghl-location-id');
  const invoiceId = searchParams.get('invoiceId');

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is required' }, { status: 401 });
  }

  try {
    let url: string;
    
    if (invoiceId) {
        url = `https://services.leadconnectorhq.com/invoices/${invoiceId}`;
    } else {
        if (!locationId) return NextResponse.json({ message: 'Location ID is required for list' }, { status: 400 });
        
        const ghlApiUrl = new URL('https://services.leadconnectorhq.com/invoices/');
        searchParams.forEach((value, key) => {
           if (key !== 'locationId' && key !== 'invoiceId') ghlApiUrl.searchParams.append(key, value);
        });
        ghlApiUrl.searchParams.set('altId', locationId);
        ghlApiUrl.searchParams.set('altType', 'location');
        url = ghlApiUrl.toString();
    }

    const apiResponse = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Accept': 'application/json',
      },
    });
    
    const data = await apiResponse.json().catch(() => ({}));

    if (!apiResponse.ok) {
        return NextResponse.json({ 
          message: (data && data.message) || `HTTP Error: ${apiResponse.status}`,
          details: data 
        }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });

  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const body = await request.json().catch(() => ({}));

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  }

  const url = 'https://services.leadconnectorhq.com/invoices/';
  
  try {
    const apiResponse = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await apiResponse.json().catch(() => ({}));

    if (!apiResponse.ok) {
      return NextResponse.json({ 
        message: (data && data.message) || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
    const apiKey = request.headers.get('x-ghl-api-key');
    const { searchParams } = new URL(request.url);
    const invoiceId = searchParams.get('invoiceId');
    const body = await request.json().catch(() => ({}));
  
    if (!apiKey || !invoiceId) {
      return NextResponse.json({ message: 'Missing credentials' }, { status: 401 });
    }
  
    const url = `https://services.leadconnectorhq.com/invoices/${invoiceId}`;
    
    try {
      const apiResponse = await fetch(url, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Version': '2021-07-28',
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(body),
      });
  
      const data = await apiResponse.json().catch(() => ({}));
  
      if (!apiResponse.ok) {
        return NextResponse.json({ 
          message: (data && data.message) || `GHL API Error: ${apiResponse.status}`,
          details: data
        }, { status: apiResponse.status });
      }
  
      return NextResponse.json(data, { status: 200 });
    } catch (error: any) {
      return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
    }
}