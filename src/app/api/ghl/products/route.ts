
import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route for GHL Products (v2.0)
 * Handles GET (List), POST (Create), PUT (Update), and DELETE
 * Also handles Price updates for variations
 */

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const locationId = request.headers.get('x-ghl-location-id');

  if (!apiKey || !locationId) {
    return NextResponse.json({ message: 'API key and Location ID are required' }, { status: 401 });
  }

  try {
    const url = new URL('https://services.leadconnectorhq.com/products/');
    url.searchParams.set('locationId', locationId);
    
    if (searchParams.has('limit')) url.searchParams.set('limit', searchParams.get('limit')!);
    if (searchParams.has('offset')) url.searchParams.set('offset', searchParams.get('offset')!);

    const apiResponse = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Accept': 'application/json',
      },
    });
    
    const data = await apiResponse.json();

    if (!apiResponse.ok) {
        return NextResponse.json({ message: data.message || `GHL API Error: ${apiResponse.status}` }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });

  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const body = await request.json();

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is required' }, { status: 401 });
  }

  try {
    const url = 'https://services.leadconnectorhq.com/products/';
    const apiResponse = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
          name: body.name,
          description: body.description,
          locationId: body.locationId
      }),
    });

    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      return NextResponse.json({ message: data.message || `GHL API Error: ${apiResponse.status}` }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const { searchParams } = new URL(request.url);
  const productId = searchParams.get('productId');
  const body = await request.json();

  if (!apiKey || !productId) {
    return NextResponse.json({ message: 'API key and Product ID are required' }, { status: 401 });
  }

  try {
    // 1. Update Product Metadata (Name, Description)
    const productUrl = `https://services.leadconnectorhq.com/products/${productId}`;
    const productResponse = await fetch(productUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
          name: body.name,
          description: body.description
      }),
    });

    const productData = await productResponse.json();

    if (!productResponse.ok) {
      return NextResponse.json({ message: productData.message || `GHL API Product Error: ${productResponse.status}` }, { status: productResponse.status });
    }

    // 2. Handle Price Update if priceId is provided
    if (body.price !== undefined && body.priceId) {
        const priceUrl = `https://services.leadconnectorhq.com/products/${productId}/prices/${body.priceId}`;
        const priceResponse = await fetch(priceUrl, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Version': '2021-07-28',
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            body: JSON.stringify({
                amount: body.price
            }),
        });

        if (!priceResponse.ok) {
            const priceData = await priceResponse.json().catch(() => ({}));
            console.warn("Failed to update price, but product metadata was updated.", priceData);
        }
    }

    return NextResponse.json(productData, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const { searchParams } = new URL(request.url);
  const productId = searchParams.get('productId');

  if (!apiKey || !productId) {
    return NextResponse.json({ message: 'API key and Product ID are required' }, { status: 401 });
  }

  try {
    const url = `https://services.leadconnectorhq.com/products/${productId}`;
    const apiResponse = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Accept': 'application/json',
      },
    });

    if (apiResponse.status === 204) {
      return new Response(null, { status: 204 });
    }

    const data = await apiResponse.json().catch(() => ({}));
    if (!apiResponse.ok) {
      return NextResponse.json({ message: data.message || `GHL API Error: ${apiResponse.status}` }, { status: apiResponse.status });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}
